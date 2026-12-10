import * as cdk from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { DynamoDbStack } from '../lib/DynamoDbStack';

function synth(): Template {
  const app = new cdk.App();
  const stack = new DynamoDbStack(app, 'TestStack');
  return Template.fromStack(stack);
}

function tableResource(
  template: Template,
  tableName: string,
): { Type: string; Properties: Record<string, unknown>; DeletionPolicy?: string } {
  const tables = template.findResources('AWS::DynamoDB::Table', {
    Properties: { TableName: tableName },
  });
  const [resource] = Object.values(tables);
  if (!resource) throw new Error(`Table ${tableName} not found in template`);
  return resource as { Type: string; Properties: Record<string, unknown>; DeletionPolicy?: string };
}

describe('DynamoDbStack', () => {
  const template = synth();

  it('creates exactly two tables', () => {
    template.resourceCountIs('AWS::DynamoDB::Table', 2);
  });

  describe('url-links table', () => {
    it('has partition key "code" (STRING) and no sort key', () => {
      template.hasResourceProperties('AWS::DynamoDB::Table', {
        TableName: 'url-links',
        KeySchema: [{ AttributeName: 'code', KeyType: 'HASH' }],
        AttributeDefinitions: [{ AttributeName: 'code', AttributeType: 'S' }],
      });
    });

    it('uses on-demand billing', () => {
      template.hasResourceProperties('AWS::DynamoDB::Table', {
        TableName: 'url-links',
        BillingMode: 'PAY_PER_REQUEST',
      });
    });

    it('enables server-side encryption with the AWS managed key', () => {
      template.hasResourceProperties('AWS::DynamoDB::Table', {
        TableName: 'url-links',
        SSESpecification: { SSEEnabled: true },
      });
    });

    it('enables point-in-time recovery', () => {
      template.hasResourceProperties('AWS::DynamoDB::Table', {
        TableName: 'url-links',
        PointInTimeRecoverySpecification: { PointInTimeRecoveryEnabled: true },
      });
    });

    it('uses expiresAt as the TTL attribute', () => {
      template.hasResourceProperties('AWS::DynamoDB::Table', {
        TableName: 'url-links',
        TimeToLiveSpecification: { AttributeName: 'expiresAt', Enabled: true },
      });
    });

    it('is retained when the stack is deleted', () => {
      expect(tableResource(template, 'url-links').DeletionPolicy).toBe('Retain');
    });

    it('has no secondary indexes', () => {
      expect(tableResource(template, 'url-links').Properties).not.toHaveProperty(
        'GlobalSecondaryIndexes',
      );
    });
  });

  describe('url-analytics table', () => {
    it('has partition key "pk" and sort key "sk", both STRING', () => {
      template.hasResourceProperties('AWS::DynamoDB::Table', {
        TableName: 'url-analytics',
        KeySchema: [
          { AttributeName: 'pk', KeyType: 'HASH' },
          { AttributeName: 'sk', KeyType: 'RANGE' },
        ],
        AttributeDefinitions: Match.arrayWith([
          { AttributeName: 'pk', AttributeType: 'S' },
          { AttributeName: 'sk', AttributeType: 'S' },
        ]),
      });
    });

    it('uses on-demand billing', () => {
      template.hasResourceProperties('AWS::DynamoDB::Table', {
        TableName: 'url-analytics',
        BillingMode: 'PAY_PER_REQUEST',
      });
    });

    it('enables server-side encryption', () => {
      template.hasResourceProperties('AWS::DynamoDB::Table', {
        TableName: 'url-analytics',
        SSESpecification: { SSEEnabled: true },
      });
    });

    it('enables point-in-time recovery', () => {
      template.hasResourceProperties('AWS::DynamoDB::Table', {
        TableName: 'url-analytics',
        PointInTimeRecoverySpecification: { PointInTimeRecoveryEnabled: true },
      });
    });

    it('has no TTL, so analytics are retained indefinitely', () => {
      expect(tableResource(template, 'url-analytics').Properties).not.toHaveProperty(
        'TimeToLiveSpecification',
      );
    });

    it('is retained when the stack is deleted', () => {
      expect(tableResource(template, 'url-analytics').DeletionPolicy).toBe('Retain');
    });

    it('has the code-timestamp-index GSI keyed on pk and timestamp', () => {
      template.hasResourceProperties('AWS::DynamoDB::Table', {
        TableName: 'url-analytics',
        GlobalSecondaryIndexes: [
          {
            IndexName: 'code-timestamp-index',
            KeySchema: [
              { AttributeName: 'pk', KeyType: 'HASH' },
              { AttributeName: 'timestamp', KeyType: 'RANGE' },
            ],
            Projection: { ProjectionType: 'ALL' },
          },
        ],
      });
    });

    it('declares the GSI sort key "timestamp" as a STRING attribute', () => {
      template.hasResourceProperties('AWS::DynamoDB::Table', {
        TableName: 'url-analytics',
        AttributeDefinitions: Match.arrayWith([{ AttributeName: 'timestamp', AttributeType: 'S' }]),
      });
    });
  });

  describe('capacity', () => {
    it('does not provision any fixed throughput on either table', () => {
      for (const name of ['url-links', 'url-analytics']) {
        expect(tableResource(template, name).Properties).not.toHaveProperty(
          'ProvisionedThroughput',
        );
      }
    });
  });

  describe('outputs', () => {
    it.each([
      'LinksTableName',
      'LinksTableArn',
      'AnalyticsTableName',
      'AnalyticsTableArn',
      'AnalyticsGsiArn',
    ])('exports %s', (outputName) => {
      expect(template.toJSON().Outputs).toHaveProperty(outputName);
    });

    it('builds the GSI ARN from the analytics table ARN', () => {
      const app = new cdk.App();
      const stack = new DynamoDbStack(app, 'ArnStack');
      expect(stack.analyticsGsiArn).toContain('/index/code-timestamp-index');
    });
  });

  describe('no hardcoded environment', () => {
    it('contains no account IDs or region-specific literals in the template', () => {
      const json = JSON.stringify(template.toJSON());
      expect(json).not.toMatch(/\b\d{12}\b/);
    });
  });
});
