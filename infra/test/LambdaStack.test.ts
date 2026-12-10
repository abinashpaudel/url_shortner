import * as cdk from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import { DynamoDbStack } from '../lib/DynamoDbStack';
import { LambdaStack } from '../lib/LambdaStack';

interface Statement {
  Sid?: string;
  Effect: string;
  Action: string | string[];
  Resource: unknown;
}

function synth(): { template: Template; statements: Statement[] } {
  const app = new cdk.App();
  const data = new DynamoDbStack(app, 'Data');
  const stack = new LambdaStack(app, 'Fn', {
    linksTable: data.linksTable,
    analyticsTable: data.analyticsTable,
    analyticsGsiArn: data.analyticsGsiArn,
    code: lambda.Code.fromInline('exports.handler = async () => ({});'),
  });
  const template = Template.fromStack(stack);
  const statements = Object.values(template.findResources('AWS::IAM::Policy')).flatMap(
    (p) =>
      (p as { Properties: { PolicyDocument: { Statement: Statement[] } } }).Properties
        .PolicyDocument.Statement,
  );
  return { template, statements };
}

function actionsOf(s: Statement): string[] {
  return Array.isArray(s.Action) ? s.Action : [s.Action];
}

describe('LambdaStack', () => {
  const { template, statements } = synth();
  const allActions = statements.flatMap(actionsOf);

  describe('function configuration', () => {
    it('uses the Node.js 24 runtime on arm64', () => {
      template.hasResourceProperties('AWS::Lambda::Function', {
        Runtime: 'nodejs24.x',
        Architectures: ['arm64'],
      });
    });

    it('has 256 MB of memory and a 10 second timeout', () => {
      template.hasResourceProperties('AWS::Lambda::Function', { MemorySize: 256, Timeout: 10 });
    });

    it('uses index.handler', () => {
      template.hasResourceProperties('AWS::Lambda::Function', { Handler: 'index.handler' });
    });

    it('has a stable function name', () => {
      template.hasResourceProperties('AWS::Lambda::Function', {
        FunctionName: 'url-shortener-api',
      });
    });
  });

  describe('environment variables', () => {
    it.each(['LINKS_TABLE', 'ANALYTICS_TABLE'])('sets %s from the DynamoDB stack', (name) => {
      template.hasResourceProperties('AWS::Lambda::Function', {
        Environment: { Variables: Match.objectLike({ [name]: Match.anyValue() }) },
      });
    });

    it('sets NODE_ENV to production', () => {
      template.hasResourceProperties('AWS::Lambda::Function', {
        Environment: { Variables: Match.objectLike({ NODE_ENV: 'production' }) },
      });
    });

    it('enables source maps for readable stack traces', () => {
      template.hasResourceProperties('AWS::Lambda::Function', {
        Environment: { Variables: Match.objectLike({ NODE_OPTIONS: '--enable-source-maps' }) },
      });
    });

    it('contains no secrets or AWS credentials', () => {
      const vars = JSON.stringify(
        Object.values(template.findResources('AWS::Lambda::Function'))[0],
      );
      expect(vars).not.toMatch(/AWS_ACCESS_KEY|AWS_SECRET|PASSWORD/i);
    });
  });

  describe('API key', () => {
    it('creates a generated Secrets Manager secret with no punctuation', () => {
      template.hasResourceProperties('AWS::SecretsManager::Secret', {
        Name: 'url-shortener/api-key',
        GenerateSecretString: Match.objectLike({ PasswordLength: 40, ExcludePunctuation: true }),
      });
    });

    it('passes API_KEY as a CloudFormation dynamic reference, never a literal', () => {
      const fn = Object.values(template.findResources('AWS::Lambda::Function'))[0] as {
        Properties: { Environment: { Variables: Record<string, unknown> } };
      };
      const apiKey = JSON.stringify(fn.Properties.Environment.Variables.API_KEY);
      expect(apiKey).toContain('{{resolve:secretsmanager:');
    });

    it('does not grant the function permission to read the secret at runtime', () => {
      expect(allActions).not.toContain('secretsmanager:GetSecretValue');
    });

    it('exports the secret ARN so the frontend build can fetch the key', () => {
      expect(template.toJSON().Outputs).toHaveProperty('ApiKeySecretArn');
    });
  });

  describe('IAM policy (least privilege)', () => {
    it('does not grant dynamodb:Scan', () => {
      expect(allActions).not.toContain('dynamodb:Scan');
    });

    it('does not grant dynamodb:DescribeTable', () => {
      expect(allActions).not.toContain('dynamodb:DescribeTable');
    });

    it('does not grant batch operations', () => {
      expect(allActions.filter((a) => a.includes('Batch'))).toEqual([]);
    });

    it('uses no wildcard actions', () => {
      expect(allActions.filter((a) => a.includes('*'))).toEqual([]);
    });

    it('uses no wildcard resources', () => {
      for (const s of statements) expect(s.Resource).not.toBe('*');
    });

    it('grants exactly Get/Put/Update/Delete on url-links', () => {
      const s = statements.find((x) => x.Sid === 'LinksTableAccess');
      expect(actionsOf(s as Statement).sort()).toEqual([
        'dynamodb:DeleteItem',
        'dynamodb:GetItem',
        'dynamodb:PutItem',
        'dynamodb:UpdateItem',
      ]);
    });

    it('grants exactly PutItem and Query on url-analytics', () => {
      const s = statements.find((x) => x.Sid === 'AnalyticsTableAccess');
      expect(actionsOf(s as Statement).sort()).toEqual(['dynamodb:PutItem', 'dynamodb:Query']);
    });

    it('grants Query on the analytics GSI', () => {
      const s = statements.find((x) => x.Sid === 'AnalyticsIndexQuery');
      expect(actionsOf(s as Statement)).toEqual(['dynamodb:Query']);
      expect(JSON.stringify(s?.Resource)).toContain('/index/code-timestamp-index');
    });

    it('allows only these three DynamoDB statements, all Allow', () => {
      const dynamo = statements.filter((s) => actionsOf(s).some((a) => a.startsWith('dynamodb:')));
      expect(dynamo.map((s) => s.Sid).sort()).toEqual([
        'AnalyticsIndexQuery',
        'AnalyticsTableAccess',
        'LinksTableAccess',
      ]);
      for (const s of dynamo) expect(s.Effect).toBe('Allow');
    });

    it('lets Lambda write logs through the standard execution role', () => {
      template.hasResourceProperties('AWS::IAM::Role', {
        ManagedPolicyArns: Match.arrayWith([
          Match.objectLike({
            'Fn::Join': Match.arrayWith([
              Match.arrayWith([Match.stringLikeRegexp('AWSLambdaBasicExecutionRole')]),
            ]),
          }),
        ]),
      });
    });
  });

  describe('logging', () => {
    it('keeps logs for 90 days', () => {
      template.hasResourceProperties('AWS::Logs::LogGroup', {
        LogGroupName: '/aws/lambda/url-shortener-api',
        RetentionInDays: 90,
      });
    });
  });

  describe('outputs', () => {
    it.each(['LambdaFunctionArn', 'LambdaFunctionName'])('exports %s', (name) => {
      expect(template.toJSON().Outputs).toHaveProperty(name);
    });
  });
});
