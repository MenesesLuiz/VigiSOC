import * as iam from 'aws-cdk-lib/aws-iam';
import { describe, expect, it } from 'vitest';
import { buildStack, MODEL_ID, withNag } from './helpers.js';

describe('VigiSocStack', () => {
  it('keeps the model id it was given', () => {
    expect(buildStack().stack.modelId).toBe(MODEL_ID);
  });
});

describe('cdk-nag AwsSolutions', () => {
  it.each([
    ['a concrete account/region', false],
    ['an environment-agnostic stack', true],
  ])('synthesizes with no unacknowledged findings for %s', (_label, envAgnostic) => {
    const { app } = buildStack({ envAgnostic });
    expect(() => withNag(app).synth()).not.toThrow();
  });

  // Proves the gate is armed: a new wildcard without a reason breaks the synth.
  it('blocks a wildcard permission that has no acknowledgment', () => {
    const { app, stack } = buildStack();
    const role = new iam.Role(stack, 'Probe', {
      assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com'),
    });
    role.addToPolicy(new iam.PolicyStatement({ actions: ['s3:GetObject'], resources: ['*'] }));
    expect(() => withNag(app).synth()).toThrow(/AwsSolutions-IAM5/);
  });
});
