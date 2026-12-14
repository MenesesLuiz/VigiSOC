import { TransactionCanceledException } from '@aws-sdk/client-dynamodb';
import {
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
  type DynamoDBDocumentClient,
} from '@aws-sdk/lib-dynamodb';
import { randomUUID } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';

/** Suggested default from the brief: 0.05 test USDC, in atomic units (6 decimals). */
export const TETO_PADRAO = 50_000n;
export const TETO_TEMPO_PADRAO_MS = 10_000;
const MAX_TENTATIVAS = 6;

export type Reserva = { ok: true; reservaId: string } | { ok: false; motivo: string };

type Doc = Pick<DynamoDBDocumentClient, 'send'>;

/**
 * Spend ledger. Per task it keeps `disponivel = teto - confirmados - reservas`, so the cap check is a
 * single conditional write (`disponivel >= valor`): two parallel purchases can never both pass it.
 */
export class Extrato {
  constructor(
    private readonly doc: Doc,
    private readonly tabela: string,
  ) {}

  /** Cap for new tasks. Only the backend (CLI or the authenticated config route) calls this. */
  async definirTeto(teto: bigint): Promise<void> {
    if (teto < 0n) throw new Error('teto negativo');
    await this.doc.send(
      new PutCommand({ TableName: this.tabela, Item: { pk: 'CONFIG', sk: 'teto', valor: teto } }),
    );
  }

  async lerTeto(): Promise<bigint> {
    const { Item } = await this.doc.send(
      new GetCommand({ TableName: this.tabela, Key: { pk: 'CONFIG', sk: 'teto' } }),
    );
    return Item ? BigInt(Item.valor as number) : TETO_PADRAO;
  }

  /** Time cap per task, in ms. Same owner as the spend cap: the backend, never the model. */
  async definirTetoTempo(ms: number): Promise<void> {
    if (!Number.isInteger(ms) || ms <= 0) throw new Error('teto de tempo deve ser positivo');
    await this.doc.send(
      new PutCommand({ TableName: this.tabela, Item: { pk: 'CONFIG', sk: 'tempo', valor: ms } }),
    );
  }

  async lerTetoTempo(): Promise<number> {
    const { Item } = await this.doc.send(
      new GetCommand({ TableName: this.tabela, Key: { pk: 'CONFIG', sk: 'tempo' } }),
    );
    return Item ? Number(Item.valor) : TETO_TEMPO_PADRAO_MS;
  }

  async disponivel(tarefaId: string): Promise<bigint> {
    const { Item } = await this.doc.send(
      new GetCommand({ TableName: this.tabela, Key: { pk: tarefa(tarefaId), sk: 'ORCAMENTO' } }),
    );
    return Item ? BigInt(Item.disponivel as number) : 0n;
  }

  /** The decision receipt: what was bought, why, how much it cost and how long it took. */
  async salvarRecibo(tarefaId: string, recibo: Record<string, unknown>): Promise<void> {
    await this.doc.send(
      new PutCommand({
        TableName: this.tabela,
        Item: { pk: tarefa(tarefaId), sk: 'RECIBO', ...recibo },
      }),
    );
  }

  /** Receipt and statement of one task, for the API. Null when the task does not exist. */
  async lerTarefa(tarefaId: string): Promise<{ recibo: unknown; extrato: unknown[] } | null> {
    const { Items = [] } = await this.doc.send(
      new QueryCommand({
        TableName: this.tabela,
        KeyConditionExpression: 'pk = :pk',
        ExpressionAttributeValues: { ':pk': tarefa(tarefaId) },
      }),
    );
    if (Items.length === 0) return null;
    const limpo = (item: Record<string, unknown>) =>
      Object.fromEntries(Object.entries(item).filter(([k]) => k !== 'pk' && k !== 'sk'));
    const recibo = Items.find((i) => i.sk === 'RECIBO');
    return {
      recibo: recibo ? limpo(recibo) : null,
      extrato: Items.filter((i) => String(i.sk).startsWith('EVENTO#')).map((i) => ({
        ...limpo(i),
        valor: usdc(BigInt(i.valor as number)),
      })),
    };
  }

  /** Verdicts already paid for, reused for free until they expire (DynamoDB TTL). */
  async lerCache(indicador: string): Promise<Record<string, unknown> | null> {
    const { Item } = await this.doc.send(
      new GetCommand({ TableName: this.tabela, Key: { pk: cache(indicador), sk: 'VEREDITO' } }),
    );
    if (!Item || Number(Item.expiraEm) * 1000 <= Date.now()) return null;
    return Item.dados as Record<string, unknown>;
  }

  async gravarCache(indicador: string, dados: unknown, validadeS = 86_400): Promise<void> {
    await this.doc.send(
      new PutCommand({
        TableName: this.tabela,
        Item: {
          pk: cache(indicador),
          sk: 'VEREDITO',
          dados,
          expiraEm: Math.floor(Date.now() / 1000) + validadeS,
        },
      }),
    );
  }

  /** Opens the task budget with a snapshot of the current cap; later cap changes do not affect it. */
  async abrir(tarefaId: string, teto?: bigint): Promise<bigint> {
    teto ??= await this.lerTeto();
    await this.doc.send(
      new PutCommand({
        TableName: this.tabela,
        Item: {
          pk: tarefa(tarefaId),
          sk: 'ORCAMENTO',
          teto,
          disponivel: teto,
          reservas: 0n,
          confirmados: 0n,
        },
        ConditionExpression: 'attribute_not_exists(pk)',
      }),
    );
    return teto;
  }

