import * as cdk from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import { ApiGatewayStack } from '../lib/ApiGatewayStack';

function synth(allowedOrigins = ['http://localhost:5173']): Template {
  const app = new cdk.App();
  const fnStack = new cdk.Stack(app, 'Fn');
  const fn = new lambda.Function(fnStack, 'F', {
    runtime: lambda.Runtime.NODEJS_24_X,
    handler: 'index.handler',
    code: lambda.Code.fromInline('exports.handler = async () => ({});'),
  });
  return Template.fromStack(new ApiGatewayStack(app, 'Api', { fn, allowedOrigins }));
}

describe('ApiGatewayStack', () => {
  const template = synth();

  describe('API', () => {
    it('is an HTTP API, not a REST API', () => {
      template.resourceCountIs('AWS::ApiGatewayV2::Api', 1);
      template.hasResourceProperties('AWS::ApiGatewayV2::Api', { ProtocolType: 'HTTP' });
      template.resourceCountIs('AWS::ApiGateway::RestApi', 0);
    });

    it('auto-deploys the $default stage', () => {
      template.hasResourceProperties('AWS::ApiGatewayV2::Stage', {
        StageName: '$default',
        AutoDeploy: true,
      });
    });
  });

  describe('routes', () => {
    it.each([
      'POST /api/links',
      'GET /api/links/{code}/analytics',
      'DELETE /api/links/{code}',
      'GET /health',
      'GET /{code}',
    ])('registers %s', (routeKey) => {
      template.hasResourceProperties('AWS::ApiGatewayV2::Route', { RouteKey: routeKey });
    });

    it('registers exactly five routes (no catch-all)', () => {
      template.resourceCountIs('AWS::ApiGatewayV2::Route', 5);
      const keys = Object.values(template.findResources('AWS::ApiGatewayV2::Route')).map(
        (r) => (r as { Properties: { RouteKey: string } }).Properties.RouteKey,
      );
      expect(keys).not.toContain('$default');
      expect(keys.some((k) => k.includes('{proxy+}'))).toBe(false);
    });

    it('integrates every route with the Lambda (payload format 2.0)', () => {
      template.hasResourceProperties('AWS::ApiGatewayV2::Integration', {
        IntegrationType: 'AWS_PROXY',
        PayloadFormatVersion: '2.0',
      });
    });

    it('allows API Gateway to invoke the function', () => {
      template.hasResourceProperties('AWS::Lambda::Permission', {
        Action: 'lambda:InvokeFunction',
        Principal: 'apigateway.amazonaws.com',
      });
    });
  });

  describe('CORS', () => {
    it('does not allow every origin', () => {
      template.hasResourceProperties('AWS::ApiGatewayV2::Api', {
        CorsConfiguration: { AllowOrigins: ['http://localhost:5173'] },
      });
    });

    it('allows GET, POST, DELETE and OPTIONS', () => {
      template.hasResourceProperties('AWS::ApiGatewayV2::Api', {
        CorsConfiguration: Match.objectLike({
          AllowMethods: Match.arrayWith(['GET', 'POST', 'DELETE', 'OPTIONS']),
        }),
      });
    });

    it('allows the x-api-key and x-management-token headers', () => {
      template.hasResourceProperties('AWS::ApiGatewayV2::Api', {
        CorsConfiguration: Match.objectLike({
          AllowHeaders: Match.arrayWith(['x-api-key', 'x-management-token']),
        }),
      });
    });

    it('refuses a wildcard origin at synth time', () => {
      expect(() => synth(['*'])).toThrow(/not allowed/);
      expect(() => synth([])).toThrow(/explicit origins/);
    });
  });

  describe('throttling', () => {
    it('limits bursts to 500 and the steady rate to 100 requests per second', () => {
      template.hasResourceProperties('AWS::ApiGatewayV2::Stage', {
        DefaultRouteSettings: Match.objectLike({
          ThrottlingBurstLimit: 500,
          ThrottlingRateLimit: 100,
        }),
      });
    });
  });

  describe('access logs', () => {
    it('writes access logs to a 90-day log group', () => {
      template.hasResourceProperties('AWS::Logs::LogGroup', {
        LogGroupName: '/aws/apigateway/url-shortener',
        RetentionInDays: 90,
      });
    });

    it('logs caller IP, route and status, but no headers or bodies', () => {
      const stage = Object.values(template.findResources('AWS::ApiGatewayV2::Stage'))[0] as {
        Properties: { AccessLogSettings: { Format: string } };
      };
      const format = stage.Properties.AccessLogSettings.Format;
      expect(format).toContain('$context.identity.sourceIp');
      expect(format).toContain('$context.routeKey');
      expect(format).toContain('$context.status');
      expect(format).not.toMatch(/request\.header|requestBody|x-management-token|x-api-key/i);
    });
  });

  describe('outputs', () => {
    it.each(['ApiEndpoint', 'ApiId'])('exports %s', (name) => {
      expect(template.toJSON().Outputs).toHaveProperty(name);
    });
  });
});
