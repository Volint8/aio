import { Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { scoreGoal } from './goals.logic';

const prisma: PrismaClient = (global as any).prisma || new PrismaClient();

/**
 * GET /orgs/:id/my-goals
 * The signed-in person's open goals: only the key results they own, scored by their verified work.
 */
export const getMyGoals = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.userId;
    const organizationId = req.params.id as string;

    const membership = await prisma.organizationMember.findUnique({
      where: { userId_organizationId: { userId, organizationId } },
      select: { id: true }
    });
    if (!membership) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const mine = { OR: [{ assignedUserId: userId }, { ownerIds: { array_contains: [userId] } }] };
    const okrs = await prisma.okr.findMany({
      // ?cycles=all also returns finished goals, for looking back at earlier cycles.
      where: { organizationId, status: req.query.cycles === 'all' ? { in: ['OPEN', 'COMPLETED'] } : 'OPEN', keyResults: { some: mine } },
      orderBy: [{ periodEnd: 'asc' }, { createdAt: 'asc' }],
      include: {
        assignments: { select: { targetType: true, targetId: true } },
        keyResults: {
          where: mine,
          orderBy: { createdAt: 'asc' },
          include: {
            impacts: {
              where: { task: { deletedAt: null, OR: [{ assigneeId: userId }, { supporterId: userId }] } },
              select: {
                actualValue: true,
                task: { select: { id: true, status: true, approvalStatus: true, _count: { select: { attachments: true } } } }
              }
            }
          }
        }
      }
    });

    const teamIds = Array.from(new Set(okrs.flatMap((o) => o.assignments.filter((a) => a.targetType === 'TEAM').map((a) => a.targetId))));
    const teams = teamIds.length
      ? await prisma.team.findMany({ where: { id: { in: teamIds }, organizationId }, select: { id: true, name: true } })
      : [];
    const teamName = new Map(teams.map((t) => [t.id, t.name]));

    const goals = okrs.map((okr) => {
      const team = okr.assignments.find((a) => a.targetType === 'TEAM' && teamName.has(a.targetId));
      const scope = team ? `${teamName.get(team.targetId)} team` : okr.assignments.some((a) => a.targetType === 'MEMBER') ? 'Personal' : 'Organisation';
      const score = scoreGoal(okr.keyResults.map((kr) => ({
        id: kr.id,
        title: kr.title,
        metricUnit: kr.metricUnit,
        targetValue: kr.targetValue,
        weight: kr.contributionPct && kr.contributionPct > 0 ? kr.contributionPct : kr.weight,
        checkInPct: kr.checkInPct,
        tasks: kr.impacts.map((impact) => ({
          id: impact.task.id,
          status: impact.task.status,
          approvalStatus: impact.task.approvalStatus,
          attachments: impact.task._count.attachments,
          actualValue: impact.actualValue
        }))
      })));
      return {
        id: okr.id,
        title: okr.title,
        description: okr.description,
        scope,
        status: okr.status,
        periodStart: okr.periodStart,
        periodEnd: okr.periodEnd,
        ...score
      };
    });

    return res.json(goals);
  } catch (error) {
    console.error('Get my goals error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
};
