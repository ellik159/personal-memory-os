import { CipherEnvelope } from './types';

const AES_ALGORITHM = 'AES-GCM';
const AES_KEY_LENGTH = 256;
const NONCE_LENGTH = 12;
const TEXT_ENCODER = new TextEncoder();

export class CryptoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CryptoError';
  }
}

export function generateId(): string {
  return crypto.randomUUID();
}

export function generateNonce(): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(NONCE_LENGTH));
}

export function bufferToBase64url(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof ArrayBuffer ? new Uint8Array(buffer) : buffer;
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64urlToBuffer(value: string): Uint8Array {
  const padding = '='.repeat((4 - (value.length % 4)) % 4);
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/') + padding;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function importAesKey(base64urlKey: string): Promise<CryptoKey> {
  const raw = base64urlToBuffer(base64urlKey);
  if (raw.byteLength * 8 !== AES_KEY_LENGTH) {
    throw new CryptoError(`Invalid AES key length: expected ${AES_KEY_LENGTH} bits`);
  }
  return crypto.subtle.importKey('raw', raw, { name: AES_ALGORITHM }, false, [
    'encrypt',
    'decrypt',
  ]);
}

export async function importHmacKey(base64urlKey: string): Promise<CryptoKey> {
  const raw = base64urlToBuffer(base64urlKey);
  return crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
}

export async function encryptText(
  plaintext: string,
  aad: string,
  keyVersion: string,
  key: CryptoKey,
): Promise<CipherEnvelope> {
  const nonce = generateNonce();
  const data = TEXT_ENCODER.encode(plaintext);
  const additionalData = TEXT_ENCODER.encode(aad);

  const ciphertext = await crypto.subtle.encrypt(
    { name: AES_ALGORITHM, iv: nonce, additionalData },
    key,
    data,
  );

  return {
    ciphertext: bufferToBase64url(ciphertext),
    nonce: bufferToBase64url(nonce),
    aad,
    keyVersion,
  };
}

export async function decryptText(envelope: CipherEnvelope, key: CryptoKey): Promise<string> {
  const ciphertext = base64urlToBuffer(envelope.ciphertext);
  const nonce = base64urlToBuffer(envelope.nonce);
  const additionalData = TEXT_ENCODER.encode(envelope.aad);

  try {
    const plaintext = await crypto.subtle.decrypt(
      { name: AES_ALGORITHM, iv: nonce, additionalData },
      key,
      ciphertext,
    );
    return new TextDecoder().decode(plaintext);
  } catch {
    throw new CryptoError('Decryption failed: ciphertext may be tampered or key mismatch');
  }
}

export async function deriveSearchHmac(value: string, key: CryptoKey): Promise<string> {
  const data = TEXT_ENCODER.encode(value);
  const signature = await crypto.subtle.sign('HMAC', key, data);
  return bufferToBase64url(signature);
}

export function buildAad(
  keyVersion: string,
  recordId: string,
  versionId: string | number,
): string {
  return `${keyVersion}:${recordId}:${versionId}`;
}
