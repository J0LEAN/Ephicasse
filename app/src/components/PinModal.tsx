import { useState } from 'react';
import { KeyRound } from 'lucide-react';
import { Modal } from './Modal';
import { checkPin, isValidPin, savePin } from '../lib/vaultPin';
import { markPinOk, registerPinFailure } from '../lib/vaultSession';

/**
 * mode "create" : choisir un PIN (après le mot de passe maître).
 * mode "verify" : saisir le PIN pour afficher / copier un secret.
 */
export function PinModal({
  mode,
  cryptoKey,
  userId,
  onDone,
  onCancel,
}: {
  mode: 'create' | 'verify';
  cryptoKey: CryptoKey;
  userId: string;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const digits = (v: string) => v.replace(/\D/g, '').slice(0, 8);

  const submit = async () => {
    setError(null);
    if (mode === 'create') {
      if (!isValidPin(pin)) return setError('Le code doit faire de 4 à 8 chiffres.');
      if (pin !== pin2) return setError('Les deux codes ne correspondent pas.');
      setBusy(true);
      await savePin(cryptoKey, userId, pin);
      markPinOk();
      setBusy(false);
      return onDone();
    }
    setBusy(true);
    const ok = await checkPin(cryptoKey, userId, pin);
    setBusy(false);
    if (ok) {
      markPinOk();
      return onDone();
    }
    const left = registerPinFailure();
    setPin('');
    if (left === 0) return onCancel(); // coffre reverrouillé : mot de passe maître redemandé
    setError(`Code incorrect. ${left} essai${left > 1 ? 's' : ''} restant${left > 1 ? 's' : ''} avant de reverrouiller le coffre.`);
  };

  return (
    <Modal title={mode === 'create' ? 'Choisis ton code PIN' : 'Code PIN'} onClose={onCancel} size="sm">
      <form
        className="form pin-form"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <KeyRound size={28} className="vault-gate-icon" />
        <p className="muted">
          {mode === 'create'
            ? 'Ce code (4 à 8 chiffres) sera demandé pour afficher ou copier un mot de passe, en plus du mot de passe maître. Il est propre à cet appareil.'
            : 'Saisis ton code pour afficher ou copier ce secret.'}
        </p>
        <input
          className="pin-input"
          type="password"
          inputMode="numeric"
          autoComplete="off"
          autoFocus
          value={pin}
          onChange={(e) => setPin(digits(e.target.value))}
          placeholder="••••"
          aria-label="Code PIN"
        />
        {mode === 'create' && (
          <input
            className="pin-input"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            value={pin2}
            onChange={(e) => setPin2(digits(e.target.value))}
            placeholder="Confirmer"
            aria-label="Confirmer le code PIN"
          />
        )}
        {error && <div className="alert alert-error">{error}</div>}
        <button className="btn primary" type="submit" disabled={busy || pin.length < 4}>
          {mode === 'create' ? 'Enregistrer le code' : 'Valider'}
        </button>
      </form>
    </Modal>
  );
}
