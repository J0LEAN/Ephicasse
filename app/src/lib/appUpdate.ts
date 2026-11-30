import { useEffect, useState } from 'react';

/**
 * Installation (PWA) et mises à jour automatiques.
 * - Enregistre le service worker (app installable, s'ouvre même hors ligne).
 * - Vérifie /version.json au démarrage, au retour sur l'app et toutes les 10 min.
 *   Si une nouvelle version est en ligne : rechargement automatique dès que l'app
 *   n'est pas au premier plan, ou tout de suite via le bandeau.
 */

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferredPrompt: InstallPromptEvent | null = null;
let updateReady = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

export const DESKTOP_DOWNLOAD = 'https://github.com/J0LEAN/Ephicasse/releases/latest/download/Ephicasse-Setup.exe';
export const DESKTOP_DOWNLOAD_MAC = 'https://github.com/J0LEAN/Ephicasse/releases/latest/download/Ephicasse.dmg';

export function isDesktopApp(): boolean {
  return /Electron/i.test(navigator.userAgent);
}

export function isStandalone(): boolean {
  return isDesktopApp() || window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
}

export function isIOS(): boolean {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

async function checkVersion() {
  if (updateReady || import.meta.env.DEV) return;
  try {
    const res = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return;
    const { build } = (await res.json()) as { build?: string };
    if (build && build !== __BUILD_ID__) {
      updateReady = true;
      notify();
      if (document.visibilityState === 'hidden') applyUpdate();
    }
  } catch {
    /* hors ligne : on réessaiera */
  }
}

export function applyUpdate() {
  window.location.reload();
}

export function initAppUpdates() {
  if ('serviceWorker' in navigator && !import.meta.env.DEV) {
    void navigator.serviceWorker.register('./sw.js').catch(() => undefined);
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e as InstallPromptEvent;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    notify();
  });
  void checkVersion();
  setInterval(() => void checkVersion(), 10 * 60 * 1000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && updateReady) applyUpdate();
    if (document.visibilityState === 'visible') void checkVersion();
  });
}

export async function promptInstall(): Promise<boolean> {
  if (!deferredPrompt) return false;
  await deferredPrompt.prompt();
  const { outcome } = await deferredPrompt.userChoice;
  deferredPrompt = null;
  notify();
  return outcome === 'accepted';
}

export function useAppStatus() {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((n) => n + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return { canInstall: !!deferredPrompt, installed: isStandalone(), updateReady };
}
