import {
  Apple,
  Facebook,
  Github,
  Globe,
  HardDrive,
  Instagram,
  Link2,
  Linkedin,
  Mail,
  MessageCircle,
  Music2,
  Play,
  Twitter,
  Youtube,
  type LucideIcon,
} from 'lucide-react';
import type { LinkKind, ProjectLink } from './types';

export interface LinkType {
  kind: LinkKind;
  label: string;
  icon: LucideIcon;
  color: string;
  placeholder: string;
}

export const LINK_TYPES: LinkType[] = [
  { kind: 'website', label: 'Site web', icon: Globe, color: '#257de0', placeholder: 'https://monsite.fr' },
  { kind: 'email', label: 'Boîte mail', icon: Mail, color: '#ec4647', placeholder: 'contact@monsite.fr' },
  { kind: 'facebook', label: 'Facebook', icon: Facebook, color: '#1877f2', placeholder: 'https://facebook.com/mapage' },
  { kind: 'instagram', label: 'Instagram', icon: Instagram, color: '#e1306c', placeholder: 'https://instagram.com/moncompte' },
  { kind: 'x', label: 'X / Twitter', icon: Twitter, color: '#191919', placeholder: 'https://x.com/moncompte' },
  { kind: 'linkedin', label: 'LinkedIn', icon: Linkedin, color: '#0a66c2', placeholder: 'https://linkedin.com/company/…' },
  { kind: 'youtube', label: 'YouTube', icon: Youtube, color: '#ff0000', placeholder: 'https://youtube.com/@machaine' },
  { kind: 'tiktok', label: 'TikTok', icon: Music2, color: '#111111', placeholder: 'https://tiktok.com/@moncompte' },
  { kind: 'playstore', label: 'Play Store', icon: Play, color: '#00a173', placeholder: 'https://play.google.com/store/apps/details?id=…' },
  { kind: 'appstore', label: 'App Store', icon: Apple, color: '#444444', placeholder: 'https://apps.apple.com/app/…' },
  { kind: 'github', label: 'GitHub', icon: Github, color: '#24292f', placeholder: 'https://github.com/moi/mon-projet' },
  { kind: 'discord', label: 'Discord', icon: MessageCircle, color: '#5865f2', placeholder: 'https://discord.gg/…' },
  { kind: 'drive', label: 'Drive / Cloud', icon: HardDrive, color: '#f2a600', placeholder: 'https://drive.google.com/…' },
  { kind: 'other', label: 'Autre lien', icon: Link2, color: '#6a4ce2', placeholder: 'https://…' },
];

export function linkType(kind: LinkKind): LinkType {
  return LINK_TYPES.find((t) => t.kind === kind) ?? LINK_TYPES[LINK_TYPES.length - 1];
}

/** Ajoute https:// si l'utilisateur a tapé "monsite.fr". */
export function normalizeUrl(url: string): string {
  const u = url.trim();
  if (!u) return '';
  if (/^[a-z][a-z0-9+.-]*:/i.test(u)) return u;
  return `https://${u}`;
}

/** N'ouvre que des liens web/mail — bloque javascript:, data:, etc. */
export function safeHref(url: string): string | null {
  try {
    const parsed = new URL(normalizeUrl(url));
    return ['http:', 'https:', 'mailto:'].includes(parsed.protocol) ? parsed.href : null;
  } catch {
    return null;
  }
}

/**
 * Où mène une case "Boîte mail" : l'URL du webmail si elle est renseignée,
 * sinon Gmail / Outlook / Yahoo deviné depuis l'adresse, sinon mailto:.
 */
export function emailHref(link: Pick<ProjectLink, 'email' | 'url'>): string | null {
  if (link.url) return safeHref(link.url);
  const email = (link.email ?? '').trim();
  if (!email) return null;
  const domain = email.split('@')[1]?.toLowerCase() ?? '';
  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    return `https://mail.google.com/mail/u/?authuser=${encodeURIComponent(email)}`;
  }
  if (['outlook.com', 'outlook.fr', 'hotmail.com', 'hotmail.fr', 'live.com', 'live.fr'].includes(domain)) {
    return 'https://outlook.live.com/mail/';
  }
  if (domain.startsWith('yahoo.')) return 'https://mail.yahoo.com/';
  if (domain === 'proton.me' || domain === 'protonmail.com') return 'https://mail.proton.me/';
  return `mailto:${email}`;
}

export function linkHref(link: ProjectLink): string | null {
  return link.kind === 'email' ? emailHref(link) : safeHref(link.url);
}

export function linkSubtitle(link: ProjectLink): string {
  if (link.kind === 'email') return link.email ?? '';
  try {
    const u = new URL(normalizeUrl(link.url));
    return (u.hostname.replace(/^www\./, '') + (u.pathname !== '/' ? u.pathname : '')).slice(0, 48);
  } catch {
    return link.url;
  }
}

/** Devine le type d'un lien à partir de l'adresse collée (moins de clics). */
export function detectKind(input: string): LinkKind | null {
  const v = input.trim().toLowerCase();
  if (!v) return null;
  if (/^[^\s/@]+@[^\s/@]+\.[a-z]{2,}$/.test(v) || v.startsWith('mailto:')) return 'email';
  const rules: [RegExp, LinkKind][] = [
    [/(^|\.|\/)(facebook\.com|fb\.com|fb\.me)/, 'facebook'],
    [/instagram\.com/, 'instagram'],
    [/(^|\.|\/)(x\.com|twitter\.com)/, 'x'],
    [/linkedin\.com/, 'linkedin'],
    [/(youtube\.com|youtu\.be)/, 'youtube'],
    [/tiktok\.com/, 'tiktok'],
    [/play\.google\.com/, 'playstore'],
    [/apps\.apple\.com/, 'appstore'],
    [/github\.com/, 'github'],
    [/(discord\.gg|discord\.com)/, 'discord'],
    [/(drive\.google\.com|dropbox\.com|onedrive\.live\.com)/, 'drive'],
    [/(mail\.google\.com|outlook\.live\.com|mail\.)/, 'email'],
  ];
  for (const [re, k] of rules) if (re.test(v)) return k;
  return /\./.test(v) ? 'website' : null;
}
