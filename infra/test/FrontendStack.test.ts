import * as path from 'path';
import * as cdk from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { API_FORWARDED_HEADERS, FrontendStack } from '../lib/FrontendStack';

interface Behavior {
  PathPattern?: string;
  TargetOriginId: string;
  CachePolicyId: string;
  ViewerProtocolPolicy: string;
  FunctionAssociations?: Array<{ FunctionARN: unknown; EventType: string }>;
  OriginRequestPolicyId?: unknown;
  ResponseHeadersPolicyId?: unknown;
}
interface DistConfig {
  DefaultRootObject: string;
  DefaultCacheBehavior: Behavior;
  CacheBehaviors: Behavior[];
  Origins: Array<{
    Id: string;
    DomainName: unknown;
    S3OriginConfig?: unknown;
    CustomOriginConfig?: unknown;
  }>;
  CustomErrorResponses?: unknown;
  PriceClass: string;
}

// Managed cache policy IDs (AWS-defined constants).
const CACHING_DISABLED = '4135ea2d-6df8-44a3-9df3-4b5a84be39ad';
const CACHING_OPTIMIZED = '658327ea-f89d-4fab-a63d-7e88639e58f6';

const app = new cdk.App();
const stack = new FrontendStack(app, 'Frontend', {
  apiDomain: 'abc123.execute-api.us-west-2.amazonaws.com',
  frontendDist: path.join(__dirname, 'fixtures', 'spa'),
});
const template = Template.fromStack(stack);
const config = (
  Object.values(template.findResources('AWS::CloudFront::Distribution'))[0] as {
    Properties: { DistributionConfig: DistConfig };
  }
).Properties.DistributionConfig;

const behavior = (pattern: string): Behavior => {
  const b = config.CacheBehaviors.find((x) => x.PathPattern === pattern);
  if (!b) throw new Error(`No behavior for ${pattern}`);
  return b;
};
const apiOriginId = config.Origins.find(
  (o) => o.DomainName === 'abc123.execute-api.us-west-2.amazonaws.com',
)?.Id;
const s3OriginId = config.Origins.find((o) => o.S3OriginConfig !== undefined)?.Id;

