import { Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { getVapidPublicKey, pushToUsers } from '../services/push.service';
import { isValidTimeZone } from '../utils/time.utils';
import { applyPatch, prefsView, readPrefs, type StaffRole } from '../services/notifyPrefs.logic';

const prisma: PrismaClient = (global as any).prisma || new PrismaClient();

/** The person's role in the organisation the settings screen is for (?orgId=), or their highest role anywhere. */
const roleOf = async (userId: string, orgId: unknown): Promise<StaffRole> => {
  const rows = await prisma.organizationMember.findMany({
    where: { userId, ...(typeof orgId === 'string' && orgId ? { organizationId: orgId } : {}) },
    select: { role: true }
  });
  const roles = rows.map((r) => r.role);
  if (roles.includes('ADMIN')) return 'ADMIN';
  if (roles.includes('TEAM_LEAD')) return 'TEAM_LEAD';
  return 'MEMBER';
};

const isPushEndpoint = (value: unknown): value is string => {
  if (typeof value !== 'string' || value.length > 2000) return false;
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
};
const isKey = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 512;

export const getPushConfig = (_req: Request, res: Response) => {
  const publicKey = getVapidPublicKey();
  return res.json({ enabled: Boolean(publicKey), publicKey });
};

export const subscribe = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.userId;
    const { subscription, timezone } = req.body || {};
    const endpoint = subscription?.endpoint;
    const p256dh = subscription?.keys?.p256dh;
    const auth = subscription?.keys?.auth;

    if (!getVapidPublicKey()) {
      return res.status(503).json({ error: 'Notifications to your device are not switched on for Apraizal yet.' });
    }
    if (!isPushEndpoint(endpoint) || !isKey(p256dh) || !isKey(auth)) {
      return res.status(400).json({ error: 'That subscription is not valid.' });
    }

    const userAgent = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'].slice(0, 300) : null;
    // A device that changes hands (someone else signs in) moves to the person now signed in.
    await prisma.pushSubscription.upsert({
      where: { endpoint },
      create: { userId, endpoint, p256dh, auth, userAgent },
      update: { userId, p256dh, auth, userAgent }
    });

    if (isValidTimeZone(timezone)) {
      await prisma.user.update({ where: { id: userId }, data: { timezone } });
    }

    return res.status(201).json({ success: true });
  } catch (error) {
    console.error('Push subscribe error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

export const unsubscribe = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.userId;
    const endpoint = req.body?.endpoint;
    if (!isPushEndpoint(endpoint)) {
      return res.status(400).json({ error: 'That subscription is not valid.' });
    }
    const result = await prisma.pushSubscription.deleteMany({ where: { endpoint, userId } });
    return res.json({ success: true, count: result.count });
  } catch (error) {
    console.error('Push unsubscribe error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

export const sendTestPush = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.userId;
    if (!getVapidPublicKey()) {
      return res.status(503).json({ error: 'Notifications to your device are not switched on for Apraizal yet.' });
    }
    const devices = await prisma.pushSubscription.count({ where: { userId } });
    if (devices === 0) {
      return res.status(404).json({ error: 'Turn on notifications on this device first.' });
    }
    const result = await pushToUsers([userId], {
      title: 'Apraizal',
      body: 'Notifications are working. You will hear here when work is verified or returned.',
      url: '/settings',
      tag: 'test'
    });
    return res.json({ success: true, ...result });
  } catch (error) {
    console.error('Test push error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

export const getPreferences = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.userId;
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { timezone: true, weeklyPrompts: true, notifyPrefs: true, _count: { select: { pushSubscriptions: true } } }
    });
    if (!user) return res.status(404).json({ error: 'User not found' });
    const role = await roleOf(userId, req.query.orgId);
    return res.json({
      timezone: user.timezone, weeklyPrompts: user.weeklyPrompts, devices: user._count.pushSubscriptions,
      notify: prefsView(readPrefs(user.notifyPrefs), role)
    });
  } catch (error) {
    console.error('Get notification preferences error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

export const updatePreferences = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.userId;
    const { timezone, weeklyPrompts, notify } = req.body || {};
    const data: { timezone?: string; weeklyPrompts?: boolean; notifyPrefs?: object } = {};
    if (timezone !== undefined) {
      if (!isValidTimeZone(timezone)) return res.status(400).json({ error: 'That time zone is not valid.' });
      data.timezone = timezone;
    }
    if (weeklyPrompts !== undefined) {
      if (typeof weeklyPrompts !== 'boolean') return res.status(400).json({ error: 'weeklyPrompts must be true or false.' });
      data.weeklyPrompts = weeklyPrompts;
    }
    if (notify !== undefined) {
      if (!notify || typeof notify !== 'object') return res.status(400).json({ error: 'notify must be a set of choices.' });
      const current = await prisma.user.findUnique({ where: { id: userId }, select: { notifyPrefs: true } });
      const next = applyPatch(readPrefs(current?.notifyPrefs), notify);
      if ('error' in next) return res.status(400).json({ error: next.error });
      data.notifyPrefs = next;
    }
    const user = await prisma.user.update({ where: { id: userId }, data, select: { timezone: true, weeklyPrompts: true, notifyPrefs: true } });
    const role = await roleOf(userId, req.query.orgId);
    return res.json({ timezone: user.timezone, weeklyPrompts: user.weeklyPrompts, notify: prefsView(readPrefs(user.notifyPrefs), role) });
  } catch (error) {
    console.error('Update notification preferences error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
};
