import { CfnOutput, Duration, RemovalPolicy, Validations } from 'aws-cdk-lib';
import { CorsHttpMethod, HttpApi, LogGroupLogDestination } from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction } from 'aws-cdk-lib/aws-lambda-nodejs';
import * as logs from 'aws-cdk-lib/aws-logs';
import { Construct } from 'constructs';
import { fileURLToPath } from 'node:url';

export interface SellerApiProps {
  /** Address that receives the x402 payments. */
  readonly payTo: string;
  readonly facilitatorUrl: string;
}

/** Public x402 seller: no login, the payment is the access control. */
export class SellerApi extends Construct {
  readonly api: HttpApi;
  readonly fn: NodejsFunction;

  constructor(scope: Construct, id: string, props: SellerApiProps) {
    super(scope, id);

    const logGroup = new logs.LogGroup(this, 'Logs', {
      retention: logs.RetentionDays.ONE_WEEK,
      removalPolicy: RemovalPolicy.DESTROY,
    });
    // Own role with write access to its log group only, instead of the managed basic-execution policy.
    const role = new iam.Role(this, 'Role', {
      assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com'),
    });
    logGroup.grantWrite(role);

    this.fn = new NodejsFunction(this, 'Fn', {
      entry: fileURLToPath(new URL('../../seller/src/lambda.ts', import.meta.url)),
      runtime: lambda.Runtime.NODEJS_26_X,
      role,
      architecture: lambda.Architecture.ARM_64,
      memorySize: 256,
      timeout: Duration.seconds(15),
      environment: { SELLER_PAY_TO: props.payTo, X402_FACILITATOR_URL: props.facilitatorUrl },
      logGroup,
      bundling: { minify: true, sourceMap: true },
    });

    this.api = new HttpApi(this, 'Api', {
      description: 'VigiSOC seller (x402, Base Sepolia)',
      defaultIntegration: new HttpLambdaIntegration('Seller', this.fn),
      createDefaultStage: false,
      // Public catalog, no cookies: any page may read it.
      corsPreflight: { allowOrigins: ['*'], allowMethods: [CorsHttpMethod.GET] },
    });
    const accessLogs = new logs.LogGroup(this, 'AccessLogs', {
      retention: logs.RetentionDays.ONE_WEEK,
      removalPolicy: RemovalPolicy.DESTROY,
    });
    this.api.addStage('Stage', {
      stageName: '$default',
      autoDeploy: true,
      accessLogSettings: { destination: new LogGroupLogDestination(accessLogs) },
      throttle: { rateLimit: 20, burstLimit: 40 },
    });
    Validations.of(this.api).acknowledge({
      id: 'AwsSolutions-APIG4',
      reason:
        'Public x402 seller: the HTTP 402 payment is the access control, any buyer may call it.',
    });

    new CfnOutput(this, 'Url', { value: this.api.apiEndpoint });
  }
}
