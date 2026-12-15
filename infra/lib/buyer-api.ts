import { CfnOutput, Duration, RemovalPolicy, Stack } from 'aws-cdk-lib';
import {
  CorsHttpMethod,
  HttpApi,
  HttpMethod,
  LogGroupLogDestination,
} from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpJwtAuthorizer } from 'aws-cdk-lib/aws-apigatewayv2-authorizers';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import type * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction } from 'aws-cdk-lib/aws-lambda-nodejs';
import * as logs from 'aws-cdk-lib/aws-logs';
import { Construct } from 'constructs';
import { fileURLToPath } from 'node:url';
import type { Acesso } from './acesso.js';
import type { BuyerWallet } from './buyer-wallet.js';

/** Regions the `us.` inference profile may route a call to. */
const REGIOES_DO_MODELO = ['us-east-1', 'us-east-2', 'us-west-2'];

export interface BuyerApiProps {
  readonly acesso: Acesso;
  readonly wallet: BuyerWallet;
  readonly extrato: dynamodb.Table;
  readonly modelId: string;
  readonly sellerUrl: string;
  readonly sellerPayTo: string;
  /** The hosted page, the only origin besides the local front that may call the API. */
  readonly siteUrl: string;
}

/**
 * Buyer API: every route needs an access token of an invited user, checked by API Gateway before
 * any Lambda runs. Spending and setting the caps are two Lambdas with two roles, so the code that
 * talks to the model can never change the caps.
 */
export class BuyerApi extends Construct {
  readonly api: HttpApi;

  constructor(scope: Construct, id: string, props: BuyerApiProps) {
    super(scope, id);
    const { acesso, wallet, extrato, modelId } = props;

    const tarefas = this.funcao('Tarefas', 'lambda-tarefas.ts', wallet.paymentRole, {
      memorySize: 1024,
      environment: {
        EXTRATO_TABLE: extrato.tableName,
        BUYER_KMS_KEY_ID: wallet.key.keyArn,
        BEDROCK_MODEL_ID: modelId,
        SELLER_API_URL: props.sellerUrl,
        SELLER_PAY_TO: props.sellerPayTo,
      },
    });
    extrato.grant(wallet.paymentRole, 'dynamodb:Query');
    const { partition, region, account } = Stack.of(this);
    const modeloBase = modelId.replace(/^us\./, '');
    wallet.paymentRole.addToPrincipalPolicy(
      new iam.PolicyStatement({
        actions: ['bedrock:InvokeModel'],
        resources: [
          `arn:${partition}:bedrock:${region}:${account}:inference-profile/${modelId}`,
          ...REGIOES_DO_MODELO.map(
            (r) => `arn:${partition}:bedrock:${r}::foundation-model/${modeloBase}`,
          ),
        ],
      }),
    );

    const configRole = new iam.Role(this, 'ConfigRole', {
      assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com'),
      description: 'VigiSOC caps: writes the CONFIG items only, no wallet and no model access',
    });
    configRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ['dynamodb:GetItem', 'dynamodb:PutItem'],
        resources: [extrato.tableArn],
        conditions: { 'ForAllValues:StringEquals': { 'dynamodb:LeadingKeys': ['CONFIG'] } },
      }),
    );
    const config = this.funcao('Config', 'lambda-config.ts', configRole, {
      memorySize: 256,
      environment: { EXTRATO_TABLE: extrato.tableName },
    });

    this.api = new HttpApi(this, 'Api', {
      description: 'VigiSOC buyer (invited users only)',
      createDefaultStage: false,
      corsPreflight: {
        allowOrigins: ['http://localhost:5173', props.siteUrl],
        allowMethods: [CorsHttpMethod.GET, CorsHttpMethod.POST, CorsHttpMethod.PUT],
        allowHeaders: ['authorization', 'content-type'],
      },
      defaultAuthorizer: new HttpJwtAuthorizer('Jwt', acesso.pool.userPoolProviderUrl, {
        jwtAudience: [acesso.client.userPoolClientId],
      }),
      defaultAuthorizationScopes: [acesso.scope],
    });
    const rota = (path: string, methods: HttpMethod[], fn: lambda.IFunction, nome: string) =>
      this.api.addRoutes({ path, methods, integration: new HttpLambdaIntegration(nome, fn) });
    rota('/tarefas', [HttpMethod.POST], tarefas, 'CriarTarefa');
    rota('/tarefas/{id}', [HttpMethod.GET], tarefas, 'LerTarefa');
    rota('/config', [HttpMethod.GET, HttpMethod.PUT], config, 'Tetos');

    this.api.addStage('Stage', {
      stageName: '$default',
      autoDeploy: true,
      accessLogSettings: { destination: new LogGroupLogDestination(this.logs('AccessLogs')) },
      throttle: { rateLimit: 5, burstLimit: 10 },
    });
    new CfnOutput(this, 'Url', { value: this.api.apiEndpoint });
  }

  private funcao(
    nome: string,
    arquivo: string,
    role: iam.Role,
    props: { memorySize: number; environment: Record<string, string> },
  ): NodejsFunction {
    const logGroup = this.logs(`${nome}Logs`);
    logGroup.grantWrite(role);
    return new NodejsFunction(this, nome, {
      ...props,
      entry: fileURLToPath(new URL(`../../buyer/src/${arquivo}`, import.meta.url)),
      runtime: lambda.Runtime.NODEJS_26_X,
      architecture: lambda.Architecture.ARM_64,
      role,
      timeout: Duration.seconds(29),
      logGroup,
      bundling: { minify: true, sourceMap: true },
    });
  }

  private logs(nome: string): logs.LogGroup {
    return new logs.LogGroup(this, nome, {
      retention: logs.RetentionDays.ONE_WEEK,
      removalPolicy: RemovalPolicy.DESTROY,
    });
  }
}