  async reservar(tarefaId: string, valor: bigint, rota: string): Promise<Reserva> {
    if (valor <= 0n) throw new Error('valor deve ser positivo');
    const reservaId = randomUUID();
    try {
      await this.transacionar(
        new TransactWriteCommand({
          TransactItems: [
            {
              Update: {
                TableName: this.tabela,
                Key: { pk: tarefa(tarefaId), sk: 'ORCAMENTO' },
                UpdateExpression: 'SET disponivel = disponivel - :v, reservas = reservas + :v',
                ConditionExpression: 'disponivel >= :v',
                ExpressionAttributeValues: { ':v': valor },
              },
            },
            {
              Put: {
                TableName: this.tabela,
                Item: this.evento(tarefaId, 'reservado', { reservaId, valor, rota }),
              },
            },
          ],
        }),
      );
      return { ok: true, reservaId };
    } catch (error) {
      const semSaldo =
        error instanceof TransactionCanceledException &&
        error.CancellationReasons?.some((r) => r.Code === 'ConditionalCheckFailed');
      if (!semSaldo) throw error;
      const motivo = await this.motivoDoBloqueio(tarefaId, valor);
      await this.registrar(tarefaId, 'bloqueado', { valor, rota, motivo });
      return { ok: false, motivo };
    }
  }

  async confirmar(
    tarefaId: string,
    reservaId: string,
    valor: bigint,
    transacao: string,
  ): Promise<void> {
    await this.mover(
      tarefaId,
      'SET reservas = reservas - :v, confirmados = confirmados + :v',
      valor,
      {
        tipo: 'confirmado',
        dados: { reservaId, valor, transacao },
      },
    );
  }

  async liberar(tarefaId: string, reservaId: string, valor: bigint, motivo: string): Promise<void> {
    await this.mover(
      tarefaId,
      'SET reservas = reservas - :v, disponivel = disponivel + :v',
      valor,
      {
        tipo: 'liberado',
        dados: { reservaId, valor, motivo },
      },
    );
  }

  /** Signed but with no proof of the outcome: the reservation stays held, so the cap still counts it. */
  async marcarPendente(
    tarefaId: string,
    reservaId: string,
    valor: bigint,
    motivo: string,
  ): Promise<void> {
    await this.registrar(tarefaId, 'pendente', { reservaId, valor, motivo });
  }

  private async mover(
    tarefaId: string,
    update: string,
    valor: bigint,
    evento: { tipo: string; dados: Record<string, unknown> },
  ): Promise<void> {
    await this.transacionar(
      new TransactWriteCommand({
        TransactItems: [
          {
            Update: {
              TableName: this.tabela,
              Key: { pk: tarefa(tarefaId), sk: 'ORCAMENTO' },
              UpdateExpression: update,
              ConditionExpression: 'reservas >= :v',
              ExpressionAttributeValues: { ':v': valor },
            },
          },
          {
            Put: { TableName: this.tabela, Item: this.evento(tarefaId, evento.tipo, evento.dados) },
          },
        ],
      }),
    );
  }

  /**
   * Parallel purchases of a task touch the same budget item, and DynamoDB cancels the loser with
   * TransactionConflict. Nothing was written, so it is safe to try again; a failed condition is final.
   */
  private async transacionar(comando: TransactWriteCommand): Promise<void> {
    for (let tentativa = 1; ; tentativa++) {
      try {
        await this.doc.send(comando);
        return;
      } catch (error) {
        const conflito =
          error instanceof TransactionCanceledException &&
          error.CancellationReasons?.some((r) => r.Code === 'TransactionConflict') &&
          !error.CancellationReasons.some((r) => r.Code === 'ConditionalCheckFailed');
        if (!conflito || tentativa === MAX_TENTATIVAS) throw error;
        await setTimeout(Math.random() * 50 * 2 ** tentativa);
      }
    }
  }

  private async motivoDoBloqueio(tarefaId: string, valor: bigint): Promise<string> {
    const { Item } = await this.doc.send(
      new GetCommand({ TableName: this.tabela, Key: { pk: tarefa(tarefaId), sk: 'ORCAMENTO' } }),
    );
    if (!Item) return 'tarefa sem orçamento aberto';
    if (BigInt(Item.teto as number) === 0n) return 'teto zero: compras desativadas';
    return `teto insuficiente: disponível ${usdc(BigInt(Item.disponivel as number))}, compra de ${usdc(valor)}`;
  }

  private async registrar(
    tarefaId: string,
    tipo: string,
    dados: Record<string, unknown>,
  ): Promise<void> {
    await this.doc.send(
      new PutCommand({ TableName: this.tabela, Item: this.evento(tarefaId, tipo, dados) }),
    );
  }

  private evento(tarefaId: string, tipo: string, dados: Record<string, unknown>) {
    const em = new Date().toISOString();
    return { pk: tarefa(tarefaId), sk: `EVENTO#${em}#${randomUUID()}`, tipo, em, ...dados };
  }
}

const tarefa = (id: string) => `TAREFA#${id}`;
const cache = (indicador: string) => `CACHE#${indicador.toLowerCase()}`;

/** Atomic units to a readable USDC amount, e.g. 20000n → "0,02 USDC". */
export function usdc(valor: bigint): string {
  const inteiro = valor / 1_000_000n;
  const frac = (valor % 1_000_000n).toString().padStart(6, '0').replace(/0+$/, '').padEnd(2, '0');
  return `${inteiro.toString()},${frac} USDC`;
}
