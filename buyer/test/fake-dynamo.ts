import { TransactionCanceledException } from '@aws-sdk/client-dynamodb';
import { GetCommand, PutCommand, QueryCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb';

type Item = Record<string, unknown>;
interface Update {
  Key: Item;
  UpdateExpression: string;
  ConditionExpression?: string;
  ExpressionAttributeValues: Record<string, bigint>;
}

/**
 * In-memory stand-in for the few DynamoDB writes the ledger uses: `SET a = a ± :v, ...`,
 * conditions `a >= :v` and `attribute_not_exists(pk)`, and all-or-nothing transactions.
 * Real atomicity under concurrency is shown against DynamoDB itself (docs/evidencias).
 */
export class FakeDynamo {
  readonly items = new Map<string, Item>();
  /** Number of upcoming transactions to cancel as if another write had touched the same item. */
  conflitos = 0;

  send = (command: unknown): Promise<unknown> => Promise.resolve(this.run(command));

  private run(command: unknown): unknown {
    if (command instanceof GetCommand)
      return { Item: this.items.get(key(command.input.Key as Item)) };
    if (command instanceof QueryCommand) {
      const pk = command.input.ExpressionAttributeValues?.[':pk'] as string;
      const Items = [...this.items.values()].filter((i) => i.pk === pk);
      return { Items: Items.sort((a, b) => String(a.sk).localeCompare(String(b.sk))) };
    }
    if (command instanceof PutCommand) {
      const item = command.input.Item as Item;
      if (
        command.input.ConditionExpression === 'attribute_not_exists(pk)' &&
        this.items.has(key(item))
      ) {
        throw new Error('ConditionalCheckFailedException');
      }
      this.items.set(key(item), { ...item });
      return {};
    }
    if (command instanceof TransactWriteCommand) {
      if (this.conflitos > 0) {
        this.conflitos--;
        throw canceled('TransactionConflict');
      }
      const staged = new Map(this.items);
      for (const op of command.input.TransactItems ?? []) {
        if (op.Put) staged.set(key(op.Put.Item as Item), { ...(op.Put.Item as Item) });
        if (op.Update) {
          const next = apply(staged.get(key(op.Update.Key as Item)), op.Update as Update);
          if (!next) throw canceled('ConditionalCheckFailed');
          staged.set(key(op.Update.Key as Item), next);
        }
      }
      this.items.clear();
      for (const [k, v] of staged) this.items.set(k, v);
      return {};
    }
    throw new Error('unsupported command');
  }
}

const canceled = (Code: string) =>
  new TransactionCanceledException({
    message: 'canceled',
    $metadata: {},
    CancellationReasons: [{ Code }, { Code: 'None' }],
  });

function apply(item: Item | undefined, u: Update): Item | undefined {
  if (!item) return undefined;
  const num = (name: string) => item[name] as bigint;
  const val = (ref: string): bigint => u.ExpressionAttributeValues[ref] ?? 0n;
  const cond = /^(\w+) >= (:\w+)$/.exec(u.ConditionExpression ?? '');
  if (cond && num(String(cond[1])) < val(String(cond[2]))) return undefined;
  const next = { ...item };
  for (const part of u.UpdateExpression.replace(/^SET /, '').split(', ')) {
    const [, target = '', source = '', op, ref = ''] =
      /^(\w+) = (\w+) ([+-]) (:\w+)$/.exec(part) ?? [];
    next[target] = op === '+' ? num(source) + val(ref) : num(source) - val(ref);
  }
  return next;
}

const key = (item: Item) => `${String(item.pk)}|${String(item.sk)}`;
