import { useCallback, useEffect, useState } from 'react';
import { Check, CheckCircle2, Copy, ExternalLink, KeyRound, Loader2, Trash2, XCircle } from 'lucide-react';
import { useBackend } from '../lib/hooks';
import { loadConfig } from '../lib/config';
import { formatDate } from '../lib/ops';
import type { McpToken } from '../lib/types';
import { useConfirm } from './Modal';
import { useToast } from './Toast';
import connectorSql from '../../../supabase/migrations/20261129000000_claude_connector.sql?raw';
import functionCode from '../../../supabase/functions/ephicasse-mcp/index.ts?raw';

const FUNCTION_NAME = 'ephicasse-mcp';
const URL_KEY = 'ephicasse.connectorUrl';

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return 'eph_' + btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

function supabaseDashboard(path: string): string {
  const ref = (loadConfig()?.supabaseUrl ?? '').match(/^https:\/\/([a-z0-9]+)\.supabase\.co/i)?.[1];
  return ref ? `https://supabase.com/dashboard/project/${ref}/${path}` : 'https://supabase.com/dashboard';
}

type TestState = { status: 'idle' | 'running' | 'ok' | 'error'; message?: string };

async function testConnector(url: string): Promise<TestState> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'ephicasse-test', version: '1' } },
      }),
    });
    if (res.ok) return { status: 'ok', message: 'Le connecteur répond. Tu peux l’ajouter dans Claude.' };
    const text = await res.text().catch(() => '');
    if (res.status === 404) return { status: 'error', message: `Fonction introuvable : vérifie qu’elle s’appelle exactement « ${FUNCTION_NAME} » et qu’elle est déployée (étape 1b).` };
    if (res.status === 401) return { status: 'error', message: 'Supabase demande une clé : désactive « Verify JWT » dans les réglages de la fonction (étape 1c).' };
    if (res.status === 403) return { status: 'error', message: 'Adresse refusée (révoquée ?). Crée une nouvelle adresse.' };
    if (text.includes('mcp_tokens')) return { status: 'error', message: 'La table des adresses n’existe pas : exécute le script SQL (étape 1a).' };
    return { status: 'error', message: `Erreur ${res.status} : ${text.slice(0, 200)}` };
  } catch {
    return {
      status: 'error',
      message: `Pas de réponse. Vérifie que la fonction « ${FUNCTION_NAME} » est déployée (étape 1b) et que « Verify JWT » est désactivé (étape 1c).`,
    };
  }
}

