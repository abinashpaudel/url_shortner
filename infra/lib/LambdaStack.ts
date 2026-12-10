import * as path from 'path';
import * as cdk from 'aws-cdk-lib';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as logs from 'aws-cdk-lib/aws-logs';
import { Construct } from 'constructs';

export interface LambdaStackProps extends cdk.StackProps {
  linksTable: dynamodb.ITable;
  analyticsTable: dynamodb.ITable;
  analyticsGsiArn: string;
  /** Override the deployment package (tests use inline code). Defaults to backend/dist. */
  code?: lambda.Code;
}

/** Default location of the esbuild bundle produced by `npm run build` in backend/. */
export const BACKEND_DIST = path.join(__dirname, '..', '..', 'backend', 'dist');

/**
 * The single Lambda function that serves every route.
 *
 * IAM is written out action by action instead of using grantReadWriteData, which would also
 * grant Scan, BatchWriteItem and DescribeTable. The function needs none of them.
 */
export class LambdaStack extends cdk.Stack {
  public readonly fn: lambda.Function;

  constructor(scope: Construct, id: string, props: LambdaStackProps) {
    super(scope, id, props);

    const logGroup = new logs.LogGroup(this, 'ApiFunctionLogs', {
      logGroupName: '/aws/lambda/url-shortener-api',
      // 90 days keeps an audit trail for abuse reports (THREAT_MODEL.md TM-011).
      retention: logs.RetentionDays.THREE_MONTHS,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    this.fn = new lambda.Function(this, 'ApiFunction', {
      functionName: 'url-shortener-api',
      description: 'URL shortener API (Hono): create, redirect, analytics, delete',
      // Node 20 reached end of life in April 2026; 24 is the current LTS.
      runtime: lambda.Runtime.NODEJS_24_X,
      architecture: lambda.Architecture.ARM_64,
      handler: 'index.handler',
      code: props.code ?? lambda.Code.fromAsset(BACKEND_DIST),
      memorySize: 256,
      timeout: cdk.Duration.seconds(10),
      logGroup,
      environment: {
        LINKS_TABLE: props.linksTable.tableName,
        ANALYTICS_TABLE: props.analyticsTable.tableName,
        NODE_ENV: 'production',
        // Stack traces in CloudWatch point at the TypeScript source, not the bundle.
        NODE_OPTIONS: '--enable-source-maps',
      },
    });

    this.fn.addToRolePolicy(
      new iam.PolicyStatement({
        sid: 'LinksTableAccess',
        actions: [
          'dynamodb:GetItem',
          'dynamodb:PutItem',
          'dynamodb:UpdateItem',
          'dynamodb:DeleteItem',
        ],
        resources: [props.linksTable.tableArn],
      }),
    );
    this.fn.addToRolePolicy(
      new iam.PolicyStatement({
        sid: 'AnalyticsTableAccess',
        actions: ['dynamodb:PutItem', 'dynamodb:Query'],
        resources: [props.analyticsTable.tableArn],
      }),
    );
    this.fn.addToRolePolicy(
      new iam.PolicyStatement({
        sid: 'AnalyticsIndexQuery',
        actions: ['dynamodb:Query'],
        resources: [props.analyticsGsiArn],
      }),
    );

    new cdk.CfnOutput(this, 'LambdaFunctionArn', { value: this.fn.functionArn });
    new cdk.CfnOutput(this, 'LambdaFunctionName', { value: this.fn.functionName });
  }
}
