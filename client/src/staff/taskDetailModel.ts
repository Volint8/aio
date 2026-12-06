import { firstNameOf } from './format';
import type { StaffOrg } from './staffContext';
import { dateLabel, dayLabel } from './week';

/** Pieces of the task page that need working out: who reviews it, what the activity lines say, where evidence opens. */

type Member = NonNullable<StaffOrg['members']>[number] & {
  primaryTeamId?: string | null;
  teamMemberships?: Array<{ teamId: string }>;
  teams?: Array<{ id: string }>;
};

export const teamIdsOf = (member: Member | undefined): Set<string> => {
  const ids = new Set<string>();
  if (!member) return ids;
  if (member.primaryTeamId) ids.add(member.primaryTeamId);
  for (const t of member.teamMemberships || []) if (t?.teamId) ids.add(t.teamId);
  for (const t of member.teams || []) if (t?.id) ids.add(t.id);
  return ids;
};

const membersOf = (org: StaffOrg | null | undefined) => (org?.members || []) as Member[];
const shareTeam = (a: Set<string>, b: Set<string>) => [...a].some((id) => b.has(id));

export const nameOf = (org: StaffOrg | null | undefined, userId: string | null | undefined) => {
  if (!userId) return '';
  const member = membersOf(org).find((m) => m.userId === userId);
  return member?.user?.name || member?.user?.email || '';
};

/** Team leads of the person's teams: the people who review their work. */
export function teamLeadsOf(org: StaffOrg | null | undefined, userId: string | null | undefined) {
  const members = membersOf(org);
  const mine = teamIdsOf(members.find((m) => m.userId === userId));
  if (mine.size === 0) return [];
  return members
    .filter((m) => m.role === 'TEAM_LEAD' && m.userId !== userId && shareTeam(mine, teamIdsOf(m)))
    .map((m) => ({ id: m.userId, name: m.user?.name || m.user?.email || 'Your team lead' }));
}