/** Connecteur Claude en ligne : aucune installation, utilisable sur claude.ai, mobile et Desktop. */
export function ClaudeConnector() {
  const backend = useBackend();
  const toast = useToast();
  const confirm = useConfirm();
  const config = loadConfig();
  const [tokens, setTokens] = useState<McpToken[] | null>(null);
  const [tableMissing, setTableMissing] = useState(false);
  const [url, setUrl] = useState<string>(() => {
    try {
      return localStorage.getItem(URL_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const [copied, setCopied] = useState<string | null>(null);
  const [test, setTest] = useState<TestState>({ status: 'idle' });

  const reload = useCallback(async () => {
    try {
      setTokens(await backend.list('mcp_tokens', {}, { column: 'created_at', ascending: false }));
      setTableMissing(false);
    } catch {
      setTokens([]);
      setTableMissing(true);
    }
  }, [backend]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const copy = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(id);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      toast('Copie impossible — sélectionne le texte à la main.', 'error');
    }
  };

  const CopyBtn = ({ text, id, label = 'Copier' }: { text: string; id: string; label?: string }) => (
    <button className="btn small" onClick={() => void copy(text, id)}>
      {copied === id ? <Check size={13} /> : <Copy size={13} />} {copied === id ? 'Copié' : label}
    </button>
  );

  const createAddress = async () => {
    const token = randomToken();
    try {
      await backend.insert('mcp_tokens', { token_hash: await sha256Hex(token), label: 'Claude', last_used_at: null });
    } catch (e) {
      setTableMissing(true);
      toast(`Impossible de créer l’adresse : exécute d’abord le script SQL (étape 1a). ${(e as Error).message}`, 'error');
      return;
    }
    const full = `${config?.supabaseUrl}/functions/v1/${FUNCTION_NAME}/${token}`;
    setUrl(full);
    setTest({ status: 'idle' });
    try {
      localStorage.setItem(URL_KEY, full);
    } catch {
      /* ignore */
    }
    await reload();
  };

  const revoke = async (t: McpToken) => {
    const ok = await confirm({
      title: 'Révoquer cette adresse ?',
      message: 'Claude n’aura plus accès à Ephicasse par cette adresse. Tu pourras en créer une nouvelle.',
      confirmLabel: 'Révoquer',
      danger: true,
    });
    if (!ok) return;
    await backend.remove('mcp_tokens', t.id);
    if (url && (await sha256Hex(url.split('/').pop() ?? '')) === t.token_hash) {
      setUrl('');
      try {
        localStorage.removeItem(URL_KEY);
      } catch {
        /* ignore */
      }
    }
    await reload();
  };

  if (backend.mode === 'local') {
    return (
      <div className="alert">
        Claude a besoin du <strong>cloud</strong> pour accéder à tes projets : en mode local, les données ne quittent pas ce navigateur.
        Connecte d’abord Supabase (section « Stockage des données »), puis reviens ici.
      </div>
    );
  }

  const ready = !tableMissing && (tokens?.length ?? 0) > 0;

  return (
    <div className="connector">
      <ol className="steps big">
        <li>
          <strong>Préparer ton Supabase</strong> <span className="muted">(une seule fois, 2 minutes)</span>
          <ol className="substeps">
            <li>
              Ouvre le{' '}
              <a href={supabaseDashboard('sql/new')} target="_blank" rel="noopener noreferrer">
                SQL Editor <ExternalLink size={12} />
              </a>
              , colle ce script puis clique sur <em>Run</em>. <CopyBtn text={connectorSql} id="sql" label="Copier le script" />
              {!tableMissing && tokens !== null && <span className="ok-mark"> <CheckCircle2 size={14} /> fait</span>}
            </li>
            <li>
              Ouvre{' '}
              <a href={supabaseDashboard('functions')} target="_blank" rel="noopener noreferrer">
                Edge Functions <ExternalLink size={12} />
              </a>{' '}
              → <em>Deploy a new function</em> → <em>Via Editor</em>. Nomme-la exactement <code>{FUNCTION_NAME}</code>, remplace tout le code
              par celui-ci puis clique sur <em>Deploy</em>. <CopyBtn text={functionCode} id="fn" label="Copier le code" />
            </li>
            <li>
              Dans la fonction déployée, onglet <em>Details</em> (ou <em>Settings</em>) : désactive <em>Verify JWT</em> puis enregistre.
              Claude n’a pas de clé Supabase : c’est ton adresse secrète qui protège l’accès.
            </li>
          </ol>
        </li>
        <li>
          <strong>Créer ton adresse personnelle</strong>
          {url ? (
            <>
              <div className="connector-url">
                <code className="mono">{url}</code>
                <CopyBtn text={url} id="url" />
                <button
                  className="btn small"
                  onClick={async () => {
                    setTest({ status: 'running' });
                    setTest(await testConnector(url));
                  }}
                >
                  {test.status === 'running' ? <Loader2 size={13} className="spin" /> : null} Tester
                </button>
              </div>
              {test.status === 'ok' && (
                <p className="test ok">
                  <CheckCircle2 size={15} /> {test.message}
                </p>
              )}
              {test.status === 'error' && (
                <p className="test err">
                  <XCircle size={15} /> {test.message}
                </p>
              )}
              <small className="muted">Garde cette adresse pour toi : elle donne accès à tes projets (jamais au coffre-fort).</small>
            </>
          ) : (
            <div>
              <button className="btn primary" onClick={() => void createAddress()}>
                <KeyRound size={15} /> Créer mon adresse
              </button>
            </div>
          )}
        </li>
        <li>
          <strong>L’ajouter dans Claude</strong> : sur{' '}
          <a href="https://claude.ai/settings/connectors" target="_blank" rel="noopener noreferrer">
            claude.ai → Paramètres → Connecteurs <ExternalLink size={12} />
          </a>
          , clique sur <em>Ajouter un connecteur personnalisé</em>, nomme-le <strong>Ephicasse</strong> et colle ton adresse. Il fonctionne
          ensuite sur claude.ai, dans l’app mobile et dans Claude Desktop.
        </li>
      </ol>

      {ready && tokens && (
        <div className="token-list">
          <h3>Adresses actives</h3>
          {tokens.map((t) => (
            <div key={t.id} className="token-row">
              <KeyRound size={14} />
              <span>
                Créée le {formatDate(t.created_at)}
                {t.last_used_at ? ` · utilisée le ${formatDate(t.last_used_at)}` : ' · jamais utilisée'}
              </span>
              <span className="spacer" />
              <button className="btn small ghost" onClick={() => void revoke(t)}>
                <Trash2 size={13} /> Révoquer
              </button>
            </div>
          ))}
          <button className="btn small" onClick={() => void createAddress()}>
            Créer une nouvelle adresse
          </button>
        </div>
      )}
    </div>
  );
}
