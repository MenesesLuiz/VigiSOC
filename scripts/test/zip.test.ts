import { crc32, inflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { zip } from '../lib/zip.js';

/** Reads the entries back through the central directory, as unzip tools do. */
function ler(arquivo: Buffer): Record<string, Buffer> {
  const fim = arquivo.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  let p = arquivo.readUInt32LE(fim + 16);
  const saida: Record<string, Buffer> = {};
  for (let i = 0; i < arquivo.readUInt16LE(fim + 10); i++) {
    const crc = arquivo.readUInt32LE(p + 16);
    const tamanho = arquivo.readUInt32LE(p + 20);
    const nomeLen = arquivo.readUInt16LE(p + 28);
    const local = arquivo.readUInt32LE(p + 42);
    const nome = arquivo.toString('utf8', p + 46, p + 46 + nomeLen);
    const inicio = local + 30 + arquivo.readUInt16LE(local + 26);
    const dados = inflateRawSync(arquivo.subarray(inicio, inicio + tamanho));
    expect(crc32(dados)).toBe(crc);
    saida[nome] = dados;
    p += 46 + nomeLen;
  }
  return saida;
}

describe('zip', () => {
  it('keeps every file, nested paths and accents intact', () => {
    const arquivos = {
      'index.html': Buffer.from('<p>Triagem</p>'.repeat(50)),
      'assets/índice-a1.js': Buffer.from('console.log(1)'),
      'assets/vazio.css': Buffer.alloc(0),
    };
    const lido = ler(zip(Object.entries(arquivos).map(([nome, dados]) => ({ nome, dados }))));
    expect(lido).toEqual(arquivos);
  });
});
