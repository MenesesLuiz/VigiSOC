import { existsSync } from 'node:fs';
import { KMSClient } from '@aws-sdk/client-kms';
import { fromTemporaryCredentials } from '@aws-sdk/credential-providers';

if (existsSync('.env')) process.loadEnvFile('.env');

export function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name} (see .env.example)`);
  return value;
}

/**
 * KMS client acting as the payment role: the only principal the key lets sign.
 * The operator's own SSO session is denied kms:Sign by the key policy.
 */
export function paymentKms(): KMSClient {
  return new KMSClient({
    region: env('AWS_REGION'),
    credentials: fromTemporaryCredentials({
      params: { RoleArn: env('PAYMENT_ROLE_ARN'), RoleSessionName: 'vigisoc-cli' },
      clientConfig: { region: env('AWS_REGION') },
    }),
  });
}
