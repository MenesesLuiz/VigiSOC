import { CfnOutput, Stack, type StackProps } from 'aws-cdk-lib';
import type { Construct } from 'constructs';
import { BuyerWallet, type Operator } from './buyer-wallet.js';

export interface VigiSocStackProps extends StackProps {
  /** Bedrock model the triage agent calls (inference profile id). */
  readonly modelId: string;
  /** Person allowed to assume the payment role for CLI runs (passed at deploy, never committed). */
  readonly operator?: Operator;
}

/** VigiSOC on AWS. Resources arrive one step at a time (see README). */
export class VigiSocStack extends Stack {
  readonly modelId: string;
  readonly wallet: BuyerWallet;

  constructor(scope: Construct, id: string, props: VigiSocStackProps) {
    super(scope, id, props);
    this.modelId = props.modelId;

    this.wallet = new BuyerWallet(this, 'BuyerWallet', {
      ...(props.operator && { operator: props.operator }),
    });

    new CfnOutput(this, 'BuyerKeyArn', { value: this.wallet.key.keyArn });
    new CfnOutput(this, 'PaymentRoleArn', { value: this.wallet.paymentRole.roleArn });
  }
}
