import { handle } from '@hono/aws-lambda';
import { apiConfig } from './api.js';
import { claimsDoAutorizador, extrato } from './lambda-comum.js';

export const handler = handle(apiConfig({ extrato: extrato(), claims: claimsDoAutorizador }));
