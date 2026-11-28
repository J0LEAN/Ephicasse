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
