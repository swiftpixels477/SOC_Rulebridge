import { ApiError, apiDelete, apiGet, apiPatch, apiPost, apiPut } from './client';

export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'info';
/** Suricata rules are shipped to the server; Elastic rules are approved and exported. */
export type RuleKind = 'suricata' | 'elastic';
export type RuleStatus = 'draft' | 'saved' | 'duplicate';
export type DeployStatus = 'not_deployed' | 'deployed' | 'failed';

export interface Scan {
  id: number;
  filename: string;
  created_at: string;
  finding_count: number;
  skipped_count: number;
  rule_count: number;
  saved_count: number;
  /** Rules that an earlier scan already had: merged, never shipped again. */
  duplicate_count: number;
  /** queued and processing: the worker is still writing the rules. */
  state: ScanState;
  /** What the worker is doing now, for example "AI review". */
  stage: string;
  progress_done: number;
  progress_total: number;
  /** For example: the AI was unreachable, so template rules were written. */
  notice: string;
  new_count: number;
  merged_count: number;
  /** When the worker started, when its current step started, and when it was done. */
  started_at: string | null;
  stage_started_at: string | null;
  finished_at: string | null;
}

export type ScanState = 'queued' | 'processing' | 'ready' | 'failed';

/** True while the worker has not finished the scan's rules. */
export const isWorking = (scan: Pick<Scan, 'state'>) =>
  scan.state === 'queued' || scan.state === 'processing';

/** Where the worker is, in words, for a progress bar label. */
export function describeProgress(scan: Scan): string {
  if (scan.state === 'queued') return 'Waiting for the worker to start';
  const stage = scan.stage || 'Starting';
  if (scan.progress_total === 0) return stage;
  // The AI steps count distinct issues; writing the rules counts findings.
  const unit = scan.stage === 'Writing rules' ? 'findings' : 'issues';
  return `${stage}: ${scan.progress_done.toLocaleString()} of ${scan.progress_total.toLocaleString()} ${unit}`;
}

