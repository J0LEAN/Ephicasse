import { useEffect, useState } from 'react';

// La clé du coffre ne vit qu'en mémoire : elle disparaît en fermant l'onglet,
// en verrouillant, ou après 10 minutes sans activité.
const AUTO_LOCK_MS = 10 * 60 * 1000;

let key: CryptoKey | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((l) => l());
}

export function setVaultKey(k: CryptoKey) {
  key = k;
  touchVault();
  notify();
}

export function lockVault() {
  key = null;
  pinOkUntil = 0;
  pinFailures = 0;
  clearTimeout(timer);
  notify();
}

/** Repousse le verrouillage automatique (à appeler lors d'une action dans le coffre). */
export function touchVault() {
  clearTimeout(timer);
  if (key) timer = setTimeout(lockVault, AUTO_LOCK_MS);
}

export function useVaultKey(): CryptoKey | null {
  const [k, setK] = useState(key);
  useEffect(() => {
    const l = () => setK(key);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return k;
}

// --- Code PIN : 2e verrou, demandé pour afficher / copier un secret ---------------
// La fenêtre « PIN validé » dure 1 minute ; 5 erreurs reverrouillent le coffre
// (le mot de passe maître est alors redemandé).
const PIN_WINDOW_MS = 60 * 1000;
export const MAX_PIN_FAILURES = 5;
let pinOkUntil = 0;
let pinFailures = 0;

export function pinUnlocked(): boolean {
  return Date.now() < pinOkUntil;
}

export function markPinOk() {
  pinOkUntil = Date.now() + PIN_WINDOW_MS;
  pinFailures = 0;
}

/** Enregistre un échec ; renvoie le nombre d'essais restants (0 = coffre reverrouillé). */
export function registerPinFailure(): number {
  pinFailures += 1;
  const left = MAX_PIN_FAILURES - pinFailures;
  if (left <= 0) lockVault();
  return Math.max(0, left);
}
