import type { ItemCompra, OfertaDetalhada, Recibo } from '../../buyer/src/agente.js';

export interface EventoDoExtrato {
  tipo: string;
  em: string;
  valor: string;
  reservaId?: string;
  rota?: string;
}

const NOMES: Record<string, { nome: string; rota: string }> = {
  feed: { nome: 'Feed aberto', rota: 'GET /feed-aberto/reputacao' },
  veredito: { nome: 'Veredito ao vivo', rota: 'POST /threat-intel/veredito' },
  exploracao: { nome: 'Exploração em curso', rota: 'GET /vulnerabilidades/exploracao' },
};
const nomeDaRota = (rota = '') =>
  Object.values(NOMES).find((n) => n.rota === rota)?.nome ?? (rota || 'Compra');
const PRIORIDADES = { critica: 'crítica', alta: 'alta', media: 'média', baixa: 'baixa' };
const ACOES = { bloquear: 'Bloquear', escalar: 'Escalar', ignorar: 'Ignorar' };
const CAMINHOS: Record<Recibo['caminho'], string> = {
  allowlist: 'Resolvido sem IA e sem compra: o destino está na lista aprovada.',
  cache: 'Resolvido sem IA e sem compra: este veredito já tinha sido pago.',
  agente: '',
};

/** "0,03 USDC" or "$0.03" → 0.03 */
export const numero = (texto: string) => Number(texto.replace(/[^\d.,]/g, '').replace(',', '.'));
export const dinheiro = (valor: number) =>
  valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 6 });
