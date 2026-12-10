/**
 * Seats: everyone in the organisation, the admin included, plus invites still waiting to be accepted. The free plan
 * is for fewer than 10 staff, so it has 9; a paid plan (or its trial) has the number of users it was bought for, until it ends.
 */
export const FREE_SEATS = 9;

export type PlanForSeats = { status: string; userCount: number; endDate: Date | null } | null;
export type SeatCount = { cap: number; members: number; pendingInvites: number };

export const seatCapOf = (plan: PlanForSeats, now: Date): number => {
  const live = plan && ['active', 'trial'].includes(plan.status) && (!plan.endDate || plan.endDate > now);
  return live && plan.userCount > FREE_SEATS ? plan.userCount : FREE_SEATS;
};

/** Seats still free once the waiting invites are counted. */
export const seatsLeft = (s: SeatCount) => Math.max(0, s.cap - s.members - s.pendingInvites);

/** What an admin is told when the plan has no room: how full it is, and to upgrade. */
export const seatsFullForAdmin = (s: SeatCount, wanted = 1) => {
  const left = seatsLeft(s);
  const waiting = s.pendingInvites ? ` and ${s.pendingInvites} ${s.pendingInvites === 1 ? 'invite' : 'invites'} waiting` : '';
  const room = left > 0 && wanted > 1 ? ` There's room for ${left} more.` : '';
  return `Your plan is full: ${s.members} ${s.members === 1 ? 'person' : 'people'}${waiting} on ${s.cap} seats.${room} Upgrade on the Subscription page to add more people.`;
};

/** What someone accepting an invite is told when the organisation has no room. */
export const seatsFullForInvitee = (organizationName: string) =>
  `${organizationName}’s Apraizal plan is full, so you can’t join yet. Ask your admin to upgrade, then accept the invite again.`;

/** Thrown when adding someone would take the organisation past its plan. */
export class SeatsFullError extends Error {
  readonly code = 'SEATS_FULL';
  constructor(message: string) {
    super(message);
    this.name = 'SeatsFullError';
  }
}
