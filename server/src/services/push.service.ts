import { PrismaClient } from '@prisma/client';
import webpush from 'web-push';

const prisma: PrismaClient = (global as any).prisma || new PrismaClient();

export type PushPayload = {
  title: string;
  body: string;
  /** In-app path opened when the notification is tapped. */
  url?: string;
  /** Notifications with the same tag replace each other on the device. */
  tag?: string;
};

type NotificationRow = {
  organizationId: string;
  senderId: string;
  targetType: string;
  targetId: string;
  message: string;
  link?: string | null;
};

let configured: boolean | null = null;

/** Push is on only when the VAPID keys are set; without them every send is skipped quietly. */
export const isPushConfigured = () => {
  if (configured !== null) return configured;
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) {
    configured = false;
    return configured;
  }
  try {
    webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:support@apraizal.com', publicKey, privateKey);
    configured = true;
  } catch (error) {
    console.error('Web push is off: the VAPID settings are not valid.', error);
    configured = false;
  }
  return configured;
};

export const getVapidPublicKey = () => (isPushConfigured() ? process.env.VAPID_PUBLIC_KEY || null : null);

/** Only paths inside the app are sent, so a tap can never open another site. */
export const safeAppPath = (link?: string | null) => {
  if (!link || typeof link !== 'string') return undefined;
  if (!link.startsWith('/') || link.startsWith('//') || link.includes('\\')) return undefined;
  return link.slice(0, 500);
};

const truncate = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/** Sends one payload to every device of the given people. Never throws. */
export const pushToUsers = async (userIds: string[], payload: PushPayload) => {
  const ids = Array.from(new Set(userIds.filter(Boolean)));
  if (ids.length === 0 || !isPushConfigured()) return { sent: 0, removed: 0 };

  let sent = 0;
  let removed = 0;
  try {
    const subscriptions = await prisma.pushSubscription.findMany({ where: { userId: { in: ids } } });
    const body = JSON.stringify({
      title: truncate(payload.title || 'Apraizal', 80),
      body: truncate(payload.body || '', 240),
      url: safeAppPath(payload.url) || '/home',
      tag: payload.tag
    });

    await Promise.all(subscriptions.map(async (subscription) => {
      try {
        await webpush.sendNotification(
          { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
          body,
          { TTL: 60 * 60 * 24, urgency: 'normal' }
        );
        sent += 1;
        await prisma.pushSubscription.update({ where: { id: subscription.id }, data: { lastUsedAt: new Date() } }).catch(() => undefined);
      } catch (error: any) {
        const status = error?.statusCode;
        // 404 and 410 mean the browser threw the subscription away; 403 means it was made with other keys.
        if (status === 404 || status === 410 || status === 403) {
          removed += 1;
          await prisma.pushSubscription.delete({ where: { id: subscription.id } }).catch(() => undefined);
        } else {
          console.error('Push send failed:', status || error?.message || error);
        }
      }
    }));
  } catch (error) {
    console.error('Push delivery error:', error);
  }
  return { sent, removed };
};

/** Works out who a stored notification is for, the same way the notification list does. */
export const recipientsOf = async (row: Pick<NotificationRow, 'organizationId' | 'targetType' | 'targetId'>) => {
  if (row.targetType === 'INDIVIDUAL') return [row.targetId];
  if (row.targetType === 'TEAM') {
    const [members, team] = await Promise.all([
      prisma.organizationMemberTeam.findMany({
        where: { teamId: row.targetId, organizationMember: { organizationId: row.organizationId } },
        select: { organizationMember: { select: { userId: true } } }
      }),
      prisma.team.findFirst({ where: { id: row.targetId, organizationId: row.organizationId }, select: { leadUserId: true } })
    ]);
    return [...members.map((m) => m.organizationMember.userId), ...(team?.leadUserId ? [team.leadUserId] : [])];
  }
  if (row.targetType === 'ADMINS') {
    const admins = await prisma.organizationMember.findMany({
      where: { organizationId: row.organizationId, role: 'ADMIN' },
      select: { userId: true }
    });
    return admins.map((a) => a.userId);
  }
  return [];
};

/**
 * Sends a push for notifications that were just saved. The sender never gets a push about their own action.
 * Call it without awaiting: it never throws and must not slow the request down.
 */
export const pushForNotifications = async (rows: NotificationRow | NotificationRow[]) => {
  const list = Array.isArray(rows) ? rows : [rows];
  if (list.length === 0 || !isPushConfigured()) return;
  try {
    const orgIds = Array.from(new Set(list.map((row) => row.organizationId)));
    const orgs = await prisma.organization.findMany({ where: { id: { in: orgIds } }, select: { id: true, name: true } });
    const orgName = new Map(orgs.map((org) => [org.id, org.name]));
    for (const row of list) {
      const recipients = (await recipientsOf(row)).filter((id) => id !== row.senderId);
      await pushToUsers(recipients, {
        title: orgName.get(row.organizationId) || 'Apraizal',
        body: row.message,
        url: safeAppPath(row.link) || '/home'
      });
    }
  } catch (error) {
    console.error('Push for notifications failed:', error);
  }
};
