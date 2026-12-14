// Race test against the real ledger: ten simultaneous reservations on one task, no payment made.
// Usage: npm run corrida
import { randomUUID } from 'node:crypto';
import { extrato } from './lib/config.js';

const TETO = 50_000n;
const VALOR = 20_000n;
const ledger = extrato('pagador');

for (let rodada = 1; rodada <= 3; rodada++) {
  const tarefa = `corrida-${randomUUID()}`;
  await ledger.abrir(tarefa, TETO);
  const reservas = await Promise.all(
    Array.from({ length: 10 }, () => ledger.reservar(tarefa, VALOR, 'teste de corrida')),
  );
  const aceitas = reservas.flatMap((r) => (r.ok ? [r.reservaId] : []));
  await Promise.all(
    aceitas.map((id) => ledger.confirmar(tarefa, id, VALOR, 'teste-sem-transacao')),
  );
  const saldo = await ledger.disponivel(tarefa);
  if (BigInt(aceitas.length) * VALOR > TETO || saldo !== TETO - BigInt(aceitas.length) * VALOR) {
    throw new Error(
      `teto furado: ${String(aceitas.length)} reservas aceitas, saldo ${String(saldo)}`,
    );
  }
  console.log(
    `rodada ${String(rodada)}: 10 pedidos de 0,02 com teto 0,05, ${String(aceitas.length)} aceitos, saldo final ${String(Number(saldo) / 1e6)}`,
  );
}
