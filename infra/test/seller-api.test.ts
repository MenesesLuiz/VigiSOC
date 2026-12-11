import { Template } from 'aws-cdk-lib/assertions';
import { describe, expect, it } from 'vitest';
import { buildStack } from './helpers.js';

describe('SellerApi', () => {
  const template = Template.fromStack(buildStack().stack);

  it('passes the payout address and facilitator to the Lambda', () => {
    template.hasResourceProperties('AWS::Lambda::Function', {
      Environment: {
        Variables: {
          SELLER_PAY_TO: '0x0000000000000000000000000000000000000001',
          X402_FACILITATOR_URL: 'https://x402.org/facilitator',
        },
      },
    });
  });

  it('logs access and throttles the public stage', () => {
    template.hasResourceProperties('AWS::ApiGatewayV2::Stage', {
      StageName: '$default',
      AccessLogSettings: {},
      DefaultRouteSettings: { ThrottlingRateLimit: 20, ThrottlingBurstLimit: 40 },
    });
  });

  it('uses no AWS managed policy', () => {
    for (const role of Object.values(template.findResources('AWS::IAM::Role'))) {
      expect((role as { Properties: object }).Properties).not.toHaveProperty('ManagedPolicyArns');
    }
  });
});
