import { decryptString, encryptString, toB64 } from './crypto';

/**
 * Code PIN du coffre, propre à cet appareil (comme sur un téléphone).
 * On garde dans le navigateur une empreinte salée du PIN, elle-même chiffrée
 * avec la clé du coffre : sans le mot de passe maître, elle est illisible.
 */
const storageKey = (userId: string) => `ephicasse.vaultPin.${userId}`;

interface Stored {
  salt: string;
  iv: string;
  ciphertext: string;
}

async function digest(salt: string, pin: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:${pin}`));
  return toB64(buf);
}

function read(userId: string): Stored | null {
  try {
    const raw = localStorage.getItem(storageKey(userId));
    return raw ? (JSON.parse(raw) as Stored) : null;
  } catch {
    return null;
  }
}

export const isValidPin = (pin: string) => /^\d{4,8}$/.test(pin);

/** Vrai si un PIN existe ET est lisible avec la clé actuelle du coffre. */
export async function hasPin(key: CryptoKey, userId: string): Promise<boolean> {
  const s = read(userId);
  if (!s) return false;
  try {
    await decryptString(key, s.iv, s.ciphertext);
    return true;
  } catch {
    return false;
  }
}

export async function savePin(key: CryptoKey, userId: string, pin: string): Promise<void> {
  const salt = toB64(crypto.getRandomValues(new Uint8Array(16)));
  const { iv, ciphertext } = await encryptString(key, await digest(salt, pin));
  localStorage.setItem(storageKey(userId), JSON.stringify({ salt, iv, ciphertext }));
}

export async function checkPin(key: CryptoKey, userId: string, pin: string): Promise<boolean> {
  const s = read(userId);
  if (!s) return false;
  try {
    const expected = await decryptString(key, s.iv, s.ciphertext);
    return expected === (await digest(s.salt, pin));
  } catch {
    return false;
  }
}
