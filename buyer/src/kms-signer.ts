import { GetPublicKeyCommand, SignCommand, type KMSClient } from '@aws-sdk/client-kms';
import type { ClientEvmSigner } from '@x402/evm';
import {
  hashTypedData,
  hexToBytes,
  isAddressEqual,
  numberToHex,
  recoverAddress,
  serializeSignature,
  toHex,
  type Address,
  type Hex,
  type TypedDataDefinition,
} from 'viem';
import { publicKeyToAddress } from 'viem/accounts';

/** Order of the secp256k1 group. Ethereum only accepts the lower half of `s` (EIP-2). */
const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;

type Kms = Pick<KMSClient, 'send'>;

/** Reads `r` and `s` from an ASN.1 DER `SEQUENCE { INTEGER r, INTEGER s }`, as KMS returns them. */
export function parseDerSignature(der: Uint8Array): { r: bigint; s: bigint } {
  let i = 0;
  const expect = (tag: number) => {
    if (der[i++] !== tag) throw new Error('Invalid DER signature');
  };
  const integer = (): bigint => {
    expect(0x02);
    const len = der[i++] ?? 0;
    const value = der.subarray(i, i + len);
    i += len;
    return BigInt(toHex(value));
  };
  expect(0x30);
  i++; // sequence length (signatures are always < 128 bytes)
  return { r: integer(), s: integer() };
}

/** KMS returns a DER SubjectPublicKeyInfo; the uncompressed point (0x04 || X || Y) is its tail. */
export function publicKeyFromSpki(spki: Uint8Array): Hex {
  const point = spki.subarray(spki.length - 65);
  if (point[0] !== 0x04) throw new Error('Expected an uncompressed secp256k1 public key');
  return toHex(point);
}

/** Signs a 32-byte digest with KMS and returns an Ethereum signature (r || s || v) for `address`. */
async function signDigest(kms: Kms, keyId: string, address: Address, digest: Hex): Promise<Hex> {
  const { Signature } = await kms.send(
    new SignCommand({
      KeyId: keyId,
      Message: hexToBytes(digest),
      MessageType: 'DIGEST',
      SigningAlgorithm: 'ECDSA_SHA_256',
    }),
  );
  if (!Signature) throw new Error('KMS returned no signature');

  const { r, s: rawS } = parseDerSignature(Signature);
  const s = rawS > N / 2n ? N - rawS : rawS;
  // KMS does not return the recovery bit: try both and keep the one that recovers our address.
  for (const yParity of [0, 1]) {
    const signature = serializeSignature({
      r: numberToHex(r, { size: 32 }),
      s: numberToHex(s, { size: 32 }),
      yParity,
    });
    if (isAddressEqual(await recoverAddress({ hash: digest, signature }), address)) {
      return signature;
    }
  }
  throw new Error('KMS signature does not recover to the wallet address');
}

/** Wallet address of a KMS secp256k1 key. */
export async function kmsAddress(kms: Kms, keyId: string): Promise<Address> {
  const { PublicKey } = await kms.send(new GetPublicKeyCommand({ KeyId: keyId }));
  if (!PublicKey) throw new Error('KMS returned no public key');
  return publicKeyToAddress(publicKeyFromSpki(PublicKey));
}

/** x402 signer backed by KMS: the private key never leaves AWS. */
export async function kmsSigner(kms: Kms, keyId: string): Promise<ClientEvmSigner> {
  const address = await kmsAddress(kms, keyId);
  return {
    address,
    signTypedData: (typedData) =>
      signDigest(kms, keyId, address, hashTypedData(typedData as TypedDataDefinition)),
  };
}
