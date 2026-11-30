import { useState } from 'react';
import { Download } from 'lucide-react';
import { Modal } from './Modal';
import { isIOS, promptInstall, useAppStatus } from '../lib/appUpdate';

/** Étapes d'installation selon le navigateur, quand il ne propose pas l'installation directe. */
function InstallHelp() {
  const ua = navigator.userAgent;
  const android = /android/i.test(ua);
  const edge = /edg\//i.test(ua);
  const firefox = /firefox|fxios/i.test(ua);
  const safari = /safari/i.test(ua) && !/chrome|crios|edg|android/i.test(ua);

  if (isIOS()) {
    return (
      <ol className="steps">
        <li>Ouvre ce site dans <strong>Safari</strong>.</li>
        <li>Touche <strong>Partager</strong> (carré avec une flèche vers le haut).</li>
        <li>Choisis <strong>Sur l’écran d’accueil</strong>, puis <strong>Ajouter</strong>.</li>
      </ol>
    );
  }
  if (android) {
    return (
      <ol className="steps">
        <li>Ouvre ce site dans <strong>Chrome</strong>.</li>
        <li>Touche le menu <strong>⋮</strong> en haut à droite.</li>
        <li>Choisis <strong>Installer l’application</strong> (ou <em>Ajouter à l’écran d’accueil</em>).</li>
      </ol>
    );
  }
  if (firefox) {
    return <p>Firefox sur ordinateur ne sait pas installer les applications web. Ouvre ce site dans <strong>Chrome</strong> ou <strong>Edge</strong>, puis reclique sur « Installer l’app ».</p>;
  }
  if (safari) {
    return (
      <ol className="steps">
        <li>Dans la barre de menus de Safari : <strong>Fichier → Ajouter au Dock…</strong></li>
        <li>Clique sur <strong>Ajouter</strong>.</li>
      </ol>
    );
  }
  if (edge) {
    return (
      <ol className="steps">
        <li>Clique sur le menu <strong>…</strong> en haut à droite d’Edge.</li>
        <li><strong>Applications → Installer ce site en tant qu’application</strong>.</li>
      </ol>
    );
  }
  return (
    <ol className="steps">
      <li>Regarde à droite de la barre d’adresse de Chrome : clique sur l’icône <strong>Installer</strong> (écran avec une flèche).</li>
      <li>
        Sinon : menu <strong>⋮</strong> → <strong>Caster, enregistrer et partager → Installer la page en tant qu’application</strong>.
      </li>
    </ol>
  );
}

export function InstallButton({ className = 'side-link side-install' }: { className?: string }) {
  const app = useAppStatus();
  const [help, setHelp] = useState(false);
  if (app.installed) return null;
  return (
    <>
      <button
        className={className}
        onClick={async () => {
          if (app.canInstall && (await promptInstall())) return;
          setHelp(true);
        }}
      >
        <Download size={17} /> Installer l’app
      </button>
      {help && (
        <Modal title="Installer Ephicasse" onClose={() => setHelp(false)} size="sm">
          <InstallHelp />
          <p className="muted small">Ephicasse s’ouvre alors comme une app, avec son icône, et se met à jour toute seule.</p>
        </Modal>
      )}
    </>
  );
}
