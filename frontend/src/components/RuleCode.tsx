import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import Tooltip from '@mui/material/Tooltip';
import { useState } from 'react';
import type { RuleKind } from '../api/scans';
import { CircleCheckIcon, CopyIcon } from './icons';

// Colour-codes rule text for reading. It is still plain text: every part is a text node,
// nothing is parsed as HTML. Colours come from theme tokens.

type Part = 'action' | 'proto' | 'arrow' | 'key' | 'string' | 'number' | 'punct' | 'plain';

const TOKEN: Record<Part, string | null> = {
  action: 'color-badge-purple-text',
  proto: 'color-badge-indigo-text',
  arrow: 'color-text-muted',
  key: 'color-brand-teal',
  string: 'color-success-text',
  number: 'color-warning-text',
  punct: 'color-text-muted',
  plain: null,
};

const SURICATA_RE =
  /("(?:[^"\\]|\\.)*")|(\b(?:alert|drop|pass|reject)\b)|(\b(?:tcp|udp|icmp|ip|http|tls|dns)\b)|(->|<>)|([a-z_][\w.-]*)(?=:|;)|(\b\d+\b)|([();:,])/g;
const JSON_RE =
  /("(?:[^"\\]|\\.)*")(\s*:)?|(\b-?\d+(?:\.\d+)?\b)|(\btrue\b|\bfalse\b|\bnull\b)|([{}[\],:])/g;

function tokenize(text: string, kind: RuleKind): { text: string; part: Part }[] {
  const out: { text: string; part: Part }[] = [];
  const re = new RegExp(kind === 'elastic' ? JSON_RE : SURICATA_RE);
  let last = 0;
  for (const match of text.matchAll(re)) {
    const index = match.index ?? 0;
    if (index > last) out.push({ text: text.slice(last, index), part: 'plain' });
    let part: Part;
    if (kind === 'elastic') {
      if (match[1]) part = match[2] ? 'key' : 'string';
      else if (match[3]) part = 'number';
      else if (match[4]) part = 'action';
      else part = 'punct';
    } else if (match[1]) part = 'string';
    else if (match[2]) part = 'action';
    else if (match[3]) part = 'proto';
    else if (match[4]) part = 'arrow';
    else if (match[5]) part = 'key';
    else if (match[6]) part = 'number';
    else part = 'punct';
    out.push({ text: match[0], part });
    last = index + match[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), part: 'plain' });
  return out;
}

/** Rule text, colour-coded, with a copy button. struck: a rule that already exists. */
export function RuleCode({
  text,
  kind,
  label,
  struck = false,
  plain = false,
}: {
  text: string;
  kind: RuleKind;
  label: string;
  struck?: boolean;
  /** No colours: for text that is not a rule, such as a host key. */
  plain?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };
  return (
    <Box sx={{ position: 'relative' }}>
      <Box
        component='pre'
        tabIndex={0}
        aria-label={label}
        sx={(t) => ({
          m: 0,
          p: 2,
          pr: 6,
          borderRadius: 1,
          overflowX: 'auto',
          whiteSpace: kind === 'elastic' && !plain ? 'pre' : 'pre-wrap',
          wordBreak: plain ? 'break-all' : 'break-word',
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
          fontSize: 13,
          lineHeight: 1.6,
          border: `1px solid ${t.palette.divider}`,
          backgroundColor: t.palette.action.hover,
          ...(struck && { textDecoration: 'line-through', color: t.palette.text.secondary }),
        })}
      >
        {struck || plain
          ? text
          : tokenize(text, kind).map((token, index) => {
              const color = TOKEN[token.part];
              return color ? (
                <Box
                  component='span'
                  key={index}
                  sx={(t) => ({
                    color: t.palette.crystalline[color],
                    fontWeight: token.part === 'action' ? 700 : undefined,
                  })}
                >
                  {token.text}
                </Box>
              ) : (
                token.text
              );
            })}
      </Box>
      <Tooltip title={copied ? 'Copied' : 'Copy'}>
        <IconButton
          size='small'
          onClick={copy}
          aria-label={copied ? `Copied ${label}` : `Copy ${label}`}
          sx={{
            position: 'absolute',
            top: 6,
            right: 6,
            '& svg': { width: 16, height: 16 },
            '@media (pointer: coarse)': { minHeight: 44, minWidth: 44 },
          }}
        >
          {copied ? <CircleCheckIcon /> : <CopyIcon />}
        </IconButton>
      </Tooltip>
    </Box>
  );
}