const segundos = (ms: number) =>
  (ms / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

type Filho = Node | string | false | null | undefined;
/** Builds elements with text nodes only: alert and supplier text can never become markup. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  classe = '',
  ...filhos: Filho[]
): HTMLElementTagNameMap[K] {
  const no = document.createElement(tag);
  if (classe) no.className = classe;
  no.append(...filhos.filter((f): f is Node | string => !!f));
  return no;
}

export interface Trecho {
  nome: string;
  valor: number;
  bloqueado: boolean;
}

/** What the spending ruler draws: what was bought, then what the spending cap refused. */
export function trechosDoGasto(
  compras: readonly ItemCompra[],
  preco: (oferta: string) => number,
): Trecho[] {
  const comprados = compras.filter((c) => c.status === 'comprado');
  const barrados = compras.filter(
    (c) => c.status === 'bloqueado' && c.detalhe?.startsWith('teto insuficiente'),
  );
  return [...comprados, ...barrados].map((c) => ({
    nome: NOMES[c.oferta]?.nome ?? c.oferta,
    valor: preco(c.oferta),
    bloqueado: c.status === 'bloqueado',
  }));
}

/** A cap drawn to scale. Whatever was refused crosses the cap line, hatched. */
function regua(titulo: string, resumo: string, teto: number, trechos: Trecho[]): HTMLElement {
  const total = trechos.reduce((s, t) => s + t.valor, 0);
  const escala = Math.max(teto, total) || 1;
  const trilho = el('div', 'trilho');
  for (const t of trechos) {
    const parte = el(
      'div',
      t.bloqueado ? 'trecho barrado' : 'trecho',
      el('span', '', t.bloqueado ? `${t.nome}: não coube` : t.nome),
    );
    parte.style.setProperty('--parte', String(t.valor / escala));
    trilho.append(parte);
  }
  const limite = el('div', 'limite');
  limite.style.setProperty('--em', String(teto / escala));
  trilho.append(limite);
  return el(
    'div',
    'regua',
    el('p', 'regua-titulo', el('strong', '', titulo), ` ${resumo}`),
    trilho,
  );
}

export const reguaDeTempo = (ms: number, tetoMs: number) =>
  regua('Tempo', `${segundos(ms)} de ${segundos(tetoMs)} s`, tetoMs, [
    { nome: '', valor: Math.min(ms, tetoMs), bloqueado: false },
  ]);

function linkDaTransacao(hash: string | undefined): Filho {
  if (!hash || !/^0x[0-9a-f]{64}$/i.test(hash)) return null;
  const a = el('a', '', 'Ver transação na Base Sepolia');
  a.href = `https://sepolia.basescan.org/tx/${hash}`;
  a.target = '_blank';
  a.rel = 'noreferrer';
  return a;
}

function compra(c: ItemCompra, preco: number): HTMLElement {
  const estado = {
    comprado: 'comprado',
    bloqueado: 'bloqueado antes de assinar',
    falhou: 'falhou',
  };
  return el(
    'li',
    c.status,
    el(
      'p',
      'compra-titulo',
      el('strong', '', NOMES[c.oferta]?.nome ?? c.oferta),
      el('span', '', `${dinheiro(preco)} USDC, ${estado[c.status]}`),
    ),
    el('p', '', `Consulta: ${c.consulta}`),
    c.porque && el('p', '', `Por que: ${c.porque}`),
    c.status !== 'comprado' && c.detalhe && el('p', '', `Motivo: ${c.detalhe}`),
    linkDaTransacao(c.transacao),
  );
}

export function mostrarRecibo(r: Recibo, ofertas: readonly OfertaDetalhada[]): Node[] {
  const preco = (oferta: string) =>
    numero(ofertas.find((o) => o.rota === NOMES[oferta]?.rota)?.preco ?? '0');
  const { acao, prioridade, confianca, motivo, inconclusivo } = r.recomendacao;
  const teto = numero(r.tetoGasto);
  return [
    el(
      'div',
      `decisao ${acao}`,
      el('h2', '', ACOES[acao]),
      el(
        'p',
        'decisao-dados',
        `Prioridade ${PRIORIDADES[prioridade]}`,
        inconclusivo
          ? '. Inconclusivo: faltou dado para decidir.'
          : `, confiança de ${String(Math.round(confianca * 100))}%`,
      ),
      el('p', '', motivo),
    ),
    regua(
      'Gasto',
      `${dinheiro(numero(r.gasto))} de ${dinheiro(teto)} USDC`,
      teto,
      trechosDoGasto(r.compras, preco),
    ),
    reguaDeTempo(r.tempoMs, r.tetoTempoMs),
    ...(CAMINHOS[r.caminho] ? [el('p', 'caminho', CAMINHOS[r.caminho])] : []),
    ...(r.compras.length > 0
      ? [
          el('h3', '', 'Decisões de compra'),
          el('ul', 'compras', ...r.compras.map((c) => compra(c, preco(c.oferta)))),
        ]
      : []),
  ];
}

export function mostrarExtrato(tarefaId: string, eventos: readonly EventoDoExtrato[]): Node {
  // Only the reservation names the offer; later events point back to it.
  const rotas = new Map(eventos.flatMap((e) => (e.rota ? [[e.reservaId, e.rota]] : [])));
  const linhas = eventos.map((e) =>
    el(
      'tr',
      '',
      el('td', '', new Date(e.em).toLocaleTimeString('pt-BR')),
      el('td', '', e.tipo),
      el('td', '', nomeDaRota(e.rota ?? rotas.get(e.reservaId))),
      el('td', '', dinheiro(numero(e.valor))),
    ),
  );
  const cabecalho = ['Hora', 'Evento', 'Oferta', 'USDC'].map((t) => {
    const th = el('th', '', t);
    th.scope = 'col';
    return th;
  });
  return el(
    'details',
    'extrato',
    el('summary', '', 'Extrato da tarefa'),
    el('p', 'nota', `Tarefa ${tarefaId}`),
    linhas.length > 0
      ? el('table', '', el('thead', '', el('tr', '', ...cabecalho)), el('tbody', '', ...linhas))
      : el('p', '', 'Nenhuma reserva: esta tarefa não tentou comprar nada.'),
  );
}

export function mostrarOfertas(ofertas: readonly OfertaDetalhada[]): Node {
  return el(
    'ul',
    'ofertas',
    ...ofertas.map((o) =>
      el(
        'li',
        '',
        el(
          'p',
          'compra-titulo',
          el('strong', '', nomeDaRota(o.rota)),
          el('span', '', `${dinheiro(numero(o.preco))} USDC`),
        ),
        el('p', '', o.informacao),
        el('p', 'nota', `Cobertura: ${o.cobertura}. Atualização: ${o.atualizacao}.`),
      ),
    ),
  );
}
