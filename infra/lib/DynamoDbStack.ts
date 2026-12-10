import * as cdk from 'aws-cdk-lib';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import { Construct } from 'constructs';

export const ANALYTICS_GSI_NAME = 'code-timestamp-index';

/**
 * The two DynamoDB tables.
 *
 * url-links:     one item per short link, partition key `code`. `expiresAt` (epoch seconds)
 *                is the TTL attribute.
 * url-analytics: one item per click, partition key `pk` ("LINK#{code}"), sort key `sk`
 *                ("CLICK#{timestamp}#{suffix}"), plus a GSI for time-range queries.
 *
 * Both tables are RETAINed on stack deletion so a mistaken `cdk destroy` cannot lose data.
 */
export class DynamoDbStack extends cdk.Stack {
  public readonly linksTable: dynamodb.Table;
  public readonly analyticsTable: dynamodb.Table;
  /** ARN of the analytics GSI; needed for the Lambda's IAM policy (Query on the index). */
  public readonly analyticsGsiArn: string;

  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    this.linksTable = new dynamodb.Table(this, 'LinksTable', {
      tableName: 'url-links',
      partitionKey: { name: 'code', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      encryption: dynamodb.TableEncryption.AWS_MANAGED,
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true },
      timeToLiveAttribute: 'expiresAt',
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });

    this.analyticsTable = new dynamodb.Table(this, 'AnalyticsTable', {
      tableName: 'url-analytics',
      partitionKey: { name: 'pk', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'sk', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      encryption: dynamodb.TableEncryption.AWS_MANAGED,
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true },
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });

    this.analyticsTable.addGlobalSecondaryIndex({
      indexName: ANALYTICS_GSI_NAME,
      partitionKey: { name: 'pk', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'timestamp', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    this.analyticsGsiArn = `${this.analyticsTable.tableArn}/index/${ANALYTICS_GSI_NAME}`;

    new cdk.CfnOutput(this, 'LinksTableName', {
      value: this.linksTable.tableName,
      exportName: 'UrlShortener-LinksTableName',
    });
    new cdk.CfnOutput(this, 'LinksTableArn', {
      value: this.linksTable.tableArn,
      exportName: 'UrlShortener-LinksTableArn',
    });
    new cdk.CfnOutput(this, 'AnalyticsTableName', {
      value: this.analyticsTable.tableName,
      exportName: 'UrlShortener-AnalyticsTableName',
    });
    new cdk.CfnOutput(this, 'AnalyticsTableArn', {
      value: this.analyticsTable.tableArn,
      exportName: 'UrlShortener-AnalyticsTableArn',
    });
    new cdk.CfnOutput(this, 'AnalyticsGsiArn', {
      value: this.analyticsGsiArn,
      exportName: 'UrlShortener-AnalyticsGsiArn',
    });
  }
}
