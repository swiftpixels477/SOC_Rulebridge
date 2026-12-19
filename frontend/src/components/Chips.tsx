import Chip from '@mui/material/Chip';
import type { DeployStatus, RuleKind, RuleStatus, Severity } from '../api/scans';

// Names of the theme's severity tokens (color-sev-<name>-bg and -text).
const SEVERITY_TOKEN: Record<Severity, string> = {
  critical: 'critical',
  high: 'high',
  medium: 'medium',
  low: 'low',
  info: 'minimal',
};

// Token families for the soft tints: color-<family>-bg and color-<family>-text.
type Tone = 'warning' | 'success' | 'error' | 'slate';
const TONE_FAMILY: Record<Tone, string> = {
  warning: 'warning',
  success: 'success',
  error: 'error',
  slate: 'badge-slate',
};

const STATUS: Record<RuleStatus, { tone: Tone; label: string }> = {
  draft: { tone: 'warning', label: 'needs review' },
  saved: { tone: 'success', label: 'approved' },
  duplicate: { tone: 'slate', label: 'already exists' },
};

const DEPLOY: Record<DeployStatus, { tone: Tone; label: string }> = {
  not_deployed: { tone: 'slate', label: 'not shipped' },
  deployed: { tone: 'success', label: 'shipped' },
  failed: { tone: 'error', label: 'ship failed' },
};

// One pill look for every chip: readable size, sentence case, soft tint, no hard outline.
const pill = (background: string, color: string) =>
  ({
    height: 22,
    fontSize: 12,
    fontWeight: 600,
    letterSpacing: 0,
    textTransform: 'none',
    borderRadius: '999px',
    border: 'none',
    backgroundColor: background,
    color,
    '& .MuiChip-label': { padding: '0 10px', letterSpacing: 0, textTransform: 'none' },
    '& .MuiChip-label::first-letter': { textTransform: 'uppercase' },
  }) as const;

// The label always says the value in words, so colour is never the only signal.
export function SeverityChip({ severity }: { severity: Severity }) {
  const name = SEVERITY_TOKEN[severity] ?? SEVERITY_TOKEN.info;
  return (
    <Chip
      size='small'
      label={severity}
      sx={(t) =>
        pill(
          t.palette.crystalline[`color-sev-${name}-bg`],
          t.palette.crystalline[`color-sev-${name}-text`],
        )
      }
    />
  );
}

function ToneChip({ tone, label }: { tone: Tone; label: string }) {
  const family = TONE_FAMILY[tone];
  return (
    <Chip
      size='small'
      label={label}
      sx={(t) =>
        pill(
          t.palette.crystalline[`color-${family}-bg`],
          t.palette.crystalline[`color-${family}-text`],
        )
      }
    />
  );
}

export function StatusChip({ status }: { status: RuleStatus }) {
  const { tone, label } = STATUS[status] ?? STATUS.draft;
  return <ToneChip tone={tone} label={label} />;
}

const KIND: Record<RuleKind, string> = { suricata: 'Suricata', elastic: 'Elastic SIEM' };

export function KindChip({ kind }: { kind: RuleKind }) {
  return <Chip size='small' variant='outlined' label={KIND[kind] ?? kind} />;
}

export function DeployChip({ status }: { status: DeployStatus }) {
  const { tone, label } = DEPLOY[status] ?? DEPLOY.not_deployed;
  return <ToneChip tone={tone} label={label} />;
}
