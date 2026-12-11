import { Template } from 'aws-cdk-lib/assertions';
import { describe, expect, it } from 'vitest';
import { buildStack } from './helpers.js';

describe('BuyerWallet', () => {
  const template = Template.fromStack(buildStack().stack);

  it('is a secp256k1 signing key', () => {
    template.hasResourceProperties('AWS::KMS::Key', {
      KeySpec: 'ECC_SECG_P256K1',
      KeyUsage: 'SIGN_VERIFY',
    });
  });

  it('denies kms:Sign to every principal except the payment role', () => {
    const [key] = Object.values(template.findResources('AWS::KMS::Key'));
    const statements = (key?.Properties as { KeyPolicy: { Statement: Record<string, unknown>[] } })
      .KeyPolicy.Statement;
    const deny = statements.find((s) => s.Sid === 'OnlyPaymentRoleSigns');
    expect(deny).toMatchObject({ Effect: 'Deny', Principal: { AWS: '*' }, Action: 'kms:Sign' });
    expect(JSON.stringify(deny)).toContain('PaymentRole');
  });

  it('lets the operator assume the payment role only when configured', () => {
    const trust = (stack: ReturnType<typeof buildStack>['stack']) =>
      JSON.stringify(Template.fromStack(stack).findResources('AWS::IAM::Role'));
    expect(trust(buildStack().stack)).not.toContain('AWSReservedSSO');
    expect(trust(buildStack({ operatorRoleArn: OPERATOR }).stack)).toContain('AWSReservedSSO');
  });
});

const OPERATOR =
  'arn:aws:iam::123456789012:role/aws-reserved/sso.amazonaws.com/AWSReservedSSO_Dev_abc';
