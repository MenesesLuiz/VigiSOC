import { CfnOutput, RemovalPolicy, Stack, type StackProps } from 'aws-cdk-lib';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as iam from 'aws-cdk-lib/aws-iam';
import type { Construct } from 'constructs';
import { Acesso } from './acesso.js';
import { BuyerApi } from './buyer-api.js';
import { BuyerWallet, type Operator } from './buyer-wallet.js';
import { SellerApi } from './seller-api.js';
import { Site } from './site.js';

export interface VigiSocStackProps extends StackProps {
  /** Bedrock model the triage agent calls (inference profile id). */
  readonly modelId: string;
  /** Person allowed to assume the payment role for CLI runs (passed at deploy, never committed). */
  readonly operator?: Operator;
  /** Public address that receives the seller's x402 payments. */
  readonly sellerPayTo: string;
  readonly facilitatorUrl: string;
  /** Prefix of the Cognito login domain. */
  readonly loginDomainPrefix: string;
}

/** VigiSOC on AWS. Resources arrive one step at a time (see README). */
export class VigiSocStack extends Stack {
  readonly modelId: string;
  readonly wallet: BuyerWallet;
  readonly seller: SellerApi;
  readonly extrato: dynamodb.Table;
  readonly acesso: Acesso;
  readonly buyer: BuyerApi;
  readonly site: Site;

  constructor(scope: Construct, id: string, props: VigiSocStackProps) {
    super(scope, id, props);
    this.modelId = props.modelId;

    this.wallet = new BuyerWallet(this, 'BuyerWallet', {
      ...(props.operator && { operator: props.operator }),
    });

    this.seller = new SellerApi(this, 'Seller', {
      payTo: props.sellerPayTo,
      facilitatorUrl: props.facilitatorUrl,
    });

    // Spend ledger: per-task budgets, events and receipts (TAREFA#<id>), cached verdicts (CACHE#) and the caps (CONFIG).
    this.extrato = new dynamodb.Table(this, 'Extrato', {
      partitionKey: { name: 'pk', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'sk', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true },
      // Cached verdicts (CACHE#<indicator>) expire on their own.
      timeToLiveAttribute: 'expiraEm',
      removalPolicy: RemovalPolicy.DESTROY,
    });
    // The payer reads the cap but only writes task items and cached verdicts: it can never raise its own cap.
    const pagador = this.wallet.paymentRole;
    this.extrato.grant(pagador, 'dynamodb:GetItem');
    pagador.addToPrincipalPolicy(
      new iam.PolicyStatement({
        actions: ['dynamodb:PutItem', 'dynamodb:UpdateItem'],
        resources: [this.extrato.tableArn],
        conditions: {
          'ForAllValues:StringLike': { 'dynamodb:LeadingKeys': ['TAREFA#*', 'CACHE#*'] },
        },
      }),
    );

    this.site = new Site(this, 'Site');
    this.acesso = new Acesso(this, 'Acesso', {
      domainPrefix: props.loginDomainPrefix,
      siteUrl: this.site.url,
    });
    this.buyer = new BuyerApi(this, 'Buyer', {
      acesso: this.acesso,
      wallet: this.wallet,
      extrato: this.extrato,
      modelId: props.modelId,
      sellerUrl: this.seller.api.apiEndpoint,
      sellerPayTo: props.sellerPayTo,
      siteUrl: this.site.url,
    });

    new CfnOutput(this, 'ExtratoTable', { value: this.extrato.tableName });
    new CfnOutput(this, 'BuyerKeyArn', { value: this.wallet.key.keyArn });
    new CfnOutput(this, 'PaymentRoleArn', { value: this.wallet.paymentRole.roleArn });
  }
}
