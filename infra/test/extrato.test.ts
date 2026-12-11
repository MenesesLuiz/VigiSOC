import { Match, Template } from 'aws-cdk-lib/assertions';
import { describe, it } from 'vitest';
import { buildStack } from './helpers.js';

describe('Extrato table', () => {
  const template = Template.fromStack(buildStack().stack);

  it('keeps point-in-time recovery on and expires cached verdicts', () => {
    template.hasResourceProperties('AWS::DynamoDB::Table', {
      PointInTimeRecoverySpecification: { PointInTimeRecoveryEnabled: true },
      TimeToLiveSpecification: { AttributeName: 'expiraEm', Enabled: true },
    });
  });

  it('lets the payer write task items and cached verdicts, never the cap config', () => {
    template.hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Action: ['dynamodb:PutItem', 'dynamodb:UpdateItem'],
            Condition: {
              'ForAllValues:StringLike': { 'dynamodb:LeadingKeys': ['TAREFA#*', 'CACHE#*'] },
            },
          }),
        ]),
      },
    });
  });
});
