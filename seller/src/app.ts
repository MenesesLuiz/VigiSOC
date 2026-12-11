import type { FacilitatorClient, RouteConfig } from '@x402/core/server';
import { ExactEvmScheme } from '@x402/evm/exact/server';
import { paymentMiddleware, x402ResourceServer } from '@x402/hono';
import { Hono } from 'hono';
import { EXPLORACAO, FEED, VEREDITOS } from './dados.js';

export const NETWORK = 'eip155:84532' as const; // Base Sepolia (CAIP-2)

/** Public catalog: price, coverage, freshness and expected latency of every paid offer. */
export const OFERTAS = [
  {
    rota: 'GET /feed-aberto/reputacao',
    preco: '$0.01',
    informacao: 'Reputação agregada de listas abertas de IPs e domínios',
    cobertura: 'Ampla; não cobre indicadores vistos pela primeira vez hoje',
    atualizacao: 'diária',
    tempoRespostaMs: 200,
  },
  {
    rota: 'POST /threat-intel/veredito',
    preco: '$0.03',
    informacao: 'Veredito ao vivo com confiança, família de malware e primeira vez visto',
    cobertura: 'Qualquer IP ou domínio, inclusive novos',
    atualizacao: 'ao vivo',
    tempoRespostaMs: 1500,
  },
  {
    rota: 'GET /vulnerabilidades/exploracao',
    preco: '$0.02',
    informacao: 'Se a vulnerabilidade citada no alerta está sendo explorada agora',
    cobertura: 'Vulnerabilidades com identificador público',
    atualizacao: 'diária',
    tempoRespostaMs: 400,
  },
] as const;

export interface SellerConfig {
  /** Address that receives the payments. */
  readonly payTo: `0x${string}`;
  readonly facilitator: FacilitatorClient;
  /** Delay each paid answer by the catalog's response time, so the buyer's time cap is real. */
  readonly simularLatencia?: boolean;
}

export function createSellerApp({
  payTo,
  facilitator,
  simularLatencia = false,
}: SellerConfig): Hono {
  const server = new x402ResourceServer(facilitator).register(NETWORK, new ExactEvmScheme());
  const routes: Record<string, RouteConfig> = Object.fromEntries(
    OFERTAS.map((o): [string, RouteConfig] => [
      o.rota,
      {
        accepts: { scheme: 'exact', price: o.preco, network: NETWORK, payTo },
        description: o.informacao,
        mimeType: 'application/json',
      },
    ]),
  );

  const app = new Hono();
  // Free: anyone (agent or person) can compare offers before paying.
  app.get('/ofertas', (c) => c.json({ rede: NETWORK, ofertas: OFERTAS }));
  app.use(paymentMiddleware(routes, server));

  return registrarDados(app, { simularLatencia });
}

/** The paid data handlers (behind the payment middleware in `createSellerApp`). */
export function registrarDados(app: Hono, { simularLatencia = false } = {}): Hono {
  if (simularLatencia) {
    app.use(async (c, next) => {
      const oferta = OFERTAS.find((o) => o.rota === `${c.req.method} ${c.req.path}`);
      if (oferta) await new Promise((r) => setTimeout(r, oferta.tempoRespostaMs));
      await next();
    });
  }
  // Unknown keys still cost the price: the free catalog states each offer's coverage.
  app.get('/feed-aberto/reputacao', (c) => {
    const indicador = c.req.query('indicador') ?? '';
    return c.json({
      indicador,
      ...(FEED[indicador] ?? { reputacao: 'nao_encontrado' }),
      ficticio: true,
    });
  });
  app.post('/threat-intel/veredito', async (c) => {
    const body = await c.req.json<{ indicador?: string }>().catch(() => null);
    const indicador = body?.indicador ?? '';
    return c.json({
      indicador,
      ...(VEREDITOS[indicador] ?? { veredito: 'sem_dados' }),
      ficticio: true,
    });
  });
  app.get('/vulnerabilidades/exploracao', (c) => {
    const id = c.req.query('id') ?? '';
    return c.json({ id, ...(EXPLORACAO[id] ?? { exploracaoAtiva: null }), ficticio: true });
  });
  return app;
}
