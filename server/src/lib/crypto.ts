import crypto from 'crypto';
import { config } from '../config';

// 32-byte encryption key derived from server secret
const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12; // Standard 96-bit IV for GCM
const SECRET_KEY = crypto
  .createHash('sha256')
  .update(config.jwt.secret || 'zhisu-enterprise-encryption-secret-salt-2026')
  .digest();

/**
 * Encrypt plaintext string into ciphertext format: iv:authTag:encryptedHex
 */
export function encryptText(plaintext?: string | null): string | null {
  if (!plaintext || !plaintext.trim()) return null;

  try {
    const iv = crypto.randomBytes(IV_LENGTH);
    const cipher = crypto.createCipheriv(ALGORITHM, SECRET_KEY, iv);
    let encrypted = cipher.update(plaintext.trim(), 'utf8', 'hex');
    encrypted += cipher.final('hex');
    const authTag = cipher.getAuthTag().toString('hex');

    return `${iv.toString('hex')}:${authTag}:${encrypted}`;
  } catch (err) {
    console.error('[Crypto] Encryption error:', err);
    return null;
  }
}

/**
 * Decrypt ciphertext format: iv:authTag:encryptedHex back to plaintext
 */
export function decryptText(ciphertext?: string | null): string | null {
  if (!ciphertext || !ciphertext.trim()) return null;

  try {
    const parts = ciphertext.split(':');
    if (parts.length !== 3) {
      // Fallback if legacy or raw
      return ciphertext;
    }

    const [ivHex, authTagHex, encryptedHex] = parts;
    const iv = Buffer.from(ivHex, 'hex');
    const authTag = Buffer.from(authTagHex, 'hex');

    const decipher = crypto.createDecipheriv(ALGORITHM, SECRET_KEY, iv);
    decipher.setAuthTag(authTag);

    let decrypted = decipher.update(encryptedHex, 'hex', 'utf8');
    decrypted += decipher.final('utf8');

    return decrypted;
  } catch (err) {
    console.error('[Crypto] Decryption error:', err);
    return null;
  }
}

/**
 * Mask an API key so it is never exposed in plaintext to the frontend or logs
 * Example: "sk-proj-12345678abcdef" -> "sk-••••••••cdef"
 */
export function maskApiKey(apiKey?: string | null): string {
  if (!apiKey || !apiKey.trim()) return '';
  const trimmed = apiKey.trim();

  if (trimmed.length <= 8) {
    return '••••••••';
  }

  if (trimmed.startsWith('sk-')) {
    const prefix = 'sk-';
    const suffix = trimmed.slice(-4);
    return `${prefix}••••••••${suffix}`;
  }

  const prefix = trimmed.slice(0, 3);
  const suffix = trimmed.slice(-4);
  return `${prefix}••••••••${suffix}`;
}
