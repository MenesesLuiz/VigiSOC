#!/usr/bin/env node
import { App, Validations } from 'aws-cdk-lib';
import { AwsSolutionsChecks } from 'cdk-nag';
import { VigiSocStack } from '../lib/vigisoc-stack.js';

const app = new App();

const modelId: unknown = app.node.tryGetContext('modelId');
if (typeof modelId !== 'string' || modelId.length === 0) {
  throw new Error('Missing context value "modelId" (see cdk.json)');
}

// Operator of the CLI, passed at deploy time (`-c operatorRoleArn=... -c operatorUserId=...`).
const roleArn: unknown = app.node.tryGetContext('operatorRoleArn');
const userId: unknown = app.node.tryGetContext('operatorUserId');
const operator =
  typeof roleArn === 'string' && roleArn && typeof userId === 'string' && userId
    ? { roleArn, userId }
    : undefined;

new VigiSocStack(app, 'VigiSoc', {
  modelId,
  ...(operator && { operator }),
  env: {
    ...(process.env.CDK_DEFAULT_ACCOUNT && { account: process.env.CDK_DEFAULT_ACCOUNT }),
    ...(process.env.CDK_DEFAULT_REGION && { region: process.env.CDK_DEFAULT_REGION }),
  },
});

// cdk-nag v3 runs as a CDK policy-validation plugin: unacknowledged errors fail `cdk synth`.
Validations.of(app).addPlugins(new AwsSolutionsChecks(app, { verbose: true }));
