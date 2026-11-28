import { passwordStrength } from '../lib/crypto';

const LABELS = ['', 'Faible', 'Moyen', 'Bon', 'Excellent'];

export function PasswordStrength({ password }: { password: string }) {
  const s = passwordStrength(password);
  if (!password) return null;
  return (
    <div className="strength" aria-label={`Robustesse : ${LABELS[s]}`}>
      <div className="strength-bar">
        {[1, 2, 3, 4].map((i) => (
          <span key={i} className={i <= s ? `on s${s}` : ''} />
        ))}
      </div>
      <small className="muted">{LABELS[s]}</small>
    </div>
  );
}
