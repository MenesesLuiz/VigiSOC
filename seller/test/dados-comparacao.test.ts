import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FEED, VEREDITOS } from '../src/dados.js';

const ler = (arquivo: string) =>
  JSON.parse(readFileSync(arquivo, 'utf8')) as {
    alertas: {
      id: string;
      gabarito: string;
      situacao: string;
      indicador: string;
      descricao: string;
    }[];
  };
const { destinos } = JSON.parse(readFileSync('data/allowlist.json', 'utf8')) as {
  destinos: string[];
};

describe.each(['data/alertas.json', 'data/alertas-validacao.json'])(
  'labelled alerts: %s',
  (arquivo) => {
    const { alertas } = ler(arquivo);

    it('has 28 harmless alerts and 12 attacks', () => {
      expect(alertas).toHaveLength(40);
      expect(alertas.filter((a) => a.gabarito === 'inofensivo')).toHaveLength(28);
      expect(alertas.filter((a) => a.gabarito === 'ataque')).toHaveLength(12);
    });

    it('never leaks the label to the agent through the text', () => {
      for (const a of alertas) {
        expect(a.descricao).not.toMatch(/inofensiv|ataque|malicios|benign|suspeit/i);
      }
    });

    it('has supplier data that matches each situation', () => {
      for (const { id, situacao, indicador } of alertas) {
        const feed = FEED[indicador]?.reputacao;
        if (situacao === 'aprovado') expect(destinos, id).toContain(indicador);
        if (situacao === 'feed_cobre') expect(feed, id).toBe(VEREDITOS[indicador]?.veredito);
        if (situacao === 'feed_suspeito') expect(feed, id).toBe('suspeito');
        if (situacao === 'novo_hoje') expect(feed, id).toBeUndefined();
        if (situacao === 'sem_certeza') {
          expect(VEREDITOS[indicador]?.confianca ?? 0, id).toBeLessThan(0.8);
        }
        if (situacao === 'feed_desatualizado') {
          expect(feed, id).not.toBe(VEREDITOS[indicador]?.veredito);
        }
      }
    });
  },
);
