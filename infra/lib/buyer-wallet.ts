import { Duration, RemovalPolicy } from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as kms from 'aws-cdk-lib/aws-kms';
import { Construct } from 'constructs';

/**
 * The one person allowed to assume the payment role from a terminal, so the CLI can sign.
 * The SSO role is shared by the whole class, so the trust is pinned to one session (`aws:userid`).
 * Every AssumeRole and every kms:Sign lands in CloudTrail.
 */
export interface Operator {
  readonly roleArn: string;
  /** `aws:userid` of the operator's SSO session: `<role id>:<session name>`. */
  readonly userId: string;
}

export interface BuyerWalletProps {
  readonly operator?: Operator;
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

    this.paymentRole = new iam.Role(this, 'PaymentRole', {
      assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com'),
      description: 'VigiSOC buyer: the only principal allowed to sign payments with the wallet key',
      maxSessionDuration: Duration.hours(1),
    });
    if (props.operator) {
      this.paymentRole.assumeRolePolicy?.addStatements(
        new iam.PolicyStatement({
          actions: ['sts:AssumeRole'],
          principals: [new iam.ArnPrincipal(props.operator.roleArn)],
          conditions: { StringEquals: { 'aws:userid': props.operator.userId } },
        }),
      );
    }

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
      // In a key policy the resource "*" is this key itself, not every resource in the account.
      // nosemgrep: cdk-iam-wildcard-resource
      new iam.PolicyStatement({
        sid: 'OnlyPaymentRoleSigns',
        effect: iam.Effect.DENY,
        principals: [new iam.AnyPrincipal()],
        actions: ['kms:Sign'],
        resources: ['*'],
        conditions: { ArnNotEquals: { 'aws:PrincipalArn': this.paymentRole.roleArn } },
      }),
    );
  }
}
