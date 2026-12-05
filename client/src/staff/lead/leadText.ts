import { dateLabel } from '../week';
import type { AlertTarget, SignedAppraisal } from './leadApi';
import type { Draft } from './leadModel';

/** Words and helpers the team lead and admin dialogs share. */

export const ALERT_PRESETS = [
  { label: 'Overdue reminder', text: 'Quick reminder: this is past its due date. Can you update the date or let me know what’s blocking you?' },
  { label: 'Ask for an update', text: 'Could you add a short update to your open tasks today?' },
  { label: 'Self-review reminder', text: 'Friendly reminder that your self-review is due at the end of the cycle.' },
];

export type AlertRequest = {
  /** Who it goes to, in words: "Tolu Adeyemi", "the Operations team", "everyone". */
  toName: string;
  targets: AlertTarget[];
  text?: string;
  /** The page it's about, e.g. the overdue task. */
  link?: string;
};

/** Starting points for a key result, picked from the objective's words. The person edits whichever they pick. */
export function suggestKeyResults(objective: string): string[] {
  const t = objective.toLowerCase();
  if (/onboard|new client/.test(t)) return ['Onboard every new client within 5 days', 'Book a welcome call within 48 hours for 90% of new clients', 'Reach 8/10 average onboarding satisfaction'];
  if (/client|customer|looked after|satisf|support/.test(t)) return ['Reply to every client query within 24 hours', 'Reach a 90% client satisfaction score', 'Hold a check-in with every active client each month'];
  if (/book|close|finance|invoice|vendor|pay|report/.test(t)) return ['Close month-end in 3 working days', 'Pay every vendor within 7 days of invoice', 'Send the monthly report by the 5th of each month'];
  if (/skill|learn|grow|course|train|team/.test(t)) return ['Finish all 8 course modules by 31 March', 'Run a monthly team learning session', 'Every team member has an OKR by the end of January'];
  return ['[Increase / reduce] [measure] from [now] to [target] by the end of the cycle', 'Deliver [specific result] by [date]', 'Reach [number] [thing] each month'];
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

/** Opens the appraisal as a plain page and the print dialog, where "Save as PDF" makes the file. */
export function printAppraisal(draft: Draft, cycle: string, orgName: string, signed: SignedAppraisal | null) {
  const win = window.open('', '_blank', 'width=820,height=900');
  if (!win) return false;
  const metrics = (signed?.scoreBreakdown?.metrics || draft.metrics).map((m) => `<div class="m"><b>${esc(m.value)}</b><span>${esc(m.label)}</span></div>`).join('');
  const list = draft.list.map((l) => `<li>${esc(l)}</li>`).join('');
  win.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(draft.name)} · ${esc(draft.kind)} ${esc(cycle)}</title>
<style>body{font:15px/1.55 Georgia,serif;color:#161B22;max-width:680px;margin:40px auto;padding:0 24px}h1{font-size:28px;margin:0}
.tag{font:600 11px ui-monospace,monospace;letter-spacing:1px;color:#5A6270}.ms{display:flex;gap:12px;margin:20px 0}.m{flex:1;border:1px solid #D9DBD3;border-radius:8px;padding:12px}
.m b{display:block;font:600 22px ui-monospace,monospace}.m span{font-size:12px;color:#5A6270}h2{font:600 11px ui-monospace,monospace;letter-spacing:1px;color:#5A6270;margin-top:24px}
footer{margin-top:32px;font-size:12px;color:#5A6270;border-top:1px solid #D9DBD3;padding-top:10px}</style></head><body>
<p class="tag">${esc(draft.kind.toUpperCase())} · ${esc(cycle)} · ${esc(draft.tag)}</p><h1>${esc(draft.name)}</h1>
<div class="ms">${metrics}</div><p>${esc(signed?.summary || draft.narrative)}</p>
${list ? `<h2>${esc(draft.listTitle)}</h2><ul>${list}</ul>` : ''}
${draft.selfText ? `<h2>IN THEIR OWN WORDS</h2><p><i>“${esc(draft.selfText)}”</i></p>` : ''}
<footer>${esc(orgName)} · ${signed ? `Signed off by ${esc(signed.createdByUser?.name || signed.createdByUser?.email || 'the admin')} on ${esc(dateLabel(signed.createdAt.slice(0, 10)))} ${esc(signed.createdAt.slice(0, 4))}` : 'Draft, not signed off yet'}</footer>
<script>window.onload=function(){window.print()}</script></body></html>`);
  win.document.close();
  return true;
}
