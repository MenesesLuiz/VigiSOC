import { CfnOutput, Duration, RemovalPolicy, Validations } from 'aws-cdk-lib';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import { Construct } from 'constructs';

/** Where the login page may send the user back, besides the hosted page: the local front and the CLI. */
export const CALLBACKS = ['http://localhost:5173/', 'http://localhost:8976/'];

export interface AcessoProps {
  /** Prefix of the Cognito login domain (unique per region). */
  readonly domainPrefix: string;
  /** The hosted page (`https://...`, no trailing slash). */
  readonly siteUrl: string;
}

/** Invite-only sign-in. The access token carries the scope every buyer route asks for. */
export class Acesso extends Construct {
  readonly pool: cognito.UserPool;
  readonly client: cognito.UserPoolClient;
  /** `vigisoc/triagem`: only access tokens carry scopes, so an ID token cannot call the API. */
  readonly scope: string;

  constructor(scope: Construct, id: string, props: AcessoProps) {
    super(scope, id);

    this.pool = new cognito.UserPool(this, 'Pool', {
      selfSignUpEnabled: false,
      signInAliases: { email: true },
      passwordPolicy: {
        minLength: 12,
        requireLowercase: true,
        requireUppercase: true,
        requireDigits: true,
        requireSymbols: true,
        tempPasswordValidity: Duration.days(3),
      },
      accountRecovery: cognito.AccountRecovery.EMAIL_ONLY,
      userInvitation: {
        emailSubject: 'Convite para o VigiSOC',
        emailBody:
          'Você foi convidado para o VigiSOC. Usuário: {username}. Senha provisória: {####} (vale por 3 dias; o primeiro acesso pede uma nova).',
      },
      removalPolicy: RemovalPolicy.DESTROY,
    });
    Validations.of(this.pool).acknowledge(
      {
        id: 'AwsSolutions-COG2',
        reason: 'Invite-only demo on a test network with test USDC; MFA is a step before real use.',
      },
      {
        id: 'AwsSolutions-COG8',
        reason: 'The Plus plan (threat protection) is paid; not needed for an invite-only demo.',
      },
    );

    const triagem = new cognito.ResourceServerScope({
      scopeName: 'triagem',
      scopeDescription: 'Iniciar tarefas e configurar os tetos',
    });
    const server = this.pool.addResourceServer('Api', { identifier: 'vigisoc', scopes: [triagem] });
    this.scope = 'vigisoc/triagem';

    // Public client (browser and CLI): no secret, authorization code with PKCE only.
    this.client = this.pool.addClient('Cliente', {
      generateSecret: false,
      oAuth: {
        flows: { authorizationCodeGrant: true },
        scopes: [
          cognito.OAuthScope.OPENID,
          cognito.OAuthScope.EMAIL,
          cognito.OAuthScope.resourceServer(server, triagem),
        ],
        callbackUrls: [...CALLBACKS, `${props.siteUrl}/`],
        logoutUrls: [...CALLBACKS, `${props.siteUrl}/`],
      },
      supportedIdentityProviders: [cognito.UserPoolClientIdentityProvider.COGNITO],
      preventUserExistenceErrors: true,
      enableTokenRevocation: true,
      accessTokenValidity: Duration.hours(1),
      refreshTokenValidity: Duration.days(1),
    });

    // Left out, Cognito turns on SRP and custom sign-in by default: keep only the login page.
    (this.client.node.defaultChild as cognito.CfnUserPoolClient).explicitAuthFlows = [
      'ALLOW_REFRESH_TOKEN_AUTH',
    ];

    const domain = this.pool.addDomain('Login', {
      cognitoDomain: { domainPrefix: props.domainPrefix },
      managedLoginVersion: cognito.ManagedLoginVersion.NEWER_MANAGED_LOGIN,
    });
    new cognito.CfnManagedLoginBranding(this, 'Aparencia', {
      userPoolId: this.pool.userPoolId,
      clientId: this.client.userPoolClientId,
      useCognitoProvidedValues: true,
    });

    new CfnOutput(this, 'UserPoolId', { value: this.pool.userPoolId });
    new CfnOutput(this, 'ClientId', { value: this.client.userPoolClientId });
    new CfnOutput(this, 'LoginUrl', { value: domain.baseUrl() });
  }
}
