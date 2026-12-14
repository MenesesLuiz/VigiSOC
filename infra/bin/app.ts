#!/usr/bin/env node
import { App, Validations } from 'aws-cdk-lib';
import { AwsSolutionsChecks } from 'cdk-nag';
import { VigiSocStack } from '../lib/vigisoc-stack.js';

const app = new App();

function context(name: string): string {
  const value: unknown = app.node.tryGetContext(name);
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`Missing context value "${name}" (see cdk.json)`);
  }
  return value;
}

// Operator of the CLI, passed at deploy time (`-c operatorRoleArn=... -c operatorUserId=...`).
const roleArn: unknown = app.node.tryGetContext('operatorRoleArn');
const userId: unknown = app.node.tryGetContext('operatorUserId');
const operator =
  typeof roleArn === 'string' && roleArn && typeof userId === 'string' && userId
    ? { roleArn, userId }
    : undefined;

new VigiSocStack(app, 'VigiSoc', {
  modelId: context('modelId'),
  sellerPayTo: context('sellerPayTo'),
  facilitatorUrl: context('facilitatorUrl'),
  loginDomainPrefix: context('loginDomainPrefix'),
  ...(operator && { operator }),
  env: {
    ...(process.env.CDK_DEFAULT_ACCOUNT && { account: process.env.CDK_DEFAULT_ACCOUNT }),
    ...(process.env.CDK_DEFAULT_REGION && { region: process.env.CDK_DEFAULT_REGION }),
  },
});

// cdk-nag v3 runs as a CDK policy-validation plugin: unacknowledged errors fail `cdk synth`.
Validations.of(app).addPlugins(new AwsSolutionsChecks(app, { verbose: true }));
