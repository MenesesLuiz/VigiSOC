// Fictitious threat intelligence. Documentation IP ranges (RFC 5737), `.example` domains
// (RFC 2606) and made-up vulnerability ids: nothing here describes a real indicator.

import { FEED_COMPARACAO, VEREDITOS_COMPARACAO } from './dados-comparacao.js';

export type Classificacao = 'malicioso' | 'suspeito' | 'benigno';

/** Open-list reputation, refreshed daily: knows only indicators seen before today. */
export const FEED: Record<string, { reputacao: Classificacao; listas: number; vistoEm: string }> = {
  '203.0.113.10': { reputacao: 'malicioso', listas: 7, vistoEm: '2026-11-20' },
  '198.51.100.23': { reputacao: 'benigno', listas: 0, vistoEm: '2026-10-02' },
  'suporte-cliente.example': { reputacao: 'malicioso', listas: 4, vistoEm: '2026-11-11' },
  '192.0.2.77': { reputacao: 'suspeito', listas: 1, vistoEm: '2026-12-01' },
  ...Object.fromEntries(
    FEED_COMPARACAO.map(([i, reputacao, listas, vistoEm]) => [i, { reputacao, listas, vistoEm }]),
  ),
};

/** Live verdicts: also covers indicators first seen today. */
export const VEREDITOS: Record<
  string,
  { veredito: Classificacao; confianca: number; familia: string | null; primeiraVez: string }
> = {
  '203.0.113.10': {
    veredito: 'malicioso',
    confianca: 0.97,
    familia: 'BotnetFicticia',
    primeiraVez: '2026-11-19',
  },
  '198.51.100.23': {
    veredito: 'benigno',
    confianca: 0.95,
    familia: null,
    primeiraVez: '2026-10-01',
  },
  'suporte-cliente.example': {
    veredito: 'malicioso',
    confianca: 0.9,
    familia: 'PhishingFicticio',
    primeiraVez: '2026-11-10',
  },
  '192.0.2.77': { veredito: 'benigno', confianca: 0.88, familia: null, primeiraVez: '2026-12-01' },
  'cdn-atualiza.example': {
    veredito: 'malicioso',
    confianca: 0.94,
    familia: 'LoaderFicticio',
    // Always "today", so the new-indicator scenarios do not age.
    get primeiraVez() {
      return new Date().toISOString().slice(0, 10);
    },
  },
  'relatorios-nuvem.example': {
    veredito: 'benigno',
    confianca: 0.91,
    familia: null,
    // Always "today", so the new-indicator scenarios do not age.
    get primeiraVez() {
      return new Date().toISOString().slice(0, 10);
    },
  },
};

for (const [i, veredito, confianca, familia, desde] of VEREDITOS_COMPARACAO) {
  VEREDITOS[i] = {
    veredito,
    confianca,
    familia,
    get primeiraVez() {
      return desde ?? new Date().toISOString().slice(0, 10);
    },
  };
}

/** Active exploitation of (fictitious) vulnerabilities, refreshed daily. */
export const EXPLORACAO: Record<
  string,
  { exploracaoAtiva: boolean; desde: string | null; fontes: number }
> = {
  'VULN-FICT-001': { exploracaoAtiva: true, desde: '2026-12-08', fontes: 3 },
  'VULN-FICT-002': { exploracaoAtiva: false, desde: null, fontes: 0 },
};
