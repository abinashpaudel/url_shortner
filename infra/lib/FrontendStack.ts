import * as path from 'path';
import * as cdk from 'aws-cdk-lib';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as s3deploy from 'aws-cdk-lib/aws-s3-deployment';
import { Construct } from 'constructs';

export const FRONTEND_DIST = path.join(__dirname, '..', '..', 'frontend', 'dist');

export interface FrontendStackProps extends cdk.StackProps {
  /** API Gateway domain, e.g. abc123.execute-api.us-west-2.amazonaws.com. */
  apiDomain: string;
  /** Built SPA directory. Defaults to frontend/dist. Tests point this at a fixture. */
  frontendDist?: string;
}

/** Headers the API needs. CloudFront allows at most 10 in an origin request policy. */
export const API_FORWARDED_HEADERS = [
  'user-agent', // device analytics (CloudFront replaces it unless forwarded)
  'referer', // referrer analytics
  'content-type',
  'x-api-key',
  'x-management-token',
  'x-request-id',
  'x-forwarded-host', // set by the forward-host function; used to build short URLs
  'CloudFront-Viewer-Country', // country analytics
  'CloudFront-Viewer-Address', // real client IP (not forgeable through CloudFront)
];

/**
 * One CloudFront distribution serves the SPA (S3) and the API (API Gateway), so short links,
 * the UI and the API share one public HTTPS domain and the browser needs no CORS.
 *
 * Routing (first match wins; codes never contain a dot, SPA files always do):
 *   /api/*        -> API
 *   /assets/*     -> S3 (hashed bundles, cached 1 year)
 *   /analytics/*  -> S3 (deep links rewritten to /index.html)
 *   /*.*          -> S3 (index.html, favicon.svg, robots.txt)
 *   * (default)   -> API (short codes such as /abc123, /health)
 * The root "/" becomes "/index.html" through the default root object before matching.
 *
 * There are deliberately no distribution-wide custom error responses: mapping 404 to
 * index.html would also turn the API's 404/410 for unknown or expired links into the SPA.
 */
export class FrontendStack extends cdk.Stack {
  public readonly distribution: cloudfront.Distribution;
  public readonly bucket: s3.Bucket;

  constructor(scope: Construct, id: string, props: FrontendStackProps) {
    super(scope, id, props);

    this.bucket = new s3.Bucket(this, 'SpaBucket', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      versioned: true,
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });

    const s3Origin = origins.S3BucketOrigin.withOriginAccessControl(this.bucket);
    const apiOrigin = new origins.HttpOrigin(props.apiDomain, {
      protocolPolicy: cloudfront.OriginProtocolPolicy.HTTPS_ONLY,
      originSslProtocols: [cloudfront.OriginSslPolicy.TLS_V1_2],
    });

    // Overwrites any client-supplied value, so through CloudFront it always names this domain.
    const forwardHost = new cloudfront.Function(this, 'ForwardHostFn', {
      comment: 'Copy the viewer Host into X-Forwarded-Host for the API',
      runtime: cloudfront.FunctionRuntime.JS_2_0,
      code: cloudfront.FunctionCode.fromInline(
        [
          'function handler(event) {',
          '  var request = event.request;',
          "  request.headers['x-forwarded-host'] = { value: request.headers.host.value };",
          '  return request;',
          '}',
        ].join('\n'),
      ),
    });

    const spaRewrite = new cloudfront.Function(this, 'SpaRewriteFn', {
      comment: 'Serve index.html for client-side routes',
      runtime: cloudfront.FunctionRuntime.JS_2_0,
      code: cloudfront.FunctionCode.fromInline(
        [
          'function handler(event) {',
          '  var request = event.request;',
          "  if (request.uri.indexOf('.') === -1) { request.uri = '/index.html'; }",
          '  return request;',
          '}',
        ].join('\n'),
      ),
    });

    const apiRequestPolicy = new cloudfront.OriginRequestPolicy(this, 'ApiRequestPolicy', {
      comment: 'Headers the URL shortener API needs; no cookies',
      headerBehavior: cloudfront.OriginRequestHeaderBehavior.allowList(...API_FORWARDED_HEADERS),
      queryStringBehavior: cloudfront.OriginRequestQueryStringBehavior.all(),
      cookieBehavior: cloudfront.OriginRequestCookieBehavior.none(),
    });

    const hsts = {
      accessControlMaxAge: cdk.Duration.seconds(63072000),
      includeSubdomains: true,
      preload: true,
      override: true,
    };

