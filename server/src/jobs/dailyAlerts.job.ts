import { Prisma, PrismaClient } from '@prisma/client';
import { pushForNotifications } from '../services/push.service';
import { sendMondaySummaryEmail } from '../services/email.service';
import { readPrefs } from '../services/notifyPrefs.logic';
import { DEFAULT_TIME_ZONE, localDayKey, weekKeyOf } from '../utils/time.utils';
import { isActiveTask } from './weeklyPrompts.logic';
import { addDays, dailyDue, dueReminders, seatLevel, summaryDue, summaryLines } from './dailyAlerts.logic';

const prisma: PrismaClient = (global as any).prisma || new PrismaClient();

const TICK_MS = 10 * 60 * 1000;
const FIRST_RUN_DELAY_MS = 60 * 1000;
const STUCK_MS = 3 * 24 * 60 * 60 * 1000;
let running = false;

type Role = 'MEMBER' | 'TEAM_LEAD' | 'ADMIN';

/** Claims a send in the log. The unique key means only one server ever sends it. */
const claim = async (userId: string, kind: string, key: string) => {
  try {
    await prisma.weeklyPromptLog.create({ data: { userId, kind, weekKey: key } });
    return true;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return false;
    throw error;
  }
};

const dayOf = (date: Date | null) => (date ? date.toISOString().slice(0, 10) : null);
const isPending = (t: { status: string; approvalStatus: string }) =>
  t.approvalStatus === 'PENDING' && ['IN_REVIEW', 'COMPLETED', 'DONE'].includes(t.status);

/** Sends the day's reminders to someone, as notifications that follow their push and email choices. */
const deliver = async (rows: Array<{ organizationId: string; userId: string; event: string; message: string; link: string }>) => {
  if (!rows.length) return;
  const data = rows.map((r) => ({
    organizationId: r.organizationId, senderId: r.userId, targetType: 'INDIVIDUAL', targetId: r.userId,
    type: 'DEADLINE_REMINDER', event: r.event, message: r.message, link: r.link,
  }));
  await prisma.notification.createMany({ data });
  await pushForNotifications(data, { includeSender: true });
};

