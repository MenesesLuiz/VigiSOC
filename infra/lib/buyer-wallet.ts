import { Duration, RemovalPolicy } from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as kms from 'aws-cdk-lib/aws-kms';
import { Construct } from 'constructs';

export interface BuyerWalletProps {
  /**
   * IAM role that may assume the payment role from a terminal (the operator's SSO role), so the
   * CLI can sign. Every AssumeRole and every kms:Sign lands in CloudTrail.
   */
  readonly operatorRoleArn?: string;
}

/**
 * Buyer wallet: a secp256k1 key in KMS. The private key never leaves KMS, and only the payment
 * role can sign with it (explicit deny for every other principal, admins included).
 */
export class BuyerWallet extends Construct {
  readonly key: kms.Key;
  readonly paymentRole: iam.Role;

  constructor(scope: Construct, id: string, props: BuyerWalletProps = {}) {
    super(scope, id);

    const principals: iam.IPrincipal[] = [new iam.ServicePrincipal('lambda.amazonaws.com')];
    if (props.operatorRoleArn) principals.push(new iam.ArnPrincipal(props.operatorRoleArn));

    this.paymentRole = new iam.Role(this, 'PaymentRole', {
      assumedBy: new iam.CompositePrincipal(...principals),
      description: 'VigiSOC buyer: the only principal allowed to sign payments with the wallet key',
      maxSessionDuration: Duration.hours(1),
    });

    this.key = new kms.Key(this, 'Key', {
      alias: 'alias/vigisoc-buyer',
      description: 'VigiSOC buyer wallet (Base Sepolia, test USDC only)',
      keySpec: kms.KeySpec.ECC_SECG_P256K1,
      keyUsage: kms.KeyUsage.SIGN_VERIFY,
      pendingWindow: Duration.days(7),
      removalPolicy: RemovalPolicy.DESTROY,
    });

    this.key.grant(this.paymentRole, 'kms:Sign', 'kms:GetPublicKey');
    this.key.addToResourcePolicy(
      new iam.PolicyStatement({
        sid: 'OnlyPaymentRoleSigns',
        effect: iam.Effect.DENY,
        principals: [new iam.AnyPrincipal()],
        actions: ['kms:Sign'],
        resources: ['*'], // in a key policy, "*" means this key
        conditions: { ArnNotEquals: { 'aws:PrincipalArn': this.paymentRole.roleArn } },
      }),
    );
  }
}
