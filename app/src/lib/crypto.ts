// Chiffrement du coffre-fort, entièrement dans le navigateur (Web Crypto API).
// - Clé dérivée du mot de passe maître : PBKDF2-SHA256, 600 000 itérations
// - Chiffrement : AES-GCM 256 bits, IV aléatoire de 12 octets par élément
// Le mot de passe maître et la clé ne quittent jamais cet appareil.

const CHECK_PLAINTEXT = 'ephicasse-vault-check-v1';
export const DEFAULT_ITERATIONS = 600_000;

const enc = new TextEncoder();
const dec = new TextDecoder();

export function toB64(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
  return btoa(s);
}

export function fromB64(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(s.length));
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export async function deriveKey(password: string, saltB64: string, iterations: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: fromB64(saltB64), iterations },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptString(key: CryptoKey, plaintext: string): Promise<{ iv: string; ciphertext: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(plaintext));
  return { iv: toB64(iv), ciphertext: toB64(ct) };
}

export async function decryptString(key: CryptoKey, ivB64: string, ctB64: string): Promise<string> {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(ivB64) }, key, fromB64(ctB64));
  return dec.decode(pt);
}

/** Prépare un nouveau coffre : sel aléatoire + valeur de contrôle chiffrée. */
export async function createVault(password: string) {
  const salt = toB64(crypto.getRandomValues(new Uint8Array(16)));
  const key = await deriveKey(password, salt, DEFAULT_ITERATIONS);
  const check = await encryptString(key, CHECK_PLAINTEXT);
  return { key, record: { salt, iterations: DEFAULT_ITERATIONS, check_iv: check.iv, check_ct: check.ciphertext } };
}

/** Renvoie la clé si le mot de passe est bon, sinon null. */
export async function unlockVault(
  password: string,
  record: { salt: string; iterations: number; check_iv: string; check_ct: string },
): Promise<CryptoKey | null> {
  const key = await deriveKey(password, record.salt, record.iterations);
  try {
    const check = await decryptString(key, record.check_iv, record.check_ct);
    return check === CHECK_PLAINTEXT ? key : null;
  } catch {
    return null;
  }
}

/** Mot de passe aléatoire robuste (sans caractères ambigus). */
export function generatePassword(length = 20, symbols = true): string {
  const letters = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const syms = '!@#$%&*+-=?_';
  const alphabet = symbols ? letters + syms : letters;
  const out: string[] = [];
  const rnd = new Uint32Array(length);
  crypto.getRandomValues(rnd);
  for (let i = 0; i < length; i++) out.push(alphabet[rnd[i] % alphabet.length]);
  return out.join('');
}

/** Estimation simple de la robustesse (0 à 4). */
export function passwordStrength(pw: string): number {
  if (!pw) return 0;
  let pool = 0;
  if (/[a-z]/.test(pw)) pool += 26;
  if (/[A-Z]/.test(pw)) pool += 26;
  if (/[0-9]/.test(pw)) pool += 10;
  if (/[^a-zA-Z0-9]/.test(pw)) pool += 20;
  const bits = pw.length * Math.log2(Math.max(pool, 1));
  if (bits < 40) return 1;
  if (bits < 60) return 2;
  if (bits < 80) return 3;
  return 4;
}