const runOrg = async (organizationId: string, now: Date) => {
  const [members, tasks, subscription, submitted, signed] = await Promise.all([
    prisma.organizationMember.findMany({
      where: { organizationId, user: { deletedAt: null } },
      select: {
        userId: true, role: true, primaryTeamId: true, teamMemberships: { select: { teamId: true } },
        user: { select: { name: true, email: true, timezone: true, notifyPrefs: true } },
      },
    }),
    prisma.task.findMany({
      where: { organizationId, deletedAt: null, status: { not: 'CANCELLED' } },
      select: { id: true, title: true, assigneeId: true, status: true, approvalStatus: true, dueDate: true, completedAt: true, updatedAt: true },
    }),
    prisma.subscription.findFirst({ where: { organizationId }, orderBy: { createdAt: 'desc' }, select: { status: true, userCount: true, endDate: true } }),
    prisma.selfReview.findMany({ where: { organizationId, status: 'SUBMITTED' }, select: { userId: true, cycle: true } }),
    prisma.appraisal.findMany({ where: { organizationId, subjectType: 'INDIVIDUAL' }, select: { subjectUserId: true, cycle: true } }),
  ]);
  const people = members.map((m) => ({
    ...m,
    role: m.role as Role,
    teamIds: [...new Set([m.primaryTeamId, ...m.teamMemberships.map((t) => t.teamId)].filter((id): id is string => Boolean(id)))],
  }));
  const shareTeam = (a: { teamIds: string[] }, b: { teamIds: string[] }) => a.teamIds.some((id) => b.teamIds.includes(id));
  const hasLead = (p: (typeof people)[number]) => people.some((l) => l.role === 'TEAM_LEAD' && shareTeam(l, p));
  const byId = new Map(people.map((p) => [p.userId, p]));
  const paidActive = subscription && ['active', 'trial'].includes(subscription.status) && (!subscription.endDate || subscription.endDate > now);
  const cap = paidActive ? subscription!.userCount : 10;
  const signedKeys = new Set(signed.map((a) => `${a.subjectUserId}:${a.cycle}`));
  const appraisalsWaiting = submitted.filter((r) => !signedKeys.has(`${r.userId}:${r.cycle}`)).length;

  // What each person verifies: a lead their team's members; an admin the leads and members without a lead.
  const verifiesFor = (p: (typeof people)[number]) => {
    if (p.role === 'TEAM_LEAD') return people.filter((o) => o.role === 'MEMBER' && shareTeam(o, p)).map((o) => o.userId);
    if (p.role === 'ADMIN') return people.filter((o) => o.role === 'TEAM_LEAD' || (o.role === 'MEMBER' && !hasLead(o))).map((o) => o.userId);
    return [];
  };

  for (const p of people) {
    const zone = p.user.timezone || DEFAULT_TIME_ZONE;
    const today = localDayKey(now, zone);
    const own = tasks.filter((t) => t.assigneeId === p.userId);
    const watched = new Set(verifiesFor(p));
    try {
      if (dailyDue(now, zone) && await claim(p.userId, `DAILY:${organizationId}`, today)) {
        const rows: Array<{ organizationId: string; userId: string; event: string; message: string; link: string }> = [];
        const mine = dueReminders(own.map((t) => ({ id: t.id, title: t.title, dueDay: dayOf(t.dueDate), open: isActiveTask(t) })), today);
        for (const t of mine.tomorrow) rows.push({ organizationId, userId: p.userId, event: 'due', message: `“${t.title}” is due tomorrow.`, link: `/tasks/${t.id}` });
        for (const t of mine.overdue) rows.push({ organizationId, userId: p.userId, event: 'due', message: `“${t.title}” is overdue. It was due yesterday.`, link: `/tasks/${t.id}` });
        if (p.role === 'TEAM_LEAD') {
          const team = tasks.filter((t) => t.assigneeId && watched.has(t.assigneeId));
          const late = dueReminders(team.map((t) => ({ id: t.id, title: t.title, dueDay: dayOf(t.dueDate), open: isActiveTask(t) })), today).overdue;
          for (const t of late) {
            const who = byId.get(tasks.find((x) => x.id === t.id)?.assigneeId || '')?.user.name || 'Someone';
            rows.push({ organizationId, userId: p.userId, event: 'teamoverdue', message: `${who.split(' ')[0]}’s task “${t.title}” is now overdue.`, link: `/tasks/${t.id}` });
          }
        }
        if (p.role === 'ADMIN') {
          const stuck = tasks.filter((t) => isPending(t) && (t.completedAt || t.updatedAt).getTime() <= now.getTime() - STUCK_MS);
          if (stuck.length) {
            rows.push({
              organizationId, userId: p.userId, event: 'stuck',
              message: `${stuck.length} ${stuck.length === 1 ? 'task has' : 'tasks have'} waited 3 days or more to be verified.`, link: '/tasks?tab=review',
            });
          }
          const level = seatLevel(people.length, cap);
          if (level && await claim(p.userId, `SEATS${level}`, `${organizationId}:${cap}`)) {
            rows.push({
              organizationId, userId: p.userId, event: 'seats',
              message: level === 'OVER'
                ? `You’re past your plan’s limit: ${people.length} people on ${cap} seats. Subscribe to a bigger plan so everyone can keep signing in.`
                : level === 100 ? `All ${cap} seats are in use. Upgrade before adding more people.` : `${people.length} of ${cap} seats are in use. You’re close to your plan’s limit.`,
              link: '/subscription',
            });
          }
        }
        await deliver(rows);
      }

      const prefs = readPrefs(p.user.notifyPrefs);
      if (prefs.digest && p.user.email && summaryDue(now, zone) && await claim(p.userId, `SUMMARY:${organizationId}`, weekKeyOf(now, zone))) {
        const weekEnd = addDays(weekKeyOf(now, zone), 6);
        const open = own.filter(isActiveTask);
        const toVerify = tasks.filter((t) => isPending(t) && t.assigneeId && watched.has(t.assigneeId)).length;
        const lines = summaryLines({
          role: p.role,
          dueThisWeek: open.filter((t) => { const d = dayOf(t.dueDate); return d !== null && d >= today && d <= weekEnd; }).length,
          overdue: open.filter((t) => { const d = dayOf(t.dueDate); return d !== null && d < today; }).length,
          returned: open.filter((t) => t.approvalStatus === 'REJECTED').length,
          okrAverage: null,
          toVerify,
          appraisalsWaiting,
          seats: p.role === 'ADMIN' ? { used: people.length, cap } : null,
        });
        const org = await prisma.organization.findUnique({ where: { id: organizationId }, select: { name: true } });
        await sendMondaySummaryEmail({
          to: p.user.email, name: p.user.name, organizationName: org?.name || 'Apraizal', lines, link: p.role === 'ADMIN' ? '/home' : '/tasks',
        }).catch((error) => console.error('[DailyAlerts] Summary email failed:', error?.message || error));
      }
    } catch (error) {
      console.error(`[DailyAlerts] Failed for user ${p.userId}:`, error);
    }
  }
};

/** Due and overdue reminders, overdue work in a lead's team, stuck work and seats for admins, and the Monday summary. */
export const runDailyAlerts = async (now = new Date()) => {
  if (running) return;
  running = true;
  try {
    const orgs = await prisma.organization.findMany({ select: { id: true } });
    for (const org of orgs) await runOrg(org.id, now);
  } catch (error) {
    console.error('[DailyAlerts] Run failed:', error);
  } finally {
    running = false;
  }
};

export const startDailyAlertsJob = () => {
  if (process.env.DAILY_ALERTS_DISABLED === 'true') {
    console.log('[DailyAlerts] Off (DAILY_ALERTS_DISABLED=true).');
    return;
  }
  setTimeout(() => void runDailyAlerts(), FIRST_RUN_DELAY_MS);
  setInterval(() => void runDailyAlerts(), TICK_MS);
};
