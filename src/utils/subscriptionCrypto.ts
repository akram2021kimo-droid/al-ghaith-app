const DEVICE_ID_STORAGE_KEY = 'oms_device_id_v1';

export function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,128}$/.test(existing)) {
      return existing;
    }
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    const newId = `dev-${hex}`;
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, newId);
    return newId;
  } catch {
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    return `dev-${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
  }
}

export function normalizeActivationCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

export async function hashActivationCode(rawCode: string): Promise<string> {
  const normalized = normalizeActivationCode(rawCode);
  const data = new TextEncoder().encode(normalized);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateStrongActivationCode(): string {
  const randomBytes = new Uint8Array(12);
  crypto.getRandomValues(randomBytes);
  let chars = '';
  for (let i = 0; i < randomBytes.length; i += 1) {
    chars += CODE_ALPHABET[randomBytes[i] % CODE_ALPHABET.length];
  }
  return `ACC-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}

export function generateTemporaryRecoveryCode(): string {
  const randomBytes = new Uint8Array(8);
  crypto.getRandomValues(randomBytes);
  let chars = '';
  for (let i = 0; i < randomBytes.length; i += 1) {
    chars += CODE_ALPHABET[randomBytes[i] % CODE_ALPHABET.length];
  }
  return `REC-${chars.slice(0, 4)}-${chars.slice(4, 8)}`;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function generatePinSaltHex(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export async function hashPinWithSalt(pin: string, saltHex: string): Promise<string> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(pin.trim()),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: hexToBytes(saltHex) as unknown as BufferSource,
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(bits));
}

export async function verifyPinHash(
  pin: string,
  saltHex: string,
  expectedHashHex: string
): Promise<boolean> {
  if (!saltHex || !expectedHashHex) return false;
  const computed = await hashPinWithSalt(pin, saltHex);
  if (computed.length !== expectedHashHex.length) return false;
  let diff = 0;
  for (let i = 0; i < computed.length; i += 1) {
    diff |= computed.charCodeAt(i) ^ expectedHashHex.charCodeAt(i);
  }
  return diff === 0;
}

async function deriveBackupAesKey(
  uid: string,
  email: string,
  saltBytes: Uint8Array
): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const secretSeed = `alghaith-backup-v1:${uid}:${email.trim().toLowerCase()}`;
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(secretSeed),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBytes as unknown as BufferSource,
      iterations: 80000,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptBackupJson(
  plainJson: string,
  uid: string,
  email: string
): Promise<{ ciphertext: string; iv: string; salt: string }> {
  const saltBytes = new Uint8Array(16);
  const ivBytes = new Uint8Array(12);
  crypto.getRandomValues(saltBytes);
  crypto.getRandomValues(ivBytes);

  const key = await deriveBackupAesKey(uid, email, saltBytes);
  const encoded = new TextEncoder().encode(plainJson);
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: ivBytes },
    key,
    encoded
  );

  return {
    ciphertext: bytesToBase64(new Uint8Array(encrypted)),
    iv: bytesToBase64(ivBytes),
    salt: bytesToBase64(saltBytes),
  };
}

export async function decryptBackupJson(
  ciphertextB64: string,
  ivB64: string,
  saltB64: string,
  uid: string,
  email: string
): Promise<string> {
  const saltBytes = base64ToBytes(saltB64);
  const ivBytes = base64ToBytes(ivB64);
  const cipherBytes = base64ToBytes(ciphertextB64);

  const key = await deriveBackupAesKey(uid, email, saltBytes);
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: ivBytes as unknown as BufferSource },
    key,
    cipherBytes as unknown as BufferSource
  );
  return new TextDecoder().decode(decrypted);
}

