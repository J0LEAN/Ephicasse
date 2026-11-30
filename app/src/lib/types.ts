// Types partagés — reflètent exactement le schéma SQL (supabase/migrations).

export interface Project {
  id: string;
  user_id: string;
  name: string;
  description: string;
  color: string;
  icon: string;
  position: number;
  archived: boolean;
  created_at: string;
  updated_at: string;
}

export type LinkKind =
  | 'website'
  | 'email'
  | 'facebook'
  | 'instagram'
  | 'x'
  | 'linkedin'
  | 'youtube'
  | 'tiktok'
  | 'playstore'
  | 'appstore'
  | 'github'
  | 'discord'
  | 'drive'
  | 'other'
  | 'claude_session';

export interface ProjectLink {
  id: string;
  user_id: string;
  project_id: string;
  kind: LinkKind;
  label: string;
  url: string;
  email: string | null;
  position: number;
  created_at: string;
}

export type TabKind = 'board' | 'dashboard' | 'vault' | 'files' | 'notes';

export interface ProjectTab {
  id: string;
  user_id: string;
  project_id: string;
  kind: TabKind;
  title: string;
  position: number;
  config: { content?: string; [key: string]: unknown };
  created_at: string;
  updated_at: string;
}

export interface BoardColumn {
  id: string;
  user_id: string;
  project_id: string;
  tab_id: string;
  title: string;
  position: number;
  created_at: string;
}

export interface BoardCard {
  id: string;
  user_id: string;
  project_id: string;
  tab_id: string;
  column_id: string;
  title: string;
  description: string;
  labels: string[];
  due_date: string | null;
  position: number;
  created_by: 'user' | 'claude';
  created_at: string;
  updated_at: string;
}

export type MetricFormat = 'number' | 'currency' | 'percent';

export interface Metric {
  id: string;
  user_id: string;
  project_id: string;
  name: string;
  unit: string;
  format: MetricFormat;
  source: string;
  created_at: string;
}

export interface MetricPoint {
  id: string;
  user_id: string;
  metric_id: string;
  date: string; // YYYY-MM-DD
  value: number;
  created_at: string;
}

export type WidgetKind = 'kpi' | 'line' | 'bar' | 'table' | 'note';

export interface WidgetConfig {
  aggregation?: 'last' | 'sum' | 'avg';
  bucket?: 'day' | 'week' | 'month';
  text?: string;
  [key: string]: unknown;
}

export interface DashboardWidget {
  id: string;
  user_id: string;
  project_id: string;
  tab_id: string;
  kind: WidgetKind;
  title: string;
  metric_ids: string[];
  config: WidgetConfig;
  position: number;
  width: number;
  created_at: string;
}

export interface VaultKey {
  id: string;
  user_id: string;
  salt: string;
  iterations: number;
  check_iv: string;
  check_ct: string;
  created_at: string;
}

export interface VaultEntryRow {
  id: string;
  user_id: string;
  project_id: string;
  iv: string;
  ciphertext: string;
  created_at: string;
  updated_at: string;
}

export interface FileRow {
  id: string;
  user_id: string;
  project_id: string;
  name: string;
  path: string;
  mime: string;
  size: number;
  source: 'user' | 'claude';
  description: string;
  created_at: string;
}

export interface McpToken {
  id: string;
  user_id: string;
  token_hash: string;
  label: string;
  created_at: string;
  last_used_at: string | null;
}

export interface ScheduledPost {
  id: string;
  user_id: string;
  project_id: string;
  file_id: string | null;
  title: string;
  description: string;
  hashtags: string;
  networks: string[];
  overrides: Record<string, string>;
  done: string[];
  scheduled_at: string;
  status: 'planned' | 'published';
  created_by: 'user' | 'claude';
  created_at: string;
  updated_at: string;
}

export interface Tables {
  projects: Project;
  project_links: ProjectLink;
  project_tabs: ProjectTab;
  board_columns: BoardColumn;
  board_cards: BoardCard;
  metrics: Metric;
  metric_points: MetricPoint;
  dashboard_widgets: DashboardWidget;
  vault_keys: VaultKey;
  vault_entries: VaultEntryRow;
  files: FileRow;
  mcp_tokens: McpToken;
  scheduled_posts: ScheduledPost;
}

export type TableName = keyof Tables;
