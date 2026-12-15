import { crc32, deflateRawSync } from 'node:zlib';

const u16 = (n: number) => Buffer.from([n & 0xff, (n >> 8) & 0xff]);
const u32 = (n: number) => {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n >>> 0);
  return b;
};

/** A plain zip (deflate, UTF-8 names, no zip64): enough for a built page of a few hundred KB. */
export function zip(arquivos: readonly { nome: string; dados: Buffer }[]): Buffer {
  const locais: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const { nome, dados } of arquivos) {
    const n = Buffer.from(nome);
    const comprimido = deflateRawSync(dados);
    // version, UTF-8 flag, deflate, time 00:00, date 1980-01-01, crc, sizes, name and extra lengths
    const comum = Buffer.concat([
      u16(20),
      u16(0x0800),
      u16(8),
      u16(0),
      u16(0x21),
      u32(crc32(dados)),
      u32(comprimido.length),
      u32(dados.length),
      u16(n.length),
      u16(0),
    ]);
    const local = Buffer.concat([u32(0x04034b50), comum, n, comprimido]);
    central.push(
      Buffer.concat([u32(0x02014b50), u16(20), comum, Buffer.alloc(10), u32(offset), n]),
    );
    locais.push(local);
    offset += local.length;
  }
  const diretorio = Buffer.concat(central);
  const fim = Buffer.concat([
    u32(0x06054b50),
    u16(0),
    u16(0),
    u16(arquivos.length),
    u16(arquivos.length),
    u32(diretorio.length),
    u32(offset),
    u16(0),
  ]);
  return Buffer.concat([...locais, diretorio, fim]);
}
