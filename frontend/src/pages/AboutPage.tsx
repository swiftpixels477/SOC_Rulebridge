import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Typography from '@mui/material/Typography';
import type { ReactNode } from 'react';
import { PageHeader } from '../components/PageHeader';

// Static help text. Keep it in step with what the app does.

const FLOW: { title: string; text: string }[] = [
  {
    title: 'Upload',
    text: 'You drop a results.json of up to 50 MB and 20,000 findings. Every finding is checked against a strict schema; findings that fail are skipped and listed. The file itself is never stored, and the rules are then written in the background.',
  },
  {
    title: 'AI review',
    text: 'The cleaned findings, without host addresses, go to the lab’s AI model. It sees each distinct issue once, however many hosts have it, picks a category and writes a short summary of what an attacker could do.',
  },
  {
    title: 'Two rules per finding',
    text: 'The AI drafts a Suricata rule that detects the attack and an Elastic (KQL) rule that finds its alerts in the SIEM. A draft that fails the safety checks is replaced by a fixed template.',
  },
  {
    title: 'Duplicate check',
    text: 'Every file is scanned. Afterwards, findings that already have rules are merged: crossed out, linked to the original, never shipped twice. If nothing in the file was new, the scan page says “Already scanned”.',
  },
  {
    title: 'Human review',
    text: 'An analyst reads both drafts of each finding, edits them if needed and approves them. Nothing is approved or shipped without an analyst.',
  },
  {
    title: 'Ship and export',
    text: 'Approved Suricata rules go over SSH to the lab’s Suricata server, which tests the file before reloading. Approved Elastic rules are downloaded and imported in Kibana.',
  },
];

const TUTORIALS: { title: string; steps: string[] }[] = [
  {
    title: '1. Set up the environment',
    steps: [
      'Open Environment in the sidebar.',
      'Enter the Suricata server’s IP address, SSH port, username and password.',
      'Keep the default rules path (/etc/suricata/rules/rulebridge.rules) unless your lab uses another file.',
      'Press Save, then Test connection. Accept the host key the first time.',
    ],
  },
  {
    title: '2. Upload a scan',
    steps: [
      'Open Scans and drop a results.json onto the upload area (try scripts/sample-results.json).',
      'Check the finding count shown next to the Start button.',
      'Press View file to read the file as plain text before you press Start.',
      'Nothing is approved or shipped on Start: both rules of every finding wait for your review.',
      'Press Start. The upload is quick; the scan page then shows the progress while the AI and the rules are done in the background. You can leave the page.',
      'For a big scan, use the search box, the severity filter and the page buttons. Totals and Approve all cover the whole scan.',
    ],
  },
  {
    title: '3. Review and approve rules',
    steps: [
      'Open a scan. Each finding shows its AI summary, its Suricata rule and its Elastic rule.',
      'An “AI draft” chip marks a rule the AI wrote. Its history says whether a draft was refused and why.',
      'Press Edit to change a rule; the app checks it again before saving.',
      'Approve and ship sends a Suricata rule to the server. Approve marks an Elastic rule ready for export. Approve all does both for the whole scan.',
      'The Rules page lists every rule from every scan, with filters by kind, scan and status.',
    ],
  },
  {
    title: '4. Send the Elastic rules to the SIEM',
    steps: [
      'Approve the Elastic rules you want on the scan page.',
      'Press Elastic rules to download them as an .ndjson file.',
      'In Kibana open Security, Rules, Import rules, and choose that file.',
      'Each rule matches its Suricata rule by SID (suricata.eve.alert.signature_id), so alerts lead back to the finding.',
    ],
  },
  {
    title: '5. Scan the same network again',
    steps: [
      'Upload the new results.json as usual. If nothing in it is new, the scan page says “Already scanned”, with Open scan to see the original and Delete this copy to keep one scan on the dashboard.',
      'Findings that an earlier scan already covers get their rules crossed out with “Already exists as SID …”, with a link to the original scan.',
      'Only the new rules can be approved and shipped. The notice after Start says how many were merged.',
    ],
  },
  {
    title: '6. Delete an old scan',
    steps: [
      'On the Scans page press the bin icon next to the scan and confirm.',
      'The scan, its findings and its rules are removed. Shipped Suricata rules leave the server the next time any rule ships.',
      'If a later scan merged into one of its rules, that later copy becomes a draft of its own, so nothing is lost.',
    ],
  },
  {
    title: '7. Export the results',
    steps: [
      'Once at least one rule is approved, press Export JSON on the scan page.',
      'The export holds each finding, its approved rules of both kinds, who approved them, and their full history.',
    ],
  },
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Box component='section' sx={{ mb: 4 }}>
      <Typography component='h2' variant='h6' sx={{ mb: 1.5 }}>
        {title}
      </Typography>
      {children}
    </Box>
  );
}

export function AboutPage() {
  return (
    <>
      <PageHeader eyebrow='About' title='About RuleBridge'>
        <Typography color='text.secondary' sx={{ mt: 1, maxWidth: 720 }}>
          What the app is for, how a scan becomes a live detection rule, and step-by-step tutorials.
        </Typography>
      </PageHeader>

      <Section title='Goal'>
        <Typography sx={{ maxWidth: 720 }}>
          RuleBridge turns vulnerability scan results into reviewed detection rules for a student
          SOC lab. Instead of writing a rule by hand for every finding, an analyst uploads the scan,
          reviews the drafts the app proposes, and ships the approved ones to the lab’s Suricata
          server. A person approves every rule before it goes live.
        </Typography>
      </Section>

      <Section title='How it works'>
        <Box
          component='ol'
          sx={{
            listStyle: 'none',
            p: 0,
            m: 0,
            display: 'grid',
            gap: 2,
            gridTemplateColumns: { xs: '1fr', md: 'repeat(auto-fill, minmax(220px, 1fr))' },
          }}
        >
          {FLOW.map((step, index) => (
            <Card component='li' key={step.title}>
              <CardContent>
                <Typography variant='eyebrow'>{`Step ${index + 1}`}</Typography>
                <Typography component='h3' variant='subtitle1' sx={{ fontWeight: 700 }}>
                  {step.title}
                </Typography>
                <Typography variant='body2' color='text.secondary' sx={{ mt: 0.5 }}>
                  {step.text}
                </Typography>
              </CardContent>
            </Card>
          ))}
        </Box>
      </Section>

      <Section title='Tutorials'>
        <Box sx={{ display: 'grid', gap: 2, maxWidth: 820 }}>
          {TUTORIALS.map((tutorial) => (
            <Card key={tutorial.title}>
              <CardContent>
                <Typography component='h3' variant='subtitle1' sx={{ fontWeight: 700 }}>
                  {tutorial.title}
                </Typography>
                <Box component='ol' sx={{ m: 0, mt: 1, pl: 3 }}>
                  {tutorial.steps.map((step) => (
                    <Typography component='li' variant='body2' key={step} sx={{ mb: 0.5 }}>
                      {step}
                    </Typography>
                  ))}
                </Box>
              </CardContent>
            </Card>
          ))}
        </Box>
      </Section>

      <Section title='Safety'>
        <Typography sx={{ maxWidth: 720 }}>
          The uploaded file is treated as untrusted. Rules are detection only (alert, never drop).
          The AI never sees host addresses and cannot put text into a rule. Nothing is shipped
          without an analyst’s approval, and the Suricata server tests every rule file before
          loading it.
        </Typography>
      </Section>
    </>
  );
}
