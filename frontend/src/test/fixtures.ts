import type { ScanState } from '../api/scans';

export const SCAN = {
  id: 3,
  filename: 'results.json',
  created_at: '2026-12-17T10:00:00Z',
  finding_count: 1,
  skipped_count: 0,
  rule_count: 1,
  saved_count: 0,
  duplicate_count: 0,
  state: 'ready' as ScanState,
  stage: '',
  progress_done: 1,
  progress_total: 1,
  notice: '',
  new_count: 1,
  merged_count: 0,
  started_at: null as string | null,
  stage_started_at: null as string | null,
  finished_at: null as string | null,
};

export const SURICATA = {
  id: 1,
  kind: 'suricata',
  source: 'template',
  sid: 1000001,
  anchor_sid: 1000001,
  text: 'alert tcp any any -> 10.0.0.5 3389 (msg:"RuleBridge Open RDP"; sid:1000001; rev:1;)',
  status: 'draft',
  edited: false,
  deploy_status: 'not_deployed',
  deploy_output: '',
  deployed_at: null,
  changed_since_shipped: false,
  duplicate_of: null,
  created_at: '2026-12-17T10:05:00Z',
  saved_at: null,
  saved_by: null,
  events: [],
};

export const ELASTIC = {
  ...SURICATA,
  id: 2,
  kind: 'elastic',
  sid: null,
  text: '{\n  "rule_id": "rulebridge-1000001",\n  "query": "suricata.eve.alert.signature_id:1000001"\n}',
};

export const FINDING = {
  id: 5,
  ref: 'F-1',
  title: 'Open RDP',
  severity: 'high',
  host: '10.0.0.5',
  port: 3389,
  protocol: 'tcp',
  cves: [],
  description: '',
  category: 'authentication',
  ai_summary: 'Remote desktop is exposed to brute force.',
  rules: [] as unknown[],
};

export const ENVIRONMENT = {
  target_host: '192.168.56.20',
  server_host: '192.168.56.10',
  ssh_port: 22,
  ssh_username: 'analyst',
  has_password: true,
  rules_path: '/etc/suricata/rules/rulebridge.rules',
  host_key: '',
};

interface DetailRule {
  kind: string;
  status: string;
}
interface DetailFinding {
  severity: string;
  rules: DetailRule[];
}

/** A scan page reply (one page) with the totals the server would send. */
export function scanDetail(scan: object, findings: object[]) {
  const list = findings as DetailFinding[];
  const rules = list.flatMap((finding) => finding.rules ?? []);
  const severities: Record<string, number> = {};
  for (const finding of list)
    severities[finding.severity] = (severities[finding.severity] ?? 0) + 1;
  const missing = list.filter((finding) => {
    const kinds = new Set((finding.rules ?? []).map((rule) => rule.kind));
    const merged = (finding.rules ?? []).some((rule) => rule.status === 'duplicate');
    return !kinds.has('suricata') || (!kinds.has('elastic') && !merged);
  }).length;
  return {
    scan,
    findings,
    summary: {
      waiting: rules.filter((rule) => rule.status === 'draft').length,
      approved_elastic: rules.filter((rule) => rule.kind === 'elastic' && rule.status === 'saved')
        .length,
      missing,
      severities,
    },
    page: 1,
    pages: 1,
    page_size: 50,
    total: findings.length,
  };
}
