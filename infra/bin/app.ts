#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib';
import { DynamoDbStack } from '../lib/DynamoDbStack';

const app = new cdk.App();

// Account and region come from the AWS CLI configuration at deploy time; nothing is hardcoded.
const env = {
  account: process.env.CDK_DEFAULT_ACCOUNT,
  region: process.env.CDK_DEFAULT_REGION,
};

new DynamoDbStack(app, 'UrlShortener-DynamoDb', {
  env,
  description: 'URL shortener: DynamoDB tables (url-links, url-analytics)',
});
