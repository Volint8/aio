import { Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { getMembershipTeamIds, getMembershipWithTeams } from '../utils/membership.utils';
import { pushForNotifications } from '../services/push.service';
import {
  APPRAISAL_RATING, cleanRatings, cleanReflection, isCycle, missingForSubmit, RATING_LABEL, type GoalRating,
} from './selfReview.logic';

const prisma: PrismaClient = (global as any).prisma || new PrismaClient();

const mine = (userId: string) => ({ OR: [{ assignedUserId: userId }, { ownerIds: { array_contains: [userId] } }] });

/** The person's goals in a cycle (the year a goal starts in). */
const goalsInCycle = async (organizationId: string, userId: string, cycle: string) => {
  const start = new Date(`${cycle}-01-01T00:00:00.000Z`);
  const end = new Date(`${Number(cycle) + 1}-01-01T00:00:00.000Z`);
  return prisma.okr.findMany({
    where: {
      organizationId,
      status: { in: ['OPEN', 'COMPLETED'] },
      periodStart: { gte: start, lt: end },
      keyResults: { some: mine(userId) },
    },
    select: { id: true, title: true, periodEnd: true },
    orderBy: [{ periodEnd: 'asc' }, { createdAt: 'asc' }],
  });
};

/** Team leads of the person's teams: who receives the self-review. */
const leadsOf = async (organizationId: string, membership: any) => {
  const teamIds = getMembershipTeamIds(membership);
  if (teamIds.length === 0) return [];
  const teams = await prisma.team.findMany({
    where: { organizationId, id: { in: teamIds }, leadUserId: { not: null } },
    select: { leadUser: { select: { id: true, name: true, email: true } } },
  });
  const seen = new Set<string>();
  return teams
    .map((t) => t.leadUser)
    .filter((u): u is { id: string; name: string | null; email: string } => Boolean(u) && !seen.has(u!.id) && Boolean(seen.add(u!.id)))
    .filter((u) => u.id !== membership.userId);
};

const serialize = (review: any) => review && ({
  id: review.id,
  cycle: review.cycle,
  status: review.status,
  ratings: review.ratings,
  reflection: review.reflection,
  submittedAt: review.submittedAt,
  updatedAt: review.updatedAt,
});

/**
 * GET /orgs/:id/self-review?cycle=2026
 * The person's self-review for a cycle (or null), who it goes to, their last published rating and past reviews.
 */
export const getMySelfReview = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.userId as string;
    const organizationId = req.params.id as string;
    const cycle = String(req.query.cycle || new Date().getUTCFullYear());
    if (!isCycle(cycle)) return res.status(400).json({ error: 'Cycle must be a year, like 2026.' });

    const membership = await getMembershipWithTeams(prisma, userId, organizationId);
    if (!membership) return res.status(403).json({ error: 'Access denied' });

    const [review, goals, leads, others, appraisals] = await Promise.all([
      prisma.selfReview.findUnique({ where: { userId_organizationId_cycle: { userId, organizationId, cycle } } }),
      goalsInCycle(organizationId, userId, cycle),
      leadsOf(organizationId, membership),
      prisma.selfReview.findMany({
        where: { userId, organizationId, status: 'SUBMITTED', cycle: { not: cycle } },
        orderBy: { cycle: 'desc' },
        select: { id: true, cycle: true, submittedAt: true },
      }),
      // Members only ever see manager reports that were published to them.
      prisma.appraisal.findMany({
        where: { organizationId, subjectUserId: userId, status: 'PUBLISHED' },
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: { id: true, cycle: true, overallRating: true, createdAt: true, createdByUser: { select: { name: true, email: true } } },
      }),
    ]);

    const rated = appraisals.map((a) => {
      const rating = a.overallRating ? APPRAISAL_RATING[a.overallRating] : undefined;
      return {
        id: a.id,
        cycle: a.cycle,
        rating: rating || null,
        ratingLabel: rating ? RATING_LABEL[rating] : null,
        reviewedBy: a.createdByUser?.name || a.createdByUser?.email || null,
        date: a.createdAt,
      };
    });
    const due = goals.reduce<Date | null>((latest, g) => (g.periodEnd && (!latest || g.periodEnd > latest) ? g.periodEnd : latest), null);

    res.json({
      cycle,
      dueDate: due,
      review: serialize(review),
      goalIds: goals.map((g) => g.id),
      reviewers: leads.map((l) => ({ id: l.id, name: l.name || l.email })),
      lastRating: rated.find((r) => r.rating) || null,
      pastAppraisals: rated,
      pastSelfReviews: others,
    });
  } catch (error) {
    console.error('Get self-review error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

/** PUT /orgs/:id/self-review  { cycle, ratings, reflection } — saves a draft. */
export const saveMySelfReview = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.userId as string;
    const organizationId = req.params.id as string;
    const { cycle } = req.body || {};
    if (!isCycle(cycle)) return res.status(400).json({ error: 'Cycle must be a year, like 2026.' });

    const membership = await prisma.organizationMember.findUnique({ where: { userId_organizationId: { userId, organizationId } } });
    if (!membership) return res.status(403).json({ error: 'Access denied' });

    const existing = await prisma.selfReview.findUnique({ where: { userId_organizationId_cycle: { userId, organizationId, cycle } } });
    if (existing?.status === 'SUBMITTED') {
      return res.status(409).json({ error: 'This self-review was already sent, so it can’t be changed.' });
    }

    const goals = await goalsInCycle(organizationId, userId, cycle);
    const titles = new Map(goals.map((g) => [g.id, g.title]));
    const ratings = cleanRatings(req.body.ratings, new Set(titles.keys())).map((r) => ({ ...r, goalTitle: titles.get(r.goalId) || r.goalTitle }));
    const reflection = cleanReflection(req.body.reflection);

    const saved = await prisma.selfReview.upsert({
      where: { userId_organizationId_cycle: { userId, organizationId, cycle } },
      create: { userId, organizationId, cycle, ratings: ratings as any, reflection: reflection as any },
      update: { ratings: ratings as any, reflection: reflection as any },
    });
    res.json(serialize(saved));
  } catch (error) {
    console.error('Save self-review error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

/** POST /orgs/:id/self-review/submit  { cycle } — sends the saved self-review to the team lead. */
export const submitMySelfReview = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.userId as string;
    const organizationId = req.params.id as string;
    const { cycle } = req.body || {};
    if (!isCycle(cycle)) return res.status(400).json({ error: 'Cycle must be a year, like 2026.' });

    const membership = await getMembershipWithTeams(prisma, userId, organizationId);
    if (!membership) return res.status(403).json({ error: 'Access denied' });

    const review = await prisma.selfReview.findUnique({ where: { userId_organizationId_cycle: { userId, organizationId, cycle } } });
    if (!review) return res.status(400).json({ error: 'Save your self-review before sending it.' });
    if (review.status === 'SUBMITTED') return res.status(409).json({ error: 'This self-review was already sent.' });

    const goals = await goalsInCycle(organizationId, userId, cycle);
    const missing = missingForSubmit(goals.map((g) => g.id), review.ratings as unknown as GoalRating[]);
    if (missing.length) return res.status(400).json({ error: `Almost there. ${missing.join(' ')}`, missing });

    const submitted = await prisma.selfReview.update({
      where: { id: review.id },
      data: { status: 'SUBMITTED', submittedAt: new Date() },
    });

    // Tell the team lead (or the admins, when there is no lead).
    const [leads, me] = await Promise.all([
      leadsOf(organizationId, membership),
      prisma.user.findUnique({ where: { id: userId }, select: { name: true, email: true } }),
    ]);
    const message = `${me?.name || me?.email || 'A teammate'} sent their ${cycle} self-review.`;
    const rows = leads.length
      ? leads.map((l) => ({ organizationId, senderId: userId, targetType: 'INDIVIDUAL', targetId: l.id, type: 'FEEDBACK', event: 'selfreview', message, link: `/team/${userId}` }))
      : [{ organizationId, senderId: userId, targetType: 'ADMINS', targetId: organizationId, type: 'FEEDBACK', event: 'selfreview', message, link: '/appraisals' }];
    try {
      await prisma.notification.createMany({ data: rows });
      void pushForNotifications(rows);
    } catch (err) {
      console.error('Self-review notification failed:', err);
    }

    res.json(serialize(submitted));
  } catch (error) {
    console.error('Submit self-review error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

/** GET /orgs/:id/self-reviews?cycle=2026 — sent self-reviews, for admins and the team leads of those people. */
export const listSelfReviews = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.userId as string;
    const organizationId = req.params.id as string;
    const membership = await prisma.organizationMember.findUnique({ where: { userId_organizationId: { userId, organizationId } } });
    if (!membership || (membership.role !== 'ADMIN' && membership.role !== 'TEAM_LEAD')) {
      return res.status(403).json({ error: 'Only admins and team leads can see self-reviews.' });
    }
    const cycle = req.query.cycle ? String(req.query.cycle) : undefined;
    if (cycle && !isCycle(cycle)) return res.status(400).json({ error: 'Cycle must be a year, like 2026.' });

    let userFilter: any = {};
    if (membership.role === 'TEAM_LEAD') {
      const led = await prisma.team.findMany({ where: { organizationId, leadUserId: userId }, select: { id: true } });
      const ids = led.map((t) => t.id);
      userFilter = {
        user: {
          organizations: {
            some: { organizationId, OR: [{ primaryTeamId: { in: ids } }, { teamMemberships: { some: { teamId: { in: ids } } } }] },
          },
        },
      };
    }
    const reviews = await prisma.selfReview.findMany({
      where: { organizationId, status: 'SUBMITTED', ...(cycle ? { cycle } : {}), ...userFilter },
      orderBy: { submittedAt: 'desc' },
      include: { user: { select: { id: true, name: true, email: true } } },
    });
    res.json(reviews.map((r) => ({ ...serialize(r), user: r.user })));
  } catch (error) {
    console.error('List self-reviews error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};
