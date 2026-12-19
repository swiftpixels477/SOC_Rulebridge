import type { RuleCore } from '../api/scans';

/** A quick check while typing, for a message next to the field. The server checks again. */
export function checkDraft(rule: RuleCore, text: string): string {
  const value = text.trim();
  if (!value) return 'The rule is empty.';
  if (rule.kind === 'elastic') {
    let parsed: unknown;
    try {
      parsed = JSON.parse(value);
    } catch {
      return 'An Elastic rule is a JSON object. This is not valid JSON yet.';
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
      return 'An Elastic rule is a JSON object.';
    const id = `rulebridge-${rule.anchor_sid}`;
    if ((parsed as Record<string, unknown>).rule_id !== id) return `"rule_id" must stay ${id}.`;
    return '';
  }
  if (value.includes('\n')) return 'A Suricata rule is one line.';
  if (!value.startsWith('alert ')) return 'Only alert rules are allowed. Start with "alert ".';
  if (!value.endsWith(';)')) return 'The options must end with ";)".';
  const sids = value.match(/(?<![A-Za-z0-9_])sid:\s*\d+\s*;/g) ?? [];
  if (sids.length !== 1 || !sids[0].includes(String(rule.sid)))
    return `The rule must contain sid:${rule.sid}; exactly once.`;
  return '';
}

/** What an edit changes: Suricata options or Elastic lines that were added or removed. */
export function changes(before: string, after: string, kind: RuleCore['kind']) {
  const parts = (text: string) =>
    kind === 'elastic' ? text.split('\n').map((line) => line.trim()) : suricataParts(text);
  const old = parts(before).filter(Boolean);
  const now = parts(after).filter(Boolean);
  return {
    removed: old.filter((part) => !now.includes(part)),
    added: now.filter((part) => !old.includes(part)),
  };
}

function suricataParts(text: string): string[] {
  const match = /^(.*?)\((.*)\)\s*$/.exec(text.trim());
  if (!match) return [text.trim()];
  return [match[1].trim(), ...match[2].split(';').map((part) => part.trim())];
}
