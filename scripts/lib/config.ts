import { existsSync } from 'node:fs';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { KMSClient } from '@aws-sdk/client-kms';
import { fromTemporaryCredentials } from '@aws-sdk/credential-providers';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { Extrato } from '../../buyer/src/extrato.js';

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
  return new KMSClient({ region: env('AWS_REGION'), credentials: paymentRole() });
}

/** Ledger as the payer (task items only) or as the operator (who also sets the cap). */
export function extrato(como: 'pagador' | 'operador'): Extrato {
  const client = new DynamoDBClient({
    region: env('AWS_REGION'),
    ...(como === 'pagador' && { credentials: paymentRole() }),
  });
  return new Extrato(DynamoDBDocumentClient.from(client), env('EXTRATO_TABLE'));
}

function paymentRole() {
  return fromTemporaryCredentials({
    params: { RoleArn: env('PAYMENT_ROLE_ARN'), RoleSessionName: 'vigisoc-cli' },
    clientConfig: { region: env('AWS_REGION') },
  });
}
