import { describe, it, expect } from 'vitest';
import {
  base64urlToBuffer,
  bufferToBase64url,
  decryptText,
  encryptText,
  generateId,
  generateNonce,
  importAesKey,
} from '../../src/crypto';

const TEST_KEY = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'; // 32 bytes base64url (256 bits)

describe('crypto', () => {
  it('generates unique ids', () => {
    const a = generateId();
    const b = generateId();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('generates 12-byte nonces', () => {
    const nonce = generateNonce();
    expect(nonce.byteLength).toBe(12);
  });

  it('round-trips text encryption', async () => {
    const key = await importAesKey(TEST_KEY);
    const plaintext = 'Hello, Personal Memory OS!';
    const envelope = await encryptText(plaintext, 'aad-data', 'v1', key);
    expect(envelope.ciphertext).not.toBe(plaintext);
    expect(envelope.nonce).toBeDefined();
    expect(envelope.keyVersion).toBe('v1');

    const decrypted = await decryptText(envelope, key);
    expect(decrypted).toBe(plaintext);
  });

  it('rejects tampered ciphertext', async () => {
    const key = await importAesKey(TEST_KEY);
    const envelope = await encryptText('secret', 'aad', 'v1', key);
    const tampered = { ...envelope, ciphertext: bufferToBase64url(new Uint8Array([1, 2, 3])) };
    await expect(decryptText(tampered, key)).rejects.toThrow();
  });

  it('round-trips base64url encoding', () => {
    const data = new Uint8Array([0, 255, 128, 64, 32]);
    const encoded = bufferToBase64url(data);
    const decoded = base64urlToBuffer(encoded);
    expect(decoded).toEqual(data);
  });
});
