import { addDays } from './week';
import { dateLabel } from './week';

/**
 * The task form's helpers: "Fill in the form for me" and "Write it for me". They work on the words the
 * person typed, in the browser, with plain rules (no AI service): they spot dates, people, status, priority
 * and the key result, and write a first-person description the person then checks.
 */

export type FormStatus = '' | 'todo' | 'progress' | 'done';
export type Person = { id: string; name: string };
export type KrOption = { id: string; title: string; goal: string };

export const STARTERS = [
  { label: 'Client meeting', text: 'Met [client] [yesterday / today] with [teammate] to [purpose]. [Outcome].' },
  { label: 'Report or document', text: 'Drafting the [document] for [who] by [next week]. It should [purpose].' },
  { label: 'Training attended', text: 'Attended the [course] training [yesterday] and finished [module].' },
  { label: 'Weekly routine', text: 'Reconciled vendor invoices for last week. [Anything unusual].' },
];

/** Words for when, the days from today, and whether they mean the work is already done. */
const WHEN: Array<[string, number, boolean | null]> = [
  ['yesterday', -1, true], ['last week', -7, true], ['on monday', -4, true], ['today', 0, null], ['tomorrow', 1, false], ['next week', 7, false],
];

const stripWhen = (text: string) => WHEN.reduce((t, [word]) => t.replace(new RegExp(`\\s*(?:\\b(?:by|from|until)\\s+)?${word}`, 'i'), ''), text);
const stripPeople = (text: string) => text.replace(/\s+with\s+[A-Z][a-z]+(\s+[A-Z][a-z]+)?/, '');
const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

export function cleanTitle(text: string): string {
  let t = (text.split(/[.!?]/)[0] || '').replace(/\[[^\]]*\]/g, '').trim();
  t = stripPeople(stripWhen(t)).replace(/^I\s+/, '').replace(/\s+/g, ' ').trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : '';
}

type DescInput = { helperName: string; status: FormStatus; date: string; kr: KrOption | undefined };

const whenText = (o: DescInput) => (o.date ? (o.status === 'done' ? ` on ${dateLabel(o.date)}` : ` by ${dateLabel(o.date)}`) : '');

function tailLines(o: DescInput): string[] {
  const lines: string[] = [];
  if (o.helperName) lines.push(`${firstName(o.helperName)} supported me on this.`);
  if (o.kr) lines.push(`This contributes to the key result “${o.kr.title}”, part of “${o.kr.goal}”.`);
  if (o.status !== 'done') lines.push('I’ll consider it done when [describe what finished looks like].');
  return lines;
}

export function buildDescription(quick: string, o: DescInput): string {
  const parts = quick.split(/(?<=[.!?])\s+/).map((x) => x.trim()).filter(Boolean);
  let core = (parts[0] || '').replace(/[.!?]$/, '').replace(/\[[^\]]*\]/g, '').trim();
  core = stripPeople(stripWhen(core)).replace(/^I\s+/, '').replace(/\s+/g, ' ').trim();
  if (!core) return '';
  let lead = core.charAt(0).toLowerCase() + core.slice(1);
  lead = /^\w+ing\b/.test(lead) ? `I’m ${lead}` : `I ${lead}`;
  const lines = [`${lead}${whenText(o)}.`];
  const rest = parts.slice(1).join(' ').replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim();
  if (rest) lines.push(`${o.status === 'done' ? 'What came out of it: ' : 'More detail: '}${rest}`);
  else if (o.status === 'done') lines.push('What came out of it: [the result, decision or next step]');
  return lines.concat(tailLines(o)).join('\n');
}

/** Words of a key result and its goal that are long enough to mean something. */
const keywords = (kr: KrOption) => `${kr.title} ${kr.goal}`.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 4);

export type Filled = {
  title: string; desc: string; status: FormStatus; date: string; priority: 'High' | 'Medium' | 'Low'; helperId: string; krId: string;
  suggested: Record<'title' | 'desc' | 'status' | 'date' | 'priority' | 'helper' | 'kr', boolean>;
};

export function smartFill(quick: string, ctx: { today: string; people: Person[]; keyResults: KrOption[] }): Filled | null {
  const text = quick.toLowerCase();
  if (!quick.trim()) return null;
  let date = '';
  let when: boolean | null = null;
  for (const [word, days, done] of WHEN) {
    if (text.includes(word)) {
      date = addDays(ctx.today, days);
      when = done;
      break;
    }
  }
  const past = /\b(met|finished|completed|sent|attended|held|wrote|reconciled|submitted|delivered|called|presented|reviewed|did|paid)\b/.test(text);
  const doing = /\b(working on|started|drafting|ongoing)\b/.test(text);
  const status: FormStatus = past || when === true ? 'done' : doing ? 'progress' : 'todo';
  if (status === 'done' && !date) date = ctx.today;
  // A finished day can't be in the future.
  if (status === 'done' && date > ctx.today) date = ctx.today;
  const helper = ctx.people.find((p) => text.includes(firstName(p.name).toLowerCase()));
  let best: KrOption | undefined;
  let bestScore = 0;
  for (const kr of ctx.keyResults) {
    const score = keywords(kr).filter((w) => text.includes(w)).length;
    if (score > bestScore) {
      best = kr;
      bestScore = score;
    }
  }
  const priority = /urgent|asap|critical/.test(text) ? 'High' : /whenever|minor/.test(text) ? 'Low' : 'Medium';
  const title = cleanTitle(quick);
  const desc = buildDescription(quick, { helperName: helper?.name || '', status, date, kr: best });
  return {
    title, desc, status, date, priority, helperId: helper?.id || '', krId: best?.id || '',
    suggested: { title: Boolean(title), desc: Boolean(desc), status: true, date: Boolean(date), priority: true, helper: Boolean(helper), kr: Boolean(best) },
  };
}

/** "Write it for me": from the words typed at the top, or else from the title. Null when there's nothing to go on. */
export function writeDescription(f: { quick: string; title: string; status: FormStatus; date: string; helperName: string; kr: KrOption | undefined }): string | null {
  const o = { helperName: f.helperName, status: f.status, date: f.date, kr: f.kr };
  if (f.quick.trim()) return buildDescription(f.quick, o) || null;
  const t = f.title.trim().replace(/\.$/, '');
  if (!t) return null;
  const lead = f.status === 'done'
    ? `I completed this task: ${t}${whenText(o)}.`
    : `I need to ${t.charAt(0).toLowerCase()}${t.slice(1)}${whenText(o)}.`;
  const mid = f.status === 'done' ? 'What came out of it: [the result, decision or next step]' : 'It matters because [who it’s for, or which goal it serves].';
  return [lead, mid, ...tailLines(o)].join('\n');
}

/** The person's own templates, kept on this device. Only they see them. */
export type Template = { id: string; label: string; title: string; desc: string; priority: 'High' | 'Medium' | 'Low'; helperId: string; krId: string };

const templateKey = (userId: string) => `apraizal.templates.${userId}`;

export function loadTemplates(userId: string): Template[] {
  try {
    const raw = JSON.parse(localStorage.getItem(templateKey(userId)) || '[]');
    return Array.isArray(raw) ? raw.filter((t) => t && typeof t.label === 'string') : [];
  } catch {
    return [];
  }
}

export function saveTemplates(userId: string, templates: Template[]) {
  try {
    localStorage.setItem(templateKey(userId), JSON.stringify(templates.slice(0, 20)));
  } catch {
    // Private mode or full storage: the template lasts until the page closes.
  }
}