    const spaHeaders = new cloudfront.ResponseHeadersPolicy(this, 'SpaHeaders', {
      comment: 'Security headers for the SPA',
      securityHeadersBehavior: {
        strictTransportSecurity: hsts,
        contentTypeOptions: { override: true },
        frameOptions: { frameOption: cloudfront.HeadersFrameOption.DENY, override: true },
        referrerPolicy: {
          referrerPolicy: cloudfront.HeadersReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN,
          override: true,
        },
        xssProtection: { protection: true, modeBlock: true, override: true },
        contentSecurityPolicy: {
          // 'unsafe-inline' styles are needed by the chart library's inline SVG styles.
          contentSecurityPolicy: [
            "default-src 'self'",
            "script-src 'self'",
            "style-src 'self' 'unsafe-inline'",
            "img-src 'self' data:",
            "connect-src 'self'",
            "font-src 'self'",
            "object-src 'none'",
            "base-uri 'self'",
            "form-action 'self'",
            "frame-ancestors 'none'",
          ].join('; '),
          override: true,
        },
      },
    });

    // No Referrer-Policy here: on a redirect it would change what the destination site receives.
    const apiHeaders = new cloudfront.ResponseHeadersPolicy(this, 'ApiHeaders', {
      comment: 'Security headers for API responses and redirects',
      securityHeadersBehavior: {
        strictTransportSecurity: hsts,
        contentTypeOptions: { override: true },
        frameOptions: { frameOption: cloudfront.HeadersFrameOption.DENY, override: true },
      },
    });

    const apiBehavior: cloudfront.BehaviorOptions = {
      origin: apiOrigin,
      viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
      allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
      cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
      originRequestPolicy: apiRequestPolicy,
      responseHeadersPolicy: apiHeaders,
      functionAssociations: [
        { function: forwardHost, eventType: cloudfront.FunctionEventType.VIEWER_REQUEST },
      ],
    };

    const spaBehavior: cloudfront.BehaviorOptions = {
      origin: s3Origin,
      viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
      allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD,
      cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
      responseHeadersPolicy: spaHeaders,
      compress: true,
    };

    this.distribution = new cloudfront.Distribution(this, 'Distribution', {
      comment: 'URL shortener: SPA + API',
      defaultRootObject: 'index.html',
      priceClass: cloudfront.PriceClass.PRICE_CLASS_100,
      httpVersion: cloudfront.HttpVersion.HTTP2_AND_3,
      defaultBehavior: apiBehavior,
      additionalBehaviors: {
        '/api/*': apiBehavior,
        '/assets/*': spaBehavior,
        '/analytics/*': {
          ...spaBehavior,
          functionAssociations: [
            { function: spaRewrite, eventType: cloudfront.FunctionEventType.VIEWER_REQUEST },
          ],
        },
        '/*.*': spaBehavior,
      },
    });

    const dist = props.frontendDist ?? FRONTEND_DIST;

    // Hashed bundles never change, so they can be cached for a year.
    new s3deploy.BucketDeployment(this, 'DeployAssets', {
      sources: [s3deploy.Source.asset(path.join(dist, 'assets'))],
      destinationBucket: this.bucket,
      destinationKeyPrefix: 'assets/',
      cacheControl: [s3deploy.CacheControl.fromString('public, max-age=31536000, immutable')],
      prune: true,
    });

    // index.html, favicon.svg and robots.txt keep their names, so browsers must revalidate them.
    new s3deploy.BucketDeployment(this, 'DeployRoot', {
      sources: [s3deploy.Source.asset(dist, { exclude: ['assets', 'assets/*'] })],
      destinationBucket: this.bucket,
      exclude: ['assets/*'],
      cacheControl: [s3deploy.CacheControl.fromString('no-cache')],
      prune: true,
      distribution: this.distribution,
      distributionPaths: ['/*'],
    });

    const publicUrl = `https://${this.distribution.distributionDomainName}`;
    new cdk.CfnOutput(this, 'PublicUrl', { value: publicUrl });
    new cdk.CfnOutput(this, 'DistributionDomainName', {
      value: this.distribution.distributionDomainName,
    });
    new cdk.CfnOutput(this, 'DistributionId', { value: this.distribution.distributionId });
    new cdk.CfnOutput(this, 'FrontendBucketName', { value: this.bucket.bucketName });
  }
}
