import { Prisma, PrismaClient } from '@prisma/client';
import { pushToUsers } from '../services/push.service';
import { DEFAULT_TIME_ZONE, weekKeyOf } from '../utils/time.utils';
import { promptCopy, promptDue, summarize, type PromptKind } from './weeklyPrompts.logic';

const prisma: PrismaClient = (global as any).prisma || new PrismaClient();

const TICK_MS = 5 * 60 * 1000;
const FIRST_RUN_DELAY_MS = 30 * 1000;
let running = false;

const firstName = (name?: string | null) => (name || '').trim().split(/\s+/)[0] || '';

/** Claims this week's prompt for the person. The unique key means only one server ever sends it. */
const claim = async (userId: string, kind: PromptKind, weekKey: string) => {
  try {
    await prisma.weeklyPromptLog.create({ data: { userId, kind, weekKey } });
    return true;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return false;
    throw error;
  }
};

const sendPrompt = async (
  user: { id: string; name: string | null; timezone: string | null },
  orgIds: string[],
  kind: PromptKind,
  now: Date
) => {
  const zone = user.timezone || DEFAULT_TIME_ZONE;
  if (!(await claim(user.id, kind, weekKeyOf(now, zone)))) return false;

  const tasks = await prisma.task.findMany({
    where: {
      organizationId: { in: orgIds },
      deletedAt: null,
      OR: [{ assigneeId: user.id }, { supporterId: user.id }]
    },
    select: { organizationId: true, status: true, approvalStatus: true, dueDate: true }
  });

  // The in-app note goes to each organisation where they are staff; the phone gets one push.
  await prisma.notification.createMany({
    data: orgIds.map((organizationId) => {
      const copy = promptCopy(kind, firstName(user.name), summarize(tasks.filter((t) => t.organizationId === organizationId), now, zone));
      return {
        organizationId,
        senderId: user.id,
        targetType: 'INDIVIDUAL',
        targetId: user.id,
        type: kind === 'PLAN' ? 'WEEKLY_PLAN' : 'WEEKLY_WRAP_UP',
        message: `${copy.title}. ${copy.body}`,
        link: copy.link
      };
    })
  });

  const copy = promptCopy(kind, firstName(user.name), summarize(tasks, now, zone));
  await pushToUsers([user.id], { title: copy.title, body: copy.body, url: copy.link, tag: `weekly-${kind.toLowerCase()}` });
  return true;
};

export const runWeeklyPrompts = async (now = new Date()) => {
  if (running) return 0;
  running = true;
  let sent = 0;
  try {
    const memberships = await prisma.organizationMember.findMany({
      where: { role: 'MEMBER', user: { deletedAt: null, weeklyPrompts: true } },
      select: { organizationId: true, user: { select: { id: true, name: true, timezone: true } } }
    });

    const byUser = new Map<string, { user: { id: string; name: string | null; timezone: string | null }; orgIds: string[] }>();
    for (const membership of memberships) {
      const entry = byUser.get(membership.user.id) || { user: membership.user, orgIds: [] };
      entry.orgIds.push(membership.organizationId);
      byUser.set(membership.user.id, entry);
    }

    for (const { user, orgIds } of byUser.values()) {
      const kind = promptDue(now, user.timezone || DEFAULT_TIME_ZONE);
      if (!kind) continue;
      try {
        if (await sendPrompt(user, orgIds, kind, now)) sent += 1;
      } catch (error) {
        console.error(`[WeeklyPrompts] Failed for user ${user.id}:`, error);
      }
    }
    if (sent > 0) console.log(`[WeeklyPrompts] Sent ${sent} prompt(s).`);
  } catch (error) {
    console.error('[WeeklyPrompts] Run failed:', error);
  } finally {
    running = false;
  }
  return sent;
};

export const startWeeklyPromptsJob = () => {
  if (process.env.WEEKLY_PROMPTS_DISABLED === 'true') {
    console.log('[WeeklyPrompts] Off (WEEKLY_PROMPTS_DISABLED=true).');
    return;
  }
  setTimeout(() => void runWeeklyPrompts(), FIRST_RUN_DELAY_MS);
  setInterval(() => void runWeeklyPrompts(), TICK_MS);
};
