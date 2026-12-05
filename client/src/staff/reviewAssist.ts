import type { ServerTask } from './taskModel';
import { stateOf } from './taskModel';
import { doneDayOf } from './tracker';
import { dateLabel } from './week';

/** Self-review writing help. It never rewrites the person's words: it offers their record and questions, and checks a draft. */

export const PROMPTS: Array<[string, string]> = [
  ['Proudest moment', 'What I’m proudest of here:'],
  ['What got in the way', 'What got in the way:'],
  ['Next cycle', 'What I’ll do differently next cycle:'],
];

/** "• Title (verified, finished 3 Dec)" for each verified or submitted task. */
export const recordLines = (linked: ServerTask[]) => linked.map((t) => {
  const done = doneDayOf(t);
  return `• ${t.title} (${stateOf(t) === 'verified' ? 'verified' : 'awaiting verification'}${done ? `, finished ${dateLabel(done)}` : ''})`;
});

export const appendText = (current: string, addition: string) => (current.trim() ? `${current.replace(/\s+$/, '')}\n\n` : '') + addition;

export function checkDraft(text: string, linked: ServerTask[]): string[] {
  const out: string[] = [];
  if (text.trim().length < 120) out.push('It’s quite short. An example or two would help your team lead see what you did.');
  if (!/\d/.test(text)) out.push('Consider adding a number: a date, a count or a result.');
  const lower = text.toLowerCase();
  if (linked.length && !linked.some((t) => lower.includes(t.title.toLowerCase().split(/\s+/).slice(0, 2).join(' ')))) {
    out.push('You haven’t mentioned any of your verified tasks. They’re your strongest evidence.');
  }
  if (!/(got in the way|blocker|challenge|difficult|hard|delay)/i.test(text)) out.push('You could say what got in the way, if anything did.');
  return out.length ? out : ['Looks well supported. Nothing to add.'];
}
