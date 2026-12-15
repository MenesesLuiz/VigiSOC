import { CfnOutput } from 'aws-cdk-lib';
import * as amplify from 'aws-cdk-lib/aws-amplify';
import { Construct } from 'constructs';

const RAMO = 'main';

// HSTS, nosniff and no framing on every file; hashed assets never change under the same name.
const CABECALHOS = `customHeaders:
  - pattern: '**'
    headers:
      - key: Strict-Transport-Security
        value: max-age=31536000; includeSubDomains
      - key: X-Content-Type-Options
        value: nosniff
      - key: X-Frame-Options
        value: DENY
  - pattern: 'assets/**'
    headers:
      - key: Cache-Control
        value: public, max-age=31536000, immutable
`;

/**
 * The web page on Amplify Hosting (not CloudFront: the organization's SCP denies it; see docs/hospedagem.md).
 * `npm run web:publicar` uploads the built page as a zip, so `cdk synth` never needs a built page and no
 * Git repository is connected.
 */
export class Site extends Construct {
  readonly app: amplify.CfnApp;
  /** `https://main.<app id>.amplifyapp.com`, no trailing slash. */
  readonly url: string;

  constructor(scope: Construct, id: string) {
    super(scope, id);

    this.app = new amplify.CfnApp(this, 'App', {
      name: 'vigisoc',
      description: 'VigiSOC web page',
      platform: 'WEB',
      customHeaders: CABECALHOS,
    });
    new amplify.CfnBranch(this, 'Ramo', {
      appId: this.app.attrAppId,
      branchName: RAMO,
      stage: 'PRODUCTION',
    });

    this.url = `https://${RAMO}.${this.app.attrDefaultDomain}`;
    new CfnOutput(this, 'Url', { value: this.url });
    new CfnOutput(this, 'AppId', { value: this.app.attrAppId });
  }
}
