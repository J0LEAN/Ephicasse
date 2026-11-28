import { FolderOpen, Home, Kanban, KeyRound, LayoutDashboard, NotebookPen, Sparkles } from 'lucide-react';
import type { TabKind } from '../lib/types';

export function TabIcon({ kind, size = 16 }: { kind: TabKind | 'overview' | 'claude'; size?: number }) {
  switch (kind) {
    case 'claude':
      return <Sparkles size={size} />;
    case 'overview':
      return <Home size={size} />;
    case 'board':
      return <Kanban size={size} />;
    case 'dashboard':
      return <LayoutDashboard size={size} />;
    case 'vault':
      return <KeyRound size={size} />;
    case 'files':
      return <FolderOpen size={size} />;
    case 'notes':
      return <NotebookPen size={size} />;
  }
}