/** People who can help on a task: teammates and team leads (the API refuses anyone else for a member). */
export function helpersFor(org: StaffOrg | null | undefined, userId: string | null | undefined) {
  const members = membersOf(org);
  const mine = teamIdsOf(members.find((m) => m.userId === userId));
  if (mine.size === 0) return [];
  return members
    .filter((m) => m.userId !== userId && (m.role === 'MEMBER' || m.role === 'TEAM_LEAD') && shareTeam(mine, teamIdsOf(m)))
    .map((m) => ({ id: m.userId, name: m.user?.name || m.user?.email || 'Teammate' }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Who verifies the person's work, for sentences: "Chinedu Eze", "your team lead" (several), or "your admin" (none). */
export function reviewerName(org: StaffOrg | null | undefined, assigneeId: string | null | undefined) {
  // A team lead's own work is verified by the admin, like the work of anyone without a lead.
  const role = membersOf(org).find((m) => m.userId === assigneeId)?.role;
  if (role && role !== 'MEMBER') return 'your admin';
  const leads = teamLeadsOf(org, assigneeId);
  if (leads.length === 1) return leads[0].name;
  return leads.length > 1 ? 'your team lead' : 'your admin';
}

/** The names of the person's teams, primary team first. */
export function teamNamesOf(org: StaffOrg | null | undefined, userId: string | null | undefined): string[] {
  type Named = { primaryTeam?: { name?: string } | null; teams?: Array<{ id: string; name?: string }> };
  const member = membersOf(org).find((m) => m.userId === userId) as (Omit<Member, 'teams'> & Named) | undefined;
  if (!member) return [];
  const names = [member.primaryTeam?.name, ...(member.teams || []).map((t) => t.name)].filter((n): n is string => Boolean(n));
  return [...new Set(names)];
}

/** Mentions are stored as @[Name](user:id); people should just see @Name. */
export const plainComment = (text: string) => text.replace(/@\[([^\]]+)\]\(user:[^)]+\)/g, '@$1');

export type ActivityEntry = {
  id: string;
  action: string;
  description?: string | null;
  metadata?: Record<string, unknown> | null;
  createdAt: string;
  user?: { id: string; name: string | null; email: string } | null;
};

export type TaskComment = { id: string; content: string; createdAt: string; user?: { id: string; name: string | null; email: string } | null };

const STATUS_WORDS: Record<string, string> = {
  CREATED: 'moved this back to To do',
  TODO: 'moved this back to To do',
  ON_HOLD: 'put this on hold',
  IN_REVIEW: 'marked this done',
  COMPLETED: 'marked this done',
  DONE: 'marked this done',
  CANCELLED: 'cancelled this task',
};

const PRIORITY_WORDS: Record<string, string> = { LOW: 'Low', MEDIUM: 'Medium', HIGH: 'High' };

const meta = (entry: ActivityEntry, key: string) => {
  const value = entry.metadata?.[key];
  return typeof value === 'string' ? value : null;
};

/**
 * One line of the activity list in plain words, e.g. "You started this task".
 * Returns null for entries not worth showing (a deleted comment, or a comment that no longer exists).
 */
export function activityLine(
  entry: ActivityEntry,
  context: { me: string | null | undefined; assigneeId?: string | null; comments: TaskComment[] },
): { text: string; quote?: string } | null {
  const who = entry.user?.id && entry.user.id === context.me ? 'You' : firstNameOf(entry.user?.name, entry.user?.email) || 'Someone';
  const description = entry.description || '';
  switch (entry.action) {
    case 'TASK_CREATED': {
      if (description.startsWith('Logged after the fact')) return { text: `${who} logged this after the fact` };
      const from = /^Duplicated from “(.*)”$/.exec(description);
      if (from) return { text: `${who} made this from “${from[1]}”` };
      if (entry.user?.id && context.assigneeId && entry.user.id !== context.assigneeId) return { text: `${who} created and assigned this task` };
      return { text: `${who} created this task` };
    }
    case 'STATUS_CHANGED': {
      const next = meta(entry, 'newStatus');
      const old = meta(entry, 'oldStatus');
      if (next === 'IN_PROGRESS') {
        if (old === 'ON_HOLD') return { text: `${who} resumed this task` };
        if (old === 'IN_REVIEW' || old === 'COMPLETED' || old === 'DONE') return { text: `${who} withdrew the submission` };
        return { text: `${who} started this task` };
      }
      if (next && STATUS_WORDS[next]) return { text: `${who} ${STATUS_WORDS[next]}` };
      return { text: `${who}: ${description}` };
    }
    case 'TASK_UPDATED': {
      const approval = meta(entry, 'newApprovalStatus');
      const notes = meta(entry, 'approvalNotes');
      if (approval === 'APPROVED') return { text: `${who} verified this task`, quote: notes || undefined };
      if (approval === 'REJECTED') return { text: `${who} returned this`, quote: notes || undefined };
      if ('newDueDate' in (entry.metadata || {})) {
        const due = meta(entry, 'newDueDate');
        return { text: due ? `${who} moved the due day to ${dayLabel(due.slice(0, 10))}` : `${who} cleared the due day` };
      }
      const priority = meta(entry, 'newPriority');
      if (priority) return { text: `${who} set the priority to ${PRIORITY_WORDS[priority] || priority}` };
      if (meta(entry, 'field') === 'title') return { text: `${who} renamed this task` };
      if (meta(entry, 'field') === 'description') return { text: `${who} edited the details` };
      return { text: `${who}: ${description}` };
    }
    case 'COMMENT_ADDED': {
      const comment = context.comments.find((c) => c.id === meta(entry, 'commentId'));
      if (!comment) return null;
      return { text: `${who} commented`, quote: plainComment(comment.content) };
    }
    case 'COMMENT_DELETED':
      return null;
    case 'ATTACHMENT_ADDED': {
      const name = meta(entry, 'fileName');
      return { text: name ? `${who} added evidence: ${name}` : `${who} added evidence` };
    }
    case 'ATTACHMENT_DELETED':
      return { text: `${who} removed evidence` };
    case 'SUBMISSION_CREATED':
      return { text: `${who} submitted this for review` };
    case 'SUBMISSION_REVIEWED': {
      const status = meta(entry, 'status');
      if (status === 'APPROVED') return { text: `${who} verified this task` };
      if (status === 'REJECTED') return { text: `${who} returned this` };
      return { text: `${who} reviewed this` };
    }
    case 'ASSIGNEE_CHANGED':
      return { text: `${who} reassigned this task` };
    case 'SUPPORTER_CHANGED':
      return { text: `${who} changed who's helping` };
    default:
      return description ? { text: `${who}: ${description}` } : null;
  }
}

/** "2 Dec" for a timestamp, in the person's own time zone. */
export const shortDate = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const local = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return dateLabel(local);
};

export type Attachment = {
  id: string;
  type?: string | null;
  fileName?: string | null;
  filePath?: string | null;
  fileType?: string | null;
  url?: string | null;
  createdAt?: string;
};

/**
 * Where a piece of evidence opens. Uploaded files are served from /uploads by the API; links open only if they are
 * ordinary web addresses, so an old link saved before the API checked them can never run script.
 */
export function evidenceHref(attachment: Attachment, apiBase: string): string | null {
  if ((attachment.type || '').toUpperCase() === 'LINK' || (!attachment.filePath && attachment.url)) {
    const url = (attachment.url || '').trim();
    return /^https?:\/\//i.test(url) ? url : null;
  }
  const file = (attachment.filePath || '').split(/[\\/]/).pop();
  if (!file) return null;
  return `${apiBase.replace(/\/+$/, '')}/uploads/${encodeURIComponent(file)}`;
}

export const evidenceName = (attachment: Attachment) => {
  if (attachment.fileName) return attachment.fileName;
  if (attachment.url) {
    try {
      const url = new URL(attachment.url);
      return url.hostname + (url.pathname === '/' ? '' : url.pathname);
    } catch {
      return attachment.url;
    }
  }
  return 'File';
};

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const UPLOAD_ACCEPT = '.pdf,.doc,.docx,.txt,image/*';
const UPLOAD_TYPES = /^(image\/|application\/pdf$|application\/msword$|application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document$|text\/plain$)/;

/** Checks a file before uploading, with the same rules as the API. */
export function uploadProblem(file: { size: number; type: string; name: string }): string | null {
  if (file.size > MAX_UPLOAD_BYTES) return `“${file.name}” is over 5 MB. Try a smaller file, or add a link instead.`;
  if (!UPLOAD_TYPES.test(file.type || '')) return `“${file.name}” can't be uploaded. Use a PDF, Word document, text file or image.`;
  return null;
}
