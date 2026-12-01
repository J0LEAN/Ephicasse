// Accès au disque du PC, disponible uniquement dans l'app Ephicasse pour ordinateur.
import type { Project } from './types';

export interface LocalEntry {
  name: string;
  /** Chemin relatif au dossier du projet, séparé par des « / ». */
  rel: string;
  dir: boolean;
  size: number;
  mtime: number;
}

interface DesktopApi {
  version: number;
  root(): Promise<string>;
  ensureFolder(folder: string): Promise<boolean>;
  renameFolder(from: string, to: string): Promise<boolean>;
  list(folder: string): Promise<LocalEntry[]>;
  open(rel: string): Promise<string>;
  reveal(rel: string): Promise<boolean>;
  remove(rel: string): Promise<boolean>;
  pickAndImport(folder: string): Promise<number>;
  importPaths(folder: string, paths: string[]): Promise<number>;
  pathForFile(file: File): string;
  download(url: string, folder: string, name: string): Promise<string>;
  fileUrl(rel: string): string;
  onChange(cb: (folder: string) => void): () => void;
}

declare global {
  interface Window {
    ephicasseDesktop?: DesktopApi;
  }
}

export const desktop: DesktopApi | null = typeof window !== 'undefined' ? (window.ephicasseDesktop ?? null) : null;

/** Nom du dossier d'un projet dans Documents/Ephicasse. */
export function projectFolder(p: Pick<Project, 'name'>): string {
  return (
    p.name
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
      .replace(/[. ]+$/, '')
      .trim()
      .slice(0, 100) || 'Projet'
  );
}

/** Sous-dossier où arrivent les créations de Claude. */
export const CLAUDE_SUBFOLDER = 'Claude';
