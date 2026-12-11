import { CfnOutput, Stack, type StackProps } from 'aws-cdk-lib';
import type { Construct } from 'constructs';
import { BuyerWallet } from './buyer-wallet.js';

export interface VigiSocStackProps extends StackProps {
  /** Bedrock model the triage agent calls (inference profile id). */
  readonly modelId: string;
  /** Operator SSO role allowed to assume the payment role for CLI runs. */
  readonly operatorRoleArn?: string;
}

/** VigiSOC on AWS. Resources arrive one step at a time (see README). */
export class VigiSocStack extends Stack {
  readonly modelId: string;
  readonly wallet: BuyerWallet;

  constructor(scope: Construct, id: string, props: VigiSocStackProps) {
    super(scope, id, props);
    this.modelId = props.modelId;

    this.wallet = new BuyerWallet(this, 'BuyerWallet', {
      ...(props.operatorRoleArn && { operatorRoleArn: props.operatorRoleArn }),
    });

    new CfnOutput(this, 'BuyerKeyArn', { value: this.wallet.key.keyArn });
    new CfnOutput(this, 'PaymentRoleArn', { value: this.wallet.paymentRole.roleArn });
  }
}
