import { Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { pushForNotifications } from '../services/push.service';
import { scoreKeyResult } from './goals.logic';
import {
  canManagePerson, goalPeriod, ledTeamIds, parseCheckIn, parseComment, parseCycle, parseNewKeyResult, parseSignOff, type PersonInOrg,
} from './leadership.logic';

const prisma: PrismaClient = (global as any).prisma || new PrismaClient();

/** Everyone in the organisation, with their role and teams, plus the teams and who leads them. */
async function loadOrg(organizationId: string) {
  const [members, teams] = await Promise.all([
    prisma.organizationMember.findMany({
      where: { organizationId },
      select: {
        userId: true, role: true, primaryTeamId: true,
        teamMemberships: { select: { teamId: true } },
        user: { select: { id: true, name: true, email: true, deletedAt: true } },
      },
    }),
    prisma.team.findMany({ where: { organizationId }, select: { id: true, name: true, leadUserId: true } }),
  ]);
  const people: Array<PersonInOrg & { name: string }> = members
    .filter((m) => !m.user.deletedAt)
    .map((m) => ({
      userId: m.userId,
      role: m.role,
      name: m.user.name || m.user.email,
      teamIds: [...new Set([m.primaryTeamId, ...m.teamMemberships.map((t) => t.teamId)].filter((id): id is string => Boolean(id)))],
    }));
  return { people, teams };
}

/** The signed-in person's role here and the teams they lead, or null if they aren't in the organisation. */
async function actorOf(req: Request, org: Awaited<ReturnType<typeof loadOrg>>) {
  const userId = (req as any).user.userId as string;
  const me = org.people.find((p) => p.userId === userId);
  if (!me) return null;
  return { userId, role: me.role, ledTeamIds: ledTeamIds(org.teams, userId), name: me.name };
}

const notify = async (rows: Array<{ organizationId: string; senderId: string; targetId: string; message: string; link: string; event?: string }>) => {
  if (rows.length === 0) return;
  const created = await prisma.$transaction(rows.map((r) => prisma.notification.create({
    data: { organizationId: r.organizationId, senderId: r.senderId, targetType: 'INDIVIDUAL', targetId: r.targetId, type: 'FEEDBACK', event: r.event || null, message: r.message, link: r.link },
  })));
  void pushForNotifications(created);
};

const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

/**
 * GET /orgs/:id/okr-board: objectives and their key results, scored on the latest check-in, or on verified work until there is one.
 * Admins see everything. A lead sees the organisation's objectives, and the key results of the people they look after
 * and their own. "Organisation objectives" are the ones an admin created; anything else is personal development.
 */
export const getOkrBoard = async (req: Request, res: Response) => {
  try {
    const organizationId = req.params.id as string;
    const org = await loadOrg(organizationId);
    const actor = await actorOf(req, org);
    if (!actor || (actor.role !== 'ADMIN' && actor.role !== 'TEAM_LEAD')) {
      return res.status(403).json({ error: 'Only admins and team leads can see everyone’s OKRs.' });
    }
    const admins = new Set(org.people.filter((p) => p.role === 'ADMIN').map((p) => p.userId));
    const visiblePeople = new Set(
      actor.role === 'ADMIN'
        ? org.people.map((p) => p.userId)
        : [actor.userId, ...org.people.filter((p) => canManagePerson(actor, p)).map((p) => p.userId)],
    );

    const [okrs, orgRow] = await Promise.all([
      prisma.okr.findMany({
        where: { organizationId, status: { not: 'COMPLETED' } },
        orderBy: { createdAt: 'asc' },
        include: {
          creator: { select: { id: true, name: true, email: true } },
          keyResults: {
            orderBy: { createdAt: 'asc' },
            include: {
              assignedUser: { select: { id: true, name: true, email: true } },
              comments: { orderBy: { createdAt: 'asc' }, include: { user: { select: { id: true, name: true, email: true } } } },
              impacts: { include: { task: { select: { id: true, status: true, approvalStatus: true, deletedAt: true } } } },
            },
          },
        },
      }),
      prisma.organization.findUnique({ where: { id: organizationId }, select: { cycleStart: true, cycleEnd: true, reviewDue: true } }),
    ]);

    const teamNames = new Map(org.teams.map((t) => [t.id, t.name]));
    const objectives = okrs
      .map((okr) => {
        const isOrgObjective = admins.has(okr.createdBy);
        const keyResults = okr.keyResults
          .filter((kr) => kr.assignedUserId && visiblePeople.has(kr.assignedUserId))
          .map((kr) => {
            const tasks = kr.impacts
              .filter((i) => i.task && !i.task.deletedAt)
              .map((i) => ({ id: i.task.id, status: i.task.status, approvalStatus: i.task.approvalStatus, attachments: 0, actualValue: Number(i.actualValue) || 0 }));
            const score = scoreKeyResult({ id: kr.id, title: kr.title, metricUnit: kr.metricUnit, targetValue: kr.targetValue, weight: kr.weight, tasks, checkInPct: kr.checkInPct });
            const owner = org.people.find((p) => p.userId === kr.assignedUserId);
            return {
              id: kr.id,
              okrId: okr.id,
              title: kr.title,
              objective: kr.objective || okr.title,
              baseline: kr.baseline,
              assignee: kr.assignedUser,
              teamNames: (owner?.teamIds || []).map((id) => teamNames.get(id)).filter(Boolean),
              progressPct: score.progressPct,
              taskCount: score.taskCount,
              verifiedCount: score.verifiedCount,
              checkInPct: kr.checkInPct,
              checkInAt: kr.checkInAt,
              createdById: kr.createdById,
              comments: kr.comments.map((c) => ({ id: c.id, text: c.text, createdAt: c.createdAt, user: c.user })),
            };
          });
        const progressPct = keyResults.length ? Math.round(keyResults.reduce((s, k) => s + k.progressPct, 0) / keyResults.length) : 0;
        return {
          id: okr.id,
          title: okr.title,
          description: okr.description,
          periodStart: okr.periodStart,
          periodEnd: okr.periodEnd,
          isOrgObjective,
          creator: okr.creator,
          progressPct,
          keyResults,
        };
      })
      .filter((o) => o.isOrgObjective || o.keyResults.length > 0);

    res.json({ cycle: orgRow, objectives });
  } catch (error) {
    console.error('OKR board error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

/**
 * POST /orgs/:id/key-results: an admin or team lead sets an OKR for someone they look after. It supports an
 * organisation objective (okrId), or stands alone as personal development.
 */
export const createKeyResult = async (req: Request, res: Response) => {
  try {
    const organizationId = req.params.id as string;
    const parsed = parseNewKeyResult(req.body || {});
    if ('error' in parsed) return res.status(400).json({ error: parsed.error });
    const input = parsed.value;
    const org = await loadOrg(organizationId);
    const actor = await actorOf(req, org);
    if (!actor) return res.status(403).json({ error: 'Access denied' });
    const target = org.people.find((p) => p.userId === input.assignedUserId);
    if (!canManagePerson(actor, target)) {
      return res.status(403).json({ error: actor.role === 'TEAM_LEAD' ? 'You can only set OKRs for members of the teams you lead.' : 'You can’t set OKRs for that person.' });
    }

    let okrId = input.okrId;
    if (okrId) {
      const parent = await prisma.okr.findFirst({ where: { id: okrId, organizationId }, select: { id: true } });
      if (!parent) return res.status(404).json({ error: 'That organisation objective no longer exists.' });
    }

    const keyResultData = {
      title: input.title,
      assignedUserId: input.assignedUserId,
      ownerIds: [input.assignedUserId],
      isGeneral: false,
      objective: input.objective,
      baseline: input.baseline,
      createdById: actor.userId,
    };
    const keyResult = await prisma.$transaction(async (tx) => {
      if (!okrId) {
        const orgRow = await tx.organization.findUnique({ where: { id: organizationId }, select: { cycleStart: true, cycleEnd: true } });
        const created = await tx.okr.create({
          data: {
            organizationId,
            title: input.objective,
            ...goalPeriod(orgRow || { cycleStart: null, cycleEnd: null }, new Date()),
            status: 'OPEN',
            createdBy: actor.userId,
            assignments: { create: [{ targetType: 'MEMBER', targetId: input.assignedUserId }] },
          },
        });
        okrId = created.id;
      }
      return tx.okrKeyResult.create({ data: { ...keyResultData, okrId: okrId! } });
    });

    await notify([{
      organizationId,
      senderId: actor.userId,
      targetId: input.assignedUserId,
      event: 'assigned',
      message: `${firstName(actor.name)} set a new OKR for you: ${input.objective} · ${input.title}`,
      link: '/goals',
    }]);
    res.status(201).json(keyResult);
  } catch (error) {
    console.error('Create key result error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

/**
 * POST /orgs/:id/key-results/:keyResultId/comments: an admin or the person's lead comments on a key result.
 * The person's team lead is notified; when the lead writes it, the person is too.
 */
export const commentOnKeyResult = async (req: Request, res: Response) => {
  try {
    const organizationId = req.params.id as string;
    const keyResultId = req.params.keyResultId as string;
    const parsed = parseComment(req.body || {});
    if ('error' in parsed) return res.status(400).json({ error: parsed.error });
    const org = await loadOrg(organizationId);
    const actor = await actorOf(req, org);
    if (!actor) return res.status(403).json({ error: 'Access denied' });
    const kr = await prisma.okrKeyResult.findFirst({ where: { id: keyResultId, okr: { organizationId } }, select: { id: true, title: true, assignedUserId: true } });
    if (!kr) return res.status(404).json({ error: 'Key result not found' });
    const owner = org.people.find((p) => p.userId === kr.assignedUserId);
    if (!canManagePerson(actor, owner)) return res.status(403).json({ error: 'You can only comment on the OKRs of people you look after.' });

    const comment = await prisma.okrComment.create({
      data: { keyResultId, userId: actor.userId, text: parsed.text },
      include: { user: { select: { id: true, name: true, email: true } } },
    });
    const leads = org.teams.filter((t) => owner!.teamIds.includes(t.id) && t.leadUserId).map((t) => t.leadUserId as string);
    const recipients = new Set(leads.filter((id) => id !== actor.userId));
    if (actor.role === 'TEAM_LEAD') recipients.add(owner!.userId);
    await notify([...recipients].map((targetId) => ({
      organizationId,
      senderId: actor.userId,
      targetId,
      event: 'okrcomment',
      message: `${firstName(actor.name)} commented on “${kr.title}”: ${parsed.text}`,
      link: targetId === owner!.userId ? '/goals' : `/team/${owner!.userId}`,
    })));
    res.status(201).json(comment);
  } catch (error) {
    console.error('Comment on key result error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

/**
 * PUT /orgs/:id/key-results/:keyResultId/check-in: the person's lead or an admin records progress (0-100).
 * The person is notified and sees the new figure on their OKRs page.
 */
export const checkInKeyResult = async (req: Request, res: Response) => {
  try {
    const organizationId = req.params.id as string;
    const keyResultId = req.params.keyResultId as string;
    const parsed = parseCheckIn(req.body || {});
    if ('error' in parsed) return res.status(400).json({ error: parsed.error });
    const org = await loadOrg(organizationId);
    const actor = await actorOf(req, org);
    if (!actor) return res.status(403).json({ error: 'Access denied' });
    const kr = await prisma.okrKeyResult.findFirst({ where: { id: keyResultId, okr: { organizationId } }, select: { id: true, title: true, assignedUserId: true } });
    if (!kr) return res.status(404).json({ error: 'Key result not found' });
    const owner = org.people.find((p) => p.userId === kr.assignedUserId);
    if (!canManagePerson(actor, owner)) return res.status(403).json({ error: 'You can only check in on the OKRs of people you look after.' });

    const updated = await prisma.okrKeyResult.update({
      where: { id: kr.id },
      data: { checkInPct: parsed.progressPct, checkInAt: new Date(), checkInById: actor.userId },
      select: { id: true, checkInPct: true, checkInAt: true },
    });
    await notify([{
      organizationId,
      senderId: actor.userId,
      targetId: owner!.userId,
      message: `${firstName(actor.name)} checked in on “${kr.title}”: now ${parsed.progressPct}%.`,
      link: '/goals',
    }]);
    res.json(updated);
  } catch (error) {
    console.error('Key result check-in error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

/** PUT /orgs/:id/cycle: the admin sets the review cycle. Everyone is told the new dates. */
export const updateCycle = async (req: Request, res: Response) => {
  try {
    const organizationId = req.params.id as string;
    const parsed = parseCycle(req.body || {});
    if ('error' in parsed) return res.status(400).json({ error: parsed.error });
    const org = await loadOrg(organizationId);
    const actor = await actorOf(req, org);
    if (!actor || actor.role !== 'ADMIN') return res.status(403).json({ error: 'Only admins can change the cycle.' });
    const updated = await prisma.organization.update({
      where: { id: organizationId },
      data: parsed.cycle,
      select: { cycleStart: true, cycleEnd: true, reviewDue: true },
    });
    const day = (d: Date) => d.toISOString().slice(0, 10);
    const message = `The review cycle is now ${day(parsed.cycle.cycleStart!)} to ${day(parsed.cycle.cycleEnd!)}`
      + (parsed.cycle.reviewDue ? `. Self-reviews are due ${day(parsed.cycle.reviewDue)}.` : '.');
    await notify(org.people.filter((p) => p.userId !== actor.userId).map((p) => ({
      organizationId, senderId: actor.userId, targetId: p.userId, message, link: '/home', event: 'review',
    })));
    res.json(updated);
  } catch (error) {
    console.error('Update cycle error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

/** GET /orgs/:id/review-status?cycle=2026: whose self-review is sent or in progress. No content, just the state. */
export const getReviewStatus = async (req: Request, res: Response) => {
  try {
    const organizationId = req.params.id as string;
    const cycle = String(req.query.cycle || new Date().getUTCFullYear());
    if (!/^\d{4}$/.test(cycle)) return res.status(400).json({ error: 'Cycle must be a year, like 2026.' });
    const org = await loadOrg(organizationId);
    const actor = await actorOf(req, org);
    if (!actor || (actor.role !== 'ADMIN' && actor.role !== 'TEAM_LEAD')) return res.status(403).json({ error: 'Access denied' });
    const ids = org.people.filter((p) => canManagePerson(actor, p)).map((p) => p.userId);
    const reviews = await prisma.selfReview.findMany({
      where: { organizationId, cycle, userId: { in: ids } },
      select: { userId: true, status: true, submittedAt: true },
    });
    res.json(reviews);
  } catch (error) {
    console.error('Review status error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

/**
 * POST /orgs/:id/appraisals/sign-off: the admin signs off an appraisal draft. The signed record is kept as an
 * appraisal with status PUBLISHED, and the person is told it's ready.
 */
export const signOffAppraisal = async (req: Request, res: Response) => {
  try {
    const organizationId = req.params.id as string;
    const parsed = parseSignOff(req.body || {});
    if ('error' in parsed) return res.status(400).json({ error: parsed.error });
    const input = parsed.value;
    const org = await loadOrg(organizationId);
    const actor = await actorOf(req, org);
    if (!actor || actor.role !== 'ADMIN') return res.status(403).json({ error: 'Only admins can sign off appraisals.' });

    let subjectName = '';
    if (input.subjectType === 'INDIVIDUAL') {
      const person = org.people.find((p) => p.userId === input.subjectId);
      if (!person || person.role === 'ADMIN') return res.status(404).json({ error: 'That person isn’t in this organisation.' });
      subjectName = person.name;
    } else {
      const team = org.teams.find((t) => t.id === input.subjectId);
      if (!team) return res.status(404).json({ error: 'That team no longer exists.' });
      subjectName = `${team.name} team`;
    }
    const subject = input.subjectType === 'INDIVIDUAL' ? { subjectUserId: input.subjectId } : { subjectTeamId: input.subjectId };
    const existing = await prisma.appraisal.findFirst({
      where: { organizationId, subjectType: input.subjectType, cycle: input.cycle, status: 'PUBLISHED', ...subject },
      select: { id: true },
    });
    if (existing) return res.status(409).json({ error: `${subjectName}’s appraisal for ${input.cycle} is already signed off.` });

    const orgRow = await prisma.organization.findUnique({ where: { id: organizationId }, select: { cycleStart: true, cycleEnd: true } });
    const appraisal = await prisma.appraisal.create({
      data: {
        organizationId,
        subjectType: input.subjectType,
        ...subject,
        subjectName,
        createdByUserId: actor.userId,
        cycle: input.cycle,
        summary: input.summary,
        periodStart: orgRow?.cycleStart || null,
        periodEnd: orgRow?.cycleEnd || null,
        okrImpactScore: input.okrProgress,
        scoreBreakdown: { metrics: input.metrics, verifiedTasks: input.verifiedTasks },
        status: 'PUBLISHED',
      },
    });
    if (input.subjectType === 'INDIVIDUAL') {
      await notify([{
        organizationId, senderId: actor.userId, targetId: input.subjectId,
        message: `Your ${input.cycle} appraisal is signed off. You can read it on your Self-review page.`, link: '/review', event: 'review',
      }]);
    }
    res.status(201).json(appraisal);
  } catch (error) {
    console.error('Sign off appraisal error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

/** GET /orgs/:id/appraisals/signed: signed-off appraisals. Admins see all of them; anyone else sees only their own. */
export const listSignedAppraisals = async (req: Request, res: Response) => {
  try {
    const organizationId = req.params.id as string;
    const userId = (req as any).user.userId as string;
    const membership = await prisma.organizationMember.findUnique({ where: { userId_organizationId: { userId, organizationId } }, select: { role: true } });
    if (!membership) return res.status(403).json({ error: 'Access denied' });
    const appraisals = await prisma.appraisal.findMany({
      where: {
        organizationId,
        status: 'PUBLISHED',
        batchId: null,
        ...(membership.role === 'ADMIN' ? {} : { subjectType: 'INDIVIDUAL', subjectUserId: userId }),
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true, subjectType: true, subjectUserId: true, subjectTeamId: true, subjectName: true, cycle: true, summary: true,
        okrImpactScore: true, scoreBreakdown: true, createdAt: true, createdByUser: { select: { name: true, email: true } },
      },
    });
    res.json(appraisals);
  } catch (error) {
    console.error('List signed appraisals error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};
