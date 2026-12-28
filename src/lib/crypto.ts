import { PIN_DEFAULT_ITERATIONS } from './constants';

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export interface DerivedPinHash {
  hash: string;
  salt: string;
  iterations: number;
}

export async function derivePinHash(
  pin: string,
  saltHex?: string,
  iterations = PIN_DEFAULT_ITERATIONS
): Promise<DerivedPinHash> {
  const enc = new TextEncoder();
  const saltBytes = saltHex
    ? hexToBytes(saltHex)
    : crypto.getRandomValues(new Uint8Array(16));

  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(pin),
    'PBKDF2',
    false,
    ['deriveBits']
  );

  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes.buffer as ArrayBuffer,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );

  return {
    hash: bytesToHex(new Uint8Array(bits)),
    salt: bytesToHex(saltBytes),
    iterations,
  };
}

export async function verifyPin(
  pin: string,
  expectedHash: string,
  saltHex: string,
  iterations = PIN_DEFAULT_ITERATIONS
): Promise<boolean> {
  if (!pin || !expectedHash || !saltHex) return false;
  const derived = await derivePinHash(pin, saltHex, iterations);
  return constantTimeEqual(derived.hash, expectedHash);
}
