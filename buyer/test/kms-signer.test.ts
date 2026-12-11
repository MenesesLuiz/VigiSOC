import type { KMSClient } from '@aws-sdk/client-kms';
import { secp256k1 } from '@noble/curves/secp256k1';
import { sha256, toHex, verifyTypedData } from 'viem';
import { publicKeyToAddress } from 'viem/accounts';
import { describe, expect, it } from 'vitest';
import { kmsSigner, parseDerSignature, publicKeyFromSpki } from '../src/kms-signer.js';

const n = secp256k1.Point.CURVE().n;
// Throwaway test key derived at runtime: no key material is committed.
const secret = sha256(toHex('vigisoc-kms-signer-test'), 'bytes');
const publicKey = secp256k1.getPublicKey(secret, false);
// SubjectPublicKeyInfo header for secp256k1, as KMS GetPublicKey returns it.
const SPKI_HEADER = '3056301006072a8648ce3d020106052b8104000a034200';

/** Fake KMS that signs like the real one: DER output, random half of `s` values. */
function fakeKms({ highS }: { highS: boolean }): Pick<KMSClient, 'send'> {
  return {
    send: ((command: { input: { Message?: Uint8Array } }) => {
      if (!command.input.Message) {
        return Promise.resolve({
          PublicKey: Uint8Array.from([...Buffer.from(SPKI_HEADER, 'hex'), ...publicKey]),
        });
      }
      const sig = secp256k1.sign(command.input.Message, secret, { lowS: true });
      const out = highS ? new secp256k1.Signature(sig.r, n - sig.s) : sig;
      return Promise.resolve({ Signature: out.toBytes('der') });
    }) as Pick<KMSClient, 'send'>['send'],
  };
}

const typedData = {
  domain: { name: 'USD Coin', version: '2', chainId: 84532 },
  types: { Ping: [{ name: 'value', type: 'uint256' }] },
  primaryType: 'Ping',
  message: { value: 1n },
} as const;

describe('kmsSigner', () => {
  it.each([false, true])(
    'produces a signature that verifies for the wallet (high s: %s)',
    async (highS) => {
      const signer = await kmsSigner(fakeKms({ highS }), 'alias/test');
      expect(signer.address).toBe(publicKeyToAddress(toHex(publicKey)));

      const signature = await signer.signTypedData(typedData);
      expect(await verifyTypedData({ ...typedData, address: signer.address, signature })).toBe(
        true,
      );
      // Low-s only: s must sit in the lower half of the curve order.
      const s = BigInt(`0x${signature.slice(66, 130)}`);
      expect(s <= n / 2n).toBe(true);
    },
  );
});

describe('kmsSigner failures', () => {
  const empty: Pick<KMSClient, 'send'> = {
    send: (() => Promise.resolve({})) as Pick<KMSClient, 'send'>['send'],
  };

  it('fails when KMS returns no public key', async () => {
    await expect(kmsSigner(empty, 'alias/test')).rejects.toThrow('no public key');
  });

  it('fails when KMS returns no signature', async () => {
    const kms = fakeKms({ highS: false });
    const broken = await kmsSigner(
      {
        send: ((c: { input: { Message?: Uint8Array } }) =>
          c.input.Message ? Promise.resolve({}) : kms.send(c as never)) as Pick<
          KMSClient,
          'send'
        >['send'],
      },
      'alias/test',
    );
    await expect(broken.signTypedData(typedData)).rejects.toThrow('no signature');
  });

  it('fails when the signature belongs to another key', async () => {
    const kms = fakeKms({ highS: false });
    const other = secp256k1.getPublicKey(sha256(toHex('another-key'), 'bytes'), false);
    const wrongKey = await kmsSigner(
      {
        send: ((c: { input: { Message?: Uint8Array } }) =>
          c.input.Message
            ? kms.send(c as never)
            : Promise.resolve({
                PublicKey: Uint8Array.from([...Buffer.from(SPKI_HEADER, 'hex'), ...other]),
              })) as Pick<KMSClient, 'send'>['send'],
      },
      'alias/test',
    );
    await expect(wrongKey.signTypedData(typedData)).rejects.toThrow('does not recover');
  });
});

describe('DER and SPKI parsing', () => {
  it('rejects malformed input', () => {
    expect(() => parseDerSignature(Uint8Array.from([0x31, 0x00]))).toThrow('Invalid DER');
    expect(() => publicKeyFromSpki(new Uint8Array(65))).toThrow('uncompressed');
  });

  it('reads r and s back', () => {
    const sig = secp256k1.sign(new Uint8Array(32).fill(7), secret);
    expect(parseDerSignature(sig.toBytes('der'))).toEqual({ r: sig.r, s: sig.s });
    expect(
      publicKeyFromSpki(Buffer.from(SPKI_HEADER + Buffer.from(publicKey).toString('hex'), 'hex')),
    ).toBe(toHex(publicKey));
  });
});
