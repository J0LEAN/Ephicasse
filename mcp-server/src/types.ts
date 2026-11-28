export type TabKind = "board" | "dashboard" | "vault" | "files" | "notes";

export interface ProjectRow {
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

export interface LinkRow {
  id: string;
  project_id: string;
  kind: string;
  label: string;
  url: string;
  email: string | null;
  position: number;
  created_at: string;
}

export interface TabRow {
  id: string;
  project_id: string;
  kind: TabKind;
  title: string;
  position: number;
  config: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface ColumnRow {
  id: string;
  project_id: string;
  tab_id: string;
  title: string;
  position: number;
  created_at: string;
}

export interface CardRow {
  id: string;
  project_id: string;
  tab_id: string;
  column_id: string;
  title: string;
  description: string;
  labels: string[];
  due_date: string | null;
  position: number;
  created_by: "user" | "claude";
  created_at: string;
  updated_at: string;
}

export interface MetricRow {
  id: string;
  project_id: string;
  name: string;
  unit: string;
  format: "number" | "currency" | "percent";
  source: string;
  created_at: string;
}

export interface WidgetRow {
  id: string;
  project_id: string;
  tab_id: string;
  kind: "kpi" | "line" | "bar" | "table" | "note";
  title: string;
  metric_ids: string[];
  config: Record<string, unknown>;
  position: number;
  width: number;
  created_at: string;
}

export interface FileRow {
  id: string;
  project_id: string;
  name: string;
  path: string;
  mime: string;
  size: number;
  source: "user" | "claude";
  description: string;
  created_at: string;
}