/** "45 s", "2 min 05 s", "1 h 03 min". */
export function formatDuration(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h} h ${String(m).padStart(2, '0')} min`;
  if (m > 0) return `${m} min ${String(s).padStart(2, '0')} s`;
  return `${s} s`;
}

/** Time left in the current step, from how fast it went so far, or null before it can tell. */
export function timeLeft(scan: Scan, now: number): number | null {
  if (scan.state !== 'processing' || !scan.stage_started_at) return null;
  const { progress_done: done, progress_total: total } = scan;
  if (done <= 0 || total <= done) return null;
  const spent = now - Date.parse(scan.stage_started_at);
  return (spent / done) * (total - done);
}

/** Percent done of the current stage, or null when it cannot be told. */
export function progressPercent(scan: Scan): number | null {
  if (scan.state !== 'processing' || scan.progress_total === 0) return null;
  return Math.min(100, Math.round((scan.progress_done / scan.progress_total) * 100));
}

export interface SkippedFinding {
  index: number;
  reason: string;
}

export interface UploadResult {
  scan: Scan;
  skipped: SkippedFinding[];
  new_rules: number;
  merged_rules: number;
  /** The earlier scan that already held every finding of this file, or null. */
  already_scanned: ExistingScan | null;
}

/** The earlier scan that already holds every finding of an uploaded file. */
export interface ExistingScan {
  id: number;
  filename: string;
  created_at: string;
  finding_count: number;
}

export interface RuleEvent {
  action: string;
  ok: boolean;
  detail: string;
  user: string | null;
  created_at: string;
}

/** The rule a duplicate repeats. */
export interface Original {
  id: number;
  sid: number | null;
  scan_id: number;
  scan_filename: string;
}

export interface RuleCore {
  id: number;
  kind: RuleKind;
  /** Who wrote the first draft. AI drafts passed the safety checks but still need review. */
  source: 'template' | 'ai';
  /** Null for a duplicate: it never ships, so it has no number of its own. */
  sid: number | null;
  /** The Suricata sid this rule belongs to (its own, or its Elastic pair's). */
  anchor_sid: number | null;
  text: string;
  status: RuleStatus;
  edited: boolean;
  deploy_status: DeployStatus;
  deploy_output: string;
  deployed_at: string | null;
  changed_since_shipped: boolean;
  duplicate_of: Original | null;
  created_at: string;
  saved_at: string | null;
  saved_by: string | null;
  events: RuleEvent[];
}

export interface Finding {
  id: number;
  ref: string;
  title: string;
  severity: Severity;
  host: string;
  port: number | null;
  protocol: string;
  cves: string[];
  description: string;
  category: string;
  ai_summary: string;
}

export interface FindingDetail extends Finding {
  rules: RuleCore[];
}

/** Totals for the whole scan, whatever page or filter is shown. */
export interface ScanSummary {
  waiting: number;
  approved_elastic: number;
  /** Findings missing a rule, for example from before Elastic rules existed. */
  missing: number;
  severities: Partial<Record<Severity, number>>;
}

/** One page of a scan's findings. */
export interface ScanDetail {
  scan: Scan;
  summary: ScanSummary;
  findings: FindingDetail[];
  page: number;
  pages: number;
  page_size: number;
  /** Findings that match the filter, on all pages. */
  total: number;
}

export type FindingShow = 'waiting' | 'approved' | 'duplicate';

export interface FindingQuery {
  page?: number;
  severity?: Severity | '';
  show?: FindingShow | '';
  q?: string;
}

export interface Rule extends RuleCore {
  scan_id: number;
  scan_filename: string;
  finding: Finding;
}

export interface RuleCounts {
  total: number;
  draft: number;
  saved: number;
  duplicate: number;
  deployed: number;
}

export interface RulesResponse {
  counts: RuleCounts;
  results: Rule[];
}

export interface ShipResult {
  ok: boolean;
  output: string;
  /** Suricata rules installed on the server. */
  shipped: number;
  /** Elastic rules approved for the export. */
  approved: number;
}

export interface Environment {
  target_host: string;
  server_host: string;
  ssh_port: number;
  ssh_username: string;
  has_password: boolean;
  rules_path: string;
  host_key: string;
}

export interface EnvironmentInput {
  target_host: string;
  server_host: string;
  ssh_port: number;
  ssh_username: string;
  ssh_password?: string;
  rules_path: string;
  forget_host_key: boolean;
  clear_password: boolean;
}

export interface ConnectionResult {
  user: string;
  sudo: boolean;
  suricata: string;
  host_key: string;
}

export const fetchScans = () => apiGet<Scan[]>('/scans/api/scans/');

export function fetchScan(id: string, query: FindingQuery = {}) {
  const params = new URLSearchParams();
  if (query.page && query.page > 1) params.set('page', String(query.page));
  if (query.severity) params.set('severity', query.severity);
  if (query.show) params.set('show', query.show);
  if (query.q?.trim()) params.set('q', query.q.trim());
  const search = params.toString();
  return apiGet<ScanDetail>(`/scans/api/scans/${id}/${search ? `?${search}` : ''}`);
}

/** Stores the scan and writes its rules. Nothing is approved or shipped: every rule waits for review. */
export const uploadScan = (filename: string, results: unknown) =>
  apiPost<UploadResult>('/scans/api/scans/', { filename, results });

/** Deletes a scan with its findings and rules. */
export const deleteScan = (id: number) => apiDelete<void>(`/scans/api/scans/${id}/`);

/** Queues a failed scan again. */
export const retryScan = (id: string) => apiPost<Scan>(`/scans/api/scans/${id}/retry/`);

export const fetchExport = (id: string) => apiGet<unknown>(`/scans/api/scans/${id}/export/`);

/** Writes the rules a scan's findings are missing (e.g. Elastic rules of older scans). */
export const createMissingRules = (id: string) =>
  apiPost<{ new_rules: number; merged_rules: number }>(`/scans/api/scans/${id}/rules/`);

/** Approves and ships every rule of the scan that still waits for review. */
export const shipScan = (id: string) => apiPost<ShipResult>(`/scans/api/scans/${id}/ship/`);

export function fetchRules(filters: { scan?: string; status?: string; kind?: string }) {
  const params = new URLSearchParams();
  if (filters.scan) params.set('scan', filters.scan);
  if (filters.kind) params.set('kind', filters.kind);
  if (filters.status) params.set('status', filters.status);
  const query = params.toString();
  return apiGet<RulesResponse>('/scans/api/rules/' + (query ? '?' + query : ''));
}

export const editRule = (id: number, text: string) =>
  apiPatch<RuleCore>(`/scans/api/rules/${id}/`, { text });

/** Approves one rule and ships it to the Suricata server. */
export const shipRule = (id: number) => apiPost<ShipResult>(`/scans/api/rules/${id}/ship/`);

/** Approves and ships every rule, in every scan, that still waits for review. */
export const shipAllRules = () => apiPost<ShipResult>('/scans/api/rules/ship/');

export const fetchEnvironment = () => apiGet<Environment>('/scans/api/environment/');

export const saveEnvironment = (input: EnvironmentInput) =>
  apiPut<Environment>('/scans/api/environment/', input);

export const checkEnvironment = () => apiPost<ConnectionResult>('/scans/api/environment/check/');

/** The server's own message when it sent one, otherwise the fallback. */
export function describeError(error: unknown, fallback: string): string {
  if (error instanceof ApiError && error.body && typeof error.body === 'object') {
    const body = error.body as Record<string, unknown>;
    if (typeof body.detail === 'string') return body.detail;
    // Field errors from the form checks: { server_host: ['...'] }.
    const messages = Object.values(body)
      .flatMap((value) => (Array.isArray(value) ? value : [value]))
      .filter((value): value is string => typeof value === 'string');
    if (messages.length > 0) return messages.join(' ');
  }
  return fallback;
}

/** What a ship or approve did, in one sentence. */
export function describeShip(result: ShipResult): string {
  const parts = [];
  if (result.shipped)
    parts.push(
      `shipped ${result.shipped} Suricata rule${result.shipped === 1 ? '' : 's'} to the Suricata server`,
    );
  if (result.approved)
    parts.push(
      `approved ${result.approved} Elastic rule${result.approved === 1 ? '' : 's'} for the SIEM export`,
    );
  if (parts.length === 0) return 'Nothing changed.';
  const text = parts.join(' and ');
  return text.charAt(0).toUpperCase() + text.slice(1) + '.';
}

/** How a rule is named in labels: "rule 1000001" (Suricata), "Elastic rule 1000001". */
export function ruleLabel(rule: RuleCore): string {
  const number = rule.anchor_sid ?? `copy ${rule.id}`;
  return rule.kind === 'elastic' ? `Elastic rule ${number}` : `rule ${number}`;
}
