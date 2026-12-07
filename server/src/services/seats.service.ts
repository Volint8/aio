import { Prisma, PrismaClient } from '@prisma/client';
import { seatCapOf, type SeatCount } from './seats.logic';

const prisma: PrismaClient = (global as any).prisma || new PrismaClient();

type Db = PrismaClient | Prisma.TransactionClient;

/**
 * The organisation's seats right now. An invite to `exceptEmail` isn't counted, for when it is about to be replaced
 * or accepted.
 */
export const seatsOf = async (organizationId: string, options: { db?: Db; exceptEmail?: string; now?: Date } = {}): Promise<SeatCount> => {
  const db = options.db || prisma;
  const now = options.now || new Date();
  const [plan, members, pendingInvites] = await Promise.all([
    db.subscription.findFirst({ where: { organizationId }, orderBy: { createdAt: 'desc' }, select: { status: true, userCount: true, endDate: true } }),
    db.organizationMember.count({ where: { organizationId, user: { deletedAt: null } } }),
    db.invite.count({
      where: {
        organizationId, status: 'PENDING', expiresAt: { gt: now },
        ...(options.exceptEmail ? { email: { not: options.exceptEmail, mode: 'insensitive' as const } } : {}),
      },
    }),
  ]);
  return { cap: seatCapOf(plan, now), members, pendingInvites };
};
