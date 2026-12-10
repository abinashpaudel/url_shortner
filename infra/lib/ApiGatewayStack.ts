import * as cdk from 'aws-cdk-lib';
import * as apigw from 'aws-cdk-lib/aws-apigateway';
import * as apigwv2 from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as logs from 'aws-cdk-lib/aws-logs';
import { Construct } from 'constructs';

export interface ApiGatewayStackProps extends cdk.StackProps {
  fn: lambda.IFunction;
  /** Browser origins allowed to call the API cross-origin. Never "*". */
  allowedOrigins: string[];
}

/**
 * HTTP API (not REST API: lower latency and cost, and nothing here needs REST-only features).
 *
 * Only the five routes the service exposes are registered, so any other path is rejected by
 * API Gateway without invoking the Lambda. The x-api-key check for the protected routes is done
 * in the application (middleware/apiKey.ts) rather than by a Lambda authorizer: same effect,
 * no second function, no extra invocation per request.
 */
export class ApiGatewayStack extends cdk.Stack {
  public readonly api: apigwv2.HttpApi;
  /** e.g. abc123.execute-api.us-west-2.amazonaws.com; used as the CloudFront origin. */
  public readonly apiDomain: string;

  constructor(scope: Construct, id: string, props: ApiGatewayStackProps) {
    super(scope, id, props);

    if (props.allowedOrigins.length === 0 || props.allowedOrigins.includes('*')) {
      throw new Error('allowedOrigins must list explicit origins; "*" is not allowed');
    }

    this.api = new apigwv2.HttpApi(this, 'HttpApi', {
      apiName: 'url-shortener',
      description: 'URL shortener API',
      createDefaultStage: false,
      corsPreflight: {
        allowOrigins: props.allowedOrigins,
        allowMethods: [
          apigwv2.CorsHttpMethod.GET,
          apigwv2.CorsHttpMethod.POST,
          apigwv2.CorsHttpMethod.DELETE,
          apigwv2.CorsHttpMethod.OPTIONS,
        ],
        allowHeaders: ['content-type', 'x-api-key', 'x-management-token', 'x-request-id'],
        exposeHeaders: ['x-request-id'],
        maxAge: cdk.Duration.seconds(300),
      },
    });

    // Access logs record who called what, without headers or bodies, so no tokens are logged.
    const accessLogs = new logs.LogGroup(this, 'AccessLogs', {
      logGroupName: '/aws/apigateway/url-shortener',
      retention: logs.RetentionDays.THREE_MONTHS,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    this.api.addStage('DefaultStage', {
      stageName: '$default',
      autoDeploy: true,
      throttle: { burstLimit: 500, rateLimit: 100 },
      accessLogSettings: {
        destination: new apigwv2.LogGroupLogDestination(accessLogs),
        format: apigw.AccessLogFormat.custom(
          JSON.stringify({
            requestId: '$context.requestId',
            ip: '$context.identity.sourceIp',
            requestTime: '$context.requestTime',
            method: '$context.httpMethod',
            routeKey: '$context.routeKey',
            path: '$context.path',
            status: '$context.status',
            responseLength: '$context.responseLength',
            integrationLatencyMs: '$context.integrationLatency',
            integrationError: '$context.integrationErrorMessage',
            userAgent: '$context.identity.userAgent',
          }),
        ),
      },
    });

    const integration = new HttpLambdaIntegration('LambdaIntegration', props.fn);
    const { GET, POST, DELETE } = apigwv2.HttpMethod;
    this.api.addRoutes({ path: '/api/links', methods: [POST], integration });
    this.api.addRoutes({ path: '/api/links/{code}/analytics', methods: [GET], integration });
    this.api.addRoutes({ path: '/api/links/{code}', methods: [DELETE], integration });
    this.api.addRoutes({ path: '/health', methods: [GET], integration });
    this.api.addRoutes({ path: '/{code}', methods: [GET], integration });

    this.apiDomain = `${this.api.apiId}.execute-api.${this.region}.${this.urlSuffix}`;

    new cdk.CfnOutput(this, 'ApiEndpoint', { value: this.api.apiEndpoint });
    new cdk.CfnOutput(this, 'ApiId', { value: this.api.apiId });
  }
}
