// Access test: calls every buyer route without a valid token and checks that nothing was created.
// Usage: npm run sem-token
import { DynamoDBClient, ScanCommand } from '@aws-sdk/client-dynamodb';
import { env, extrato } from './lib/config.js';

const dynamo = new DynamoDBClient({ region: env('AWS_REGION') });
const ledger = extrato('operador');

/** Every item of the ledger (tasks, purchases, caps), plus the cap itself. */
async function estado() {
  let itens = 0;
  let inicio: Record<string, never> | undefined;
  do {
    const pagina = await dynamo.send(
      new ScanCommand({
        TableName: env('EXTRATO_TABLE'),
        Select: 'COUNT',
        ConsistentRead: true,
        ...(inicio && { ExclusiveStartKey: inicio }),
      }),
    );
    itens += pagina.Count ?? 0;
    inicio = pagina.LastEvaluatedKey as Record<string, never> | undefined;
  } while (inicio);
  return `${String(itens)} itens, teto ${String(await ledger.lerTeto())}`;
}

const alerta = { indicador: 'cdn-atualiza.example', descricao: 'teste de acesso sem token' };
const chamadas: [string, string, unknown?][] = [
  ['POST', '/tarefas', alerta],
  ['GET', '/tarefas/qualquer'],
  ['GET', '/config'],
  ['PUT', '/config', { tetoUsdc: 1, tempoS: 25 }],
];

const antes = await estado();
console.log(`extrato antes:  ${antes}`);
let falhas = 0;
for (const [rotulo, token] of [
  ['sem token', undefined],
  ['token inventado', 'Bearer aaa.bbb.ccc'],
] as const) {
  for (const [method, caminho, corpo] of chamadas) {
    const res = await fetch(`${env('BUYER_API_URL')}${caminho}`, {
      method,
      headers: {
        ...(corpo !== undefined && { 'content-type': 'application/json' }),
        ...(token && { authorization: token }),
      },
      ...(corpo !== undefined && { body: JSON.stringify(corpo) }),
    });
    if (res.status !== 401) falhas++;
    console.log(
      `${method} ${caminho} (${rotulo}) → HTTP ${String(res.status)} ${await res.text()}`,
    );
  }
}
const depois = await estado();
console.log(`extrato depois: ${depois}`);
if (falhas > 0 || antes !== depois)
  throw new Error('acesso sem token não foi barrado por completo');