describe('FrontendStack', () => {
  describe('S3 bucket', () => {
    it('blocks all public access', () => {
      template.hasResourceProperties('AWS::S3::Bucket', {
        PublicAccessBlockConfiguration: {
          BlockPublicAcls: true,
          BlockPublicPolicy: true,
          IgnorePublicAcls: true,
          RestrictPublicBuckets: true,
        },
      });
    });

    it('is encrypted and versioned', () => {
      template.hasResourceProperties('AWS::S3::Bucket', {
        BucketEncryption: Match.anyValue(),
        VersioningConfiguration: { Status: 'Enabled' },
      });
    });

    it('denies non-TLS access in its bucket policy', () => {
      template.hasResourceProperties('AWS::S3::BucketPolicy', {
        PolicyDocument: {
          Statement: Match.arrayWith([
            Match.objectLike({
              Effect: 'Deny',
              Condition: { Bool: { 'aws:SecureTransport': 'false' } },
            }),
          ]),
        },
      });
    });

    it('is reachable only by CloudFront through Origin Access Control', () => {
      template.resourceCountIs('AWS::CloudFront::OriginAccessControl', 1);
      template.hasResourceProperties('AWS::S3::BucketPolicy', {
        PolicyDocument: {
          Statement: Match.arrayWith([
            Match.objectLike({
              Effect: 'Allow',
              Principal: { Service: 'cloudfront.amazonaws.com' },
              Action: 's3:GetObject',
            }),
          ]),
        },
      });
    });

    it('is retained if the stack is deleted', () => {
      const bucket = Object.values(template.findResources('AWS::S3::Bucket'))[0] as {
        DeletionPolicy: string;
      };
      expect(bucket.DeletionPolicy).toBe('Retain');
    });
  });

  describe('routing', () => {
    it('sends the default behavior (short codes, /health) to the API', () => {
      expect(config.DefaultCacheBehavior.TargetOriginId).toBe(apiOriginId);
    });

    it('sends /api/* to the API', () => {
      expect(behavior('/api/*').TargetOriginId).toBe(apiOriginId);
    });

    it.each(['/assets/*', '/analytics/*', '/*.*'])('sends %s to S3', (pattern) => {
      expect(behavior(pattern).TargetOriginId).toBe(s3OriginId);
    });

    it('evaluates /api/* before the S3 file pattern', () => {
      const order = config.CacheBehaviors.map((b) => b.PathPattern);
      expect(order.indexOf('/api/*')).toBeLessThan(order.indexOf('/*.*'));
    });

    it('serves index.html for the root URL', () => {
      expect(config.DefaultRootObject).toBe('index.html');
    });

    it('has no distribution-wide error pages that would hide API 404/410 responses', () => {
      expect(config.CustomErrorResponses).toBeUndefined();
    });

    it('rewrites /analytics/* deep links to index.html with a viewer-request function', () => {
      expect(behavior('/analytics/*').FunctionAssociations?.[0]?.EventType).toBe('viewer-request');
      template.hasResourceProperties('AWS::CloudFront::Function', {
        FunctionCode: Match.stringLikeRegexp("request.uri = '/index.html'"),
      });
    });

    it('sets X-Forwarded-Host from the viewer Host on API behaviors', () => {
      expect(config.DefaultCacheBehavior.FunctionAssociations?.[0]?.EventType).toBe(
        'viewer-request',
      );
      expect(behavior('/api/*').FunctionAssociations?.[0]?.EventType).toBe('viewer-request');
      template.hasResourceProperties('AWS::CloudFront::Function', {
        FunctionCode: Match.stringLikeRegexp("headers\\['x-forwarded-host'\\]"),
      });
    });
  });

  describe('caching', () => {
    it('never caches API responses or redirects', () => {
      expect(config.DefaultCacheBehavior.CachePolicyId).toBe(CACHING_DISABLED);
      expect(behavior('/api/*').CachePolicyId).toBe(CACHING_DISABLED);
    });

    it('caches SPA files with the optimized policy', () => {
      for (const p of ['/assets/*', '/analytics/*', '/*.*']) {
        expect(behavior(p).CachePolicyId).toBe(CACHING_OPTIMIZED);
      }
    });

    it('uploads hashed assets as immutable for a year and everything else as no-cache', () => {
      const deployments = Object.values(template.findResources('Custom::CDKBucketDeployment')).map(
        (d) =>
          (
            d as {
              Properties: {
                SystemMetadata?: Record<string, string>;
                DestinationBucketKeyPrefix?: string;
              };
            }
          ).Properties,
      );
      const assets = deployments.find((d) => d.DestinationBucketKeyPrefix === 'assets/');
      const root = deployments.find((d) => d.DestinationBucketKeyPrefix === undefined);
      expect(assets?.SystemMetadata?.['cache-control']).toBe('public, max-age=31536000, immutable');
      expect(root?.SystemMetadata?.['cache-control']).toBe('no-cache');
    });

    it('invalidates the distribution after uploading the root files', () => {
      template.hasResourceProperties('Custom::CDKBucketDeployment', {
        DistributionPaths: ['/*'],
      });
    });
  });

  describe('API origin', () => {
    it('connects to API Gateway over HTTPS only with TLS 1.2', () => {
      const api = config.Origins.find((o) => o.Id === apiOriginId) as {
        CustomOriginConfig: { OriginProtocolPolicy: string; OriginSSLProtocols: string[] };
      };
      expect(api.CustomOriginConfig.OriginProtocolPolicy).toBe('https-only');
      expect(api.CustomOriginConfig.OriginSSLProtocols).toEqual(['TLSv1.2']);
    });

    it('forwards exactly the headers the API needs, and no cookies', () => {
      template.hasResourceProperties('AWS::CloudFront::OriginRequestPolicy', {
        OriginRequestPolicyConfig: Match.objectLike({
          HeadersConfig: { HeaderBehavior: 'whitelist', Headers: API_FORWARDED_HEADERS },
          CookiesConfig: { CookieBehavior: 'none' },
        }),
      });
    });

    it('stays within the CloudFront limit of 10 forwarded headers', () => {
      expect(API_FORWARDED_HEADERS.length).toBeLessThanOrEqual(10);
    });

    it('forwards the viewer IP and country headers that analytics needs', () => {
      expect(API_FORWARDED_HEADERS).toEqual(
        expect.arrayContaining([
          'CloudFront-Viewer-Address',
          'CloudFront-Viewer-Country',
          'user-agent',
          'referer',
        ]),
      );
    });

    it('does not forward the Host header (API Gateway needs its own)', () => {
      expect(API_FORWARDED_HEADERS.map((h) => h.toLowerCase())).not.toContain('host');
    });
  });

  describe('transport and security headers', () => {
    it('redirects HTTP to HTTPS on every behavior', () => {
      for (const b of [config.DefaultCacheBehavior, ...config.CacheBehaviors]) {
        expect(b.ViewerProtocolPolicy).toBe('redirect-to-https');
      }
    });

    it('sets HSTS, nosniff and X-Frame-Options DENY on the SPA', () => {
      template.hasResourceProperties('AWS::CloudFront::ResponseHeadersPolicy', {
        ResponseHeadersPolicyConfig: Match.objectLike({
          Comment: 'Security headers for the SPA',
          SecurityHeadersConfig: Match.objectLike({
            StrictTransportSecurity: Match.objectLike({
              AccessControlMaxAgeSec: 63072000,
              Preload: true,
            }),
            ContentTypeOptions: { Override: true },
            FrameOptions: { FrameOption: 'DENY', Override: true },
            ReferrerPolicy: { ReferrerPolicy: 'strict-origin-when-cross-origin', Override: true },
          }),
        }),
      });
    });

    it('sets a restrictive Content-Security-Policy on the SPA', () => {
      const policy = Object.values(template.findResources('AWS::CloudFront::ResponseHeadersPolicy'))
        .map(
          (p) =>
            (
              p as {
                Properties: {
                  ResponseHeadersPolicyConfig: {
                    Comment: string;
                    SecurityHeadersConfig: {
                      ContentSecurityPolicy?: { ContentSecurityPolicy: string };
                    };
                  };
                };
              }
            ).Properties.ResponseHeadersPolicyConfig,
        )
        .find((p) => p.Comment === 'Security headers for the SPA');
      const csp = policy?.SecurityHeadersConfig.ContentSecurityPolicy?.ContentSecurityPolicy ?? '';
      expect(csp).toContain("script-src 'self'");
      expect(csp).toContain("frame-ancestors 'none'");
      expect(csp).toContain("object-src 'none'");
      expect(csp).not.toContain("script-src 'self' 'unsafe-inline'");
    });

    it('does not set a Referrer-Policy on API responses, so redirects keep the original referrer', () => {
      template.hasResourceProperties('AWS::CloudFront::ResponseHeadersPolicy', {
        ResponseHeadersPolicyConfig: Match.objectLike({
          Comment: 'Security headers for API responses and redirects',
          SecurityHeadersConfig: Match.objectLike({ ReferrerPolicy: Match.absent() }),
        }),
      });
    });
  });

  describe('outputs', () => {
    it.each(['PublicUrl', 'DistributionDomainName', 'DistributionId', 'FrontendBucketName'])(
      'exports %s',
      (name) => {
        expect(template.toJSON().Outputs).toHaveProperty(name);
      },
    );

    it('uses the cheapest price class (North America and Europe)', () => {
      expect(config.PriceClass).toBe('PriceClass_100');
    });
  });
});
