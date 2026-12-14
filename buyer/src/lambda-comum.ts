import type { LambdaEvent } from '@hono/aws-lambda';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import type { LerClaims } from './api.js';
import { Extrato } from './extrato.js';

export function env(nome: string): string {
  const valor = process.env[nome];
  if (!valor) throw new Error(`variável ${nome} ausente`);
  return valor;
}

export const extrato = () =>
  new Extrato(DynamoDBDocumentClient.from(new DynamoDBClient()), env('EXTRATO_TABLE'));

/** Claims the JWT authorizer verified. They come from API Gateway, never from a request header. */
export const claimsDoAutorizador: LerClaims = (c) => {
  const { event } = c.env as { event: LambdaEvent };
  const contexto = event.requestContext as
    { authorizer?: { jwt?: { claims?: Record<string, unknown> } } } | undefined;
  return contexto?.authorizer?.jwt?.claims;
};
