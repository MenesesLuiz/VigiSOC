import { App, Validations } from 'aws-cdk-lib';
import { AwsSolutionsChecks } from 'cdk-nag';
import type { Operator } from '../lib/buyer-wallet.js';
import { VigiSocStack } from '../lib/vigisoc-stack.js';

export const MODEL_ID = 'us.anthropic.claude-haiku-4-5-20251001-v1:0';

/** @param envAgnostic synthesize without account/region, as `cdk synth` does in CI. */
export function buildStack({
  envAgnostic = false,
  operator,
}: { envAgnostic?: boolean; operator?: Operator } = {}): { app: App; stack: VigiSocStack } {
  const app = new App();
  const stack = new VigiSocStack(app, 'TestStack', {
    modelId: MODEL_ID,
    sellerPayTo: '0x0000000000000000000000000000000000000001',
    facilitatorUrl: 'https://x402.org/facilitator',
    loginDomainPrefix: 'vigisoc-teste',
    ...(operator && { operator }),
    ...(!envAgnostic && { env: { account: '123456789012', region: 'us-east-1' } }),
  });
  return { app, stack };
}

/** Same rule pack `infra/bin/app.ts` registers, so tests fail exactly when `cdk synth` would. */
export function withNag(app: App): App {
  Validations.of(app).addPlugins(new AwsSolutionsChecks(app));
  return app;
}
