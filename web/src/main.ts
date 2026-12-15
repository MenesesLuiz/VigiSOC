import type { Alerta, OfertaDetalhada, Recibo } from '../../buyer/src/agente.js';
import cenarios from '../../data/cenarios.json' with { type: 'json' };
import {
  dinheiro,
  el,
  mostrarExtrato,
  mostrarOfertas,
  mostrarRecibo,
  reguaDeTempo,
  type EventoDoExtrato,
} from './recibo.js';
import { iniciarMovimento, revelar } from './movimento.js';
import { concluirLogin, irParaLogin, sair } from './sessao.js';

const { BUYER_API_URL: API, SELLER_API_URL: SELLER } = import.meta.env as Record<string, string>;
const $ = (id: string): HTMLElement => {
  const no = document.getElementById(id);
  if (!no) throw new Error(`elemento ${id} ausente`);
  return no;
};
const campo = (id: string) => $(id) as HTMLInputElement;

const EXEMPLOS: Record<string, Alerta> = {
  'Destino aprovado pelo cliente': cenarios['dados-gratuitos'].alerta,
  'Domínio novo': cenarios['compra-util'].alerta,
  'Domínio conhecido há 30 dias': cenarios['compra-util-condicao-mudada'].alerta,
  'Domínio novo em servidor vulnerável': cenarios['teto-005'].alerta,
};

interface Tetos {
  tetoUsdc: number;
  tempoS: number;
}

let token: string | null = null;
let ofertas: OfertaDetalhada[] = [];
let tetos: Tetos = { tetoUsdc: 0.05, tempoS: 10 };

class SessaoExpirada extends Error {}

async function api<T>(method: string, caminho: string, corpo?: unknown): Promise<T> {
  const res = await fetch(`${API ?? ''}${caminho}`, {
    method,
    headers: { authorization: `Bearer ${token ?? ''}`, 'content-type': 'application/json' },
    ...(corpo !== undefined && { body: JSON.stringify(corpo) }),
  });
  if (res.status === 401) throw new SessaoExpirada();
  const dados = (await res.json().catch(() => ({}))) as T & { erro?: string };
  if (!res.ok) throw new Error(dados.erro ?? `o servidor respondeu HTTP ${String(res.status)}`);
  return dados;
}

function mostrarEntrada(aviso = ''): void {
  token = null;
  $('entrada').hidden = false;
  for (const id of ['console', 'ir-console', 'sair']) $(id).hidden = true;
  $('aviso-entrada').textContent = aviso;
}

function mostrarTetos(t: Tetos): void {
  tetos = t;
  campo('teto').value = String(t.tetoUsdc);
  campo('tempo').value = String(t.tempoS);
  $('tetos-em-vigor').textContent = `(${dinheiro(t.tetoUsdc)} USDC e ${String(t.tempoS)} s)`;
}

async function triar(): Promise<void> {
  const resultado = $('resultado');
  const vazio = resultado.querySelector('.vazio');
  const alvo = () => el('p', 'alvo', el('span', '', campo('indicador').value.trim()));
  const botao = $('triar') as HTMLButtonElement;
  const desejado = { tetoUsdc: campo('teto').valueAsNumber, tempoS: campo('tempo').valueAsNumber };
  $('aviso-pedido').textContent = '';
  botao.disabled = true;
  botao.textContent = 'Triando';
  resultado.setAttribute('aria-busy', 'true');
  let relogio: ReturnType<typeof setInterval> | undefined;
  try {
    // The caps go through their own route, before the task: the alert never carries them.
    if (desejado.tetoUsdc !== tetos.tetoUsdc || desejado.tempoS !== tetos.tempoS) {
      mostrarTetos(await api<Tetos>('PUT', '/config', desejado));
    }
    const inicio = performance.now();
    const contar = () => {
      const passou = performance.now() - inicio;
      resultado.replaceChildren(
        alvo(),
        el(
          'div',
          'perfil',
          el('h2', '', 'Triando o alerta'),
          reguaDeTempo(passou, tetos.tempoS * 1000),
        ),
      );
    };
    contar();
    relogio = setInterval(contar, 100);
    const recibo = await api<Recibo>('POST', '/tarefas', {
      indicador: campo('indicador').value,
      descricao: campo('descricao').value,
      vulnerabilidade: campo('vulnerabilidade').value,
      semCache: campo('sem-cache').checked,
    });
    clearInterval(relogio);
    const perfil = el('div', 'perfil', ...mostrarRecibo(recibo, ofertas));
    resultado.replaceChildren(alvo(), perfil);
    revelar(resultado);
    resultado.scrollIntoView({ block: 'nearest' });
    const { extrato } = await api<{ extrato: EventoDoExtrato[] }>(
      'GET',
      `/tarefas/${recibo.tarefaId}`,
    );
    perfil.append(mostrarExtrato(recibo.tarefaId, extrato));
  } catch (error) {
    clearInterval(relogio);
    if (error instanceof SessaoExpirada) {
      mostrarEntrada('Sua sessão terminou. Entre de novo para continuar.');
      return;
    }
    if (!resultado.querySelector('.decisao') && vazio) resultado.replaceChildren(vazio);
    $('aviso-pedido').textContent =
      `Não deu para concluir: ${error instanceof Error ? error.message : String(error)}`;
  } finally {
    clearInterval(relogio);
    botao.disabled = false;
    botao.textContent = 'Triar alerta';
    resultado.setAttribute('aria-busy', 'false');
  }
}

// Bars drawn to scale from the numbers in the page (inline styles are blocked by the CSP).
for (const barra of document.querySelectorAll<HTMLElement>('[data-parte]')) {
  barra.style.setProperty('--parte', barra.dataset.parte ?? '0');
}

$('entrar').addEventListener('click', () => void irParaLogin());
$('sair').addEventListener('click', sair);
$('pedido').addEventListener('submit', (e) => {
  e.preventDefault();
  void triar();
});
const exemplo = $('exemplo') as HTMLSelectElement;
for (const nome of Object.keys(EXEMPLOS)) exemplo.add(new Option(nome));
exemplo.addEventListener('change', () => {
  const alerta = EXEMPLOS[exemplo.value];
  if (!alerta) return;
  campo('indicador').value = alerta.indicador;
  campo('descricao').value = alerta.descricao;
  campo('vulnerabilidade').value = alerta.vulnerabilidade ?? '';
});

async function iniciar(): Promise<void> {
  try {
    token = await concluirLogin();
    if (!token) {
      mostrarEntrada();
      return;
    }
    mostrarTetos(await api<Tetos>('GET', '/config'));
    $('entrada').hidden = true;
    for (const id of ['console', 'ir-console', 'sair']) $(id).hidden = false;
  } catch (error) {
    mostrarEntrada(
      error instanceof SessaoExpirada
        ? 'Este login não dá acesso à triagem.'
        : error instanceof Error
          ? error.message
          : String(error),
    );
  }
}

async function carregarOfertas(): Promise<void> {
  try {
    const res = await fetch(`${SELLER ?? ''}/ofertas`);
    ({ ofertas } = (await res.json()) as { ofertas: OfertaDetalhada[] });
    $('ofertas').replaceChildren(mostrarOfertas(ofertas));
  } catch {
    $('ofertas').textContent = 'O catálogo não carregou. Recarregue a página para tentar de novo.';
  }
}

iniciarMovimento();
await Promise.all([iniciar(), carregarOfertas()]);
