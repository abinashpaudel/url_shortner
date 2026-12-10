#!/usr/bin/env node
import * as fs from 'fs';
import * as cdk from 'aws-cdk-lib';
import { ApiGatewayStack } from '../lib/ApiGatewayStack';
import { DynamoDbStack } from '../lib/DynamoDbStack';
import { FRONTEND_DIST, FrontendStack } from '../lib/FrontendStack';
import { LambdaStack } from '../lib/LambdaStack';

const app = new cdk.App();

// Account and region come from the AWS CLI configuration at deploy time; nothing is hardcoded.
const env = {
  account: process.env.CDK_DEFAULT_ACCOUNT,
  region: process.env.CDK_DEFAULT_REGION,
};

const data = new DynamoDbStack(app, 'UrlShortener-DynamoDb', {
  env,
  description: 'URL shortener: DynamoDB tables (url-links, url-analytics)',
});

const compute = new LambdaStack(app, 'UrlShortener-Lambda', {
  env,
  description: 'URL shortener: API Lambda function and its IAM role',
  linksTable: data.linksTable,
  analyticsTable: data.analyticsTable,
  analyticsGsiArn: data.analyticsGsiArn,
});

// Origins allowed to call the API cross-origin. The production frontend is served from the same
// CloudFront domain as the API, so it needs no CORS; this covers local frontend development.
const allowedOrigins = (app.node.tryGetContext('allowedOrigins') as string | undefined)
  ?.split(',')
  .map((o) => o.trim())
  .filter(Boolean) ?? ['http://localhost:5173'];

const api = new ApiGatewayStack(app, 'UrlShortener-Api', {
  env,
  description: 'URL shortener: HTTP API Gateway',
  fn: compute.fn,
  allowedOrigins,
});

// The SPA must be built (with its API key) before this stack can be synthesized.
// scripts/deploy.sh does that; without a build the stack is left out rather than failing synth.
if (fs.existsSync(`${FRONTEND_DIST}/index.html`)) {
  new FrontendStack(app, 'UrlShortener-Frontend', {
    env,
    description: 'URL shortener: CloudFront distribution and S3 bucket for the SPA',
    apiDomain: api.apiDomain,
  });
} else {
  console.warn(
    `Skipping UrlShortener-Frontend: ${FRONTEND_DIST}/index.html not found. Run scripts/deploy.sh.`,
  );
}
