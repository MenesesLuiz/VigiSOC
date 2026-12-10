import { Stack, type StackProps } from 'aws-cdk-lib';
import type { Construct } from 'constructs';

export interface VigiSocStackProps extends StackProps {
  /** Bedrock model the triage agent calls (inference profile id). */
  readonly modelId: string;
}

/**
 * VigiSOC on AWS. Resources arrive one step at a time (see README, "Plano de construção"):
 * buyer wallet (KMS), seller API (x402), buyer API (Cognito), data (DynamoDB).
 */
export class VigiSocStack extends Stack {
  readonly modelId: string;

  constructor(scope: Construct, id: string, props: VigiSocStackProps) {
    super(scope, id, props);
    this.modelId = props.modelId;
  }
}
