// Fixture for `semgrep --test .semgrep/`: each `ruleid:` line must match, each `ok:` must not.
declare function privateKeyToAccount(key: string): unknown;
declare function signWithKms(keyId: string): unknown;

// ruleid: wallet-raw-private-key
privateKeyToAccount('0x0000000000000000000000000000000000000000000000000000000000000001');

// ok: wallet-raw-private-key
signWithKms('alias/vigisoc-buyer');

// ruleid: wallet-private-key-from-env
const key = process.env.EVM_PRIVATE_KEY;

// ok: wallet-private-key-from-env
const keyId = process.env.BUYER_KMS_KEY_ID;

export { key, keyId };
