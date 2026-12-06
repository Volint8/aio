import { Request, Response } from 'express';
import { choiceFor, readPrefs, wants, type StaffRole } from '../services/notifyPrefs.logic';
import { PrismaClient } from '@prisma/client';
import { sendTaskAssignmentEmail, sendTaskAlertEmail } from '../services/email.service';
import { normalizeOrgName } from '../utils/org.utils';
import { getAccessibleTeamIds, getMembershipTeamIds, getMembershipWithTeams, uniqueIds } from '../utils/membership.utils';
import { pushForNotifications } from '../services/push.service';

const prisma = new PrismaClient();
const completedTaskStatuses = ['COMPLETED', 'DONE'];

const getPrimaryTeamId = (membership: any) => {
    const teamIds = getMembershipTeamIds(membership);
    return membership?.primaryTeamId || teamIds[0] || null;
};

type TaskView = 'active' | 'deleted';

const resolveTaskView = (view: unknown): TaskView => {
    return view === 'deleted' ? 'deleted' : 'active';
};

const toDateKey = (value: Date | string | null | undefined) => {
    if (!value) return null;
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    return date.toISOString().slice(0, 10);
};

const startOfToday = () => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return today;
};

const findTaskOkrDateViolation = (
    dueDate: Date | string | null | undefined,
    keyResults: Array<{
        title?: string | null;
        okr: {
            title?: string | null;
            periodStart?: Date | string | null;
            periodEnd?: Date | string | null;
        };
    }>
) => {
    const dueDateKey = toDateKey(dueDate);
    if (!dueDateKey) return null;

    for (const keyResult of keyResults) {
        const periodStartKey = toDateKey(keyResult.okr.periodStart);
        const periodEndKey = toDateKey(keyResult.okr.periodEnd);
        const isBeforePeriod = periodStartKey ? dueDateKey < periodStartKey : false;
        const isAfterPeriod = periodEndKey ? dueDateKey > periodEndKey : false;

        if (isBeforePeriod || isAfterPeriod) {
            const okrTitle = keyResult.okr.title || 'selected OKR';
            const periodLabel = `${periodStartKey || 'unknown'} to ${periodEndKey || 'unknown'}`;
            return `Task due date (${dueDateKey}) must fall within the selected OKR period for "${okrTitle}" (${periodLabel}).`;
        }
    }

    return null;
};

const notifyTaskAssignment = async (params: {
    assigneeId: string;
    assignerId: string;
    taskTitle: string;
    organizationId: string;
    organizationName: string;
    dueDate?: Date | null;
    priority?: string | null;
    taskId?: string;
}) => {
    const { assigneeId, assignerId, taskTitle, organizationId, organizationName, dueDate, priority, taskId } = params;

    if (!assigneeId || assigneeId === assignerId) {
        return;
    }

    try {
        const [assignee, assigner] = await Promise.all([
            prisma.user.findUnique({
                where: { id: assigneeId },
                select: { email: true, name: true, notifyPrefs: true, organizations: { where: { organizationId }, select: { role: true } } }
            }),
            prisma.user.findUnique({
                where: { id: assignerId },
                select: { email: true, name: true }
            })
        ]);

        // Create in-app notification
        if (assignee) {
            const created = await prisma.notification.create({
                data: {
                    organizationId,
                    senderId: assignerId,
                    targetType: 'INDIVIDUAL',
                    targetId: assigneeId,
                    type: 'PRIORITY_ALERT',
                    event: 'assigned',
                    message: `New task assigned to you: ${taskTitle}`,
                    link: taskId ? `/tasks/${taskId}` : null
                }
            });
            void pushForNotifications(created, { skipEmail: true });
        }

        // The assignment email has the details, so it replaces the generic one; it follows their email choice.
        const assigneeRole = (assignee?.organizations[0]?.role || 'MEMBER') as StaffRole;
        if (assignee?.email && wants(readPrefs(assignee.notifyPrefs), choiceFor('assigned', assigneeRole), 'email')) {
            await sendTaskAssignmentEmail({
                to: assignee.email,
                assigneeName: assignee.name,
                taskTitle,
                organizationName,
                assignerName: assigner?.name || assigner?.email,
                dueDate,
                priority
            });
        }
    } catch (error) {
        console.error('Task assignment notification failed:', error);
    }
};

const notifyTaskPendingApproval = async (params: {
    taskId: string;
    taskTitle: string;
    organizationId: string;
    actorUserId: string;
}) => {
    const { taskId, taskTitle, organizationId, actorUserId } = params;

    try {
        const actorMembership = await getMembershipWithTeams(prisma, actorUserId, organizationId);
        const actorTeamIds = getMembershipTeamIds(actorMembership);

        const reviewers = await prisma.organizationMember.findMany({
            where: {
                organizationId,
                OR: [
                    { role: 'ADMIN' },
                    ...(actorTeamIds.length > 0
                        ? [{
                            role: 'TEAM_LEAD',
                            OR: [
                                { primaryTeamId: { in: actorTeamIds } },
                                { teamMemberships: { some: { teamId: { in: actorTeamIds } } } }
                            ]
                        }]
                        : [{ role: 'TEAM_LEAD' }])
                ]
            },
            select: { userId: true }
        });

        const targetIds = Array.from(new Set(reviewers.map((reviewer) => reviewer.userId)))
            .filter((targetId) => targetId !== actorUserId);

        const rows = [
            {
                organizationId,
                senderId: actorUserId,
                targetType: 'INDIVIDUAL',
                targetId: actorUserId,
                type: 'PRIORITY_ALERT',
                message: `Task submitted and awaiting approval: ${taskTitle}`,
                link: `/tasks/${taskId}`
            },
            ...targetIds.map((targetId) => ({
                organizationId,
                senderId: actorUserId,
                targetType: 'INDIVIDUAL',
                targetId,
                type: 'PRIORITY_ALERT',
                event: 'submitted',
                message: `Task pending approval: ${taskTitle}`,
                link: '/dashboard'
            }))
        ];
        await prisma.notification.createMany({ data: rows });
        void pushForNotifications(rows);
    } catch (error) {
        console.error('Task approval notification failed:', error);
    }
};

/**
 * A task linked to an OKR alerts whoever verifies its owner's work: the owner's team lead,
 * or the admins for a team lead or a member without one.
 */
const notifyKrLinkedTask = async (params: {
    taskId: string;
    taskTitle: string;
    keyResultTitle: string;
    organizationId: string;
    actorUserId: string;
    actorName: string;
}) => {
    const { taskId, taskTitle, keyResultTitle, organizationId, actorUserId, actorName } = params;
    try {
        const actor = await getMembershipWithTeams(prisma, actorUserId, organizationId);
        if (!actor || actor.role === 'ADMIN') return;
        const teamIds = getMembershipTeamIds(actor);
        const leads = actor.role === 'MEMBER' && teamIds.length > 0
            ? await prisma.organizationMember.findMany({
                where: {
                    organizationId,
                    role: 'TEAM_LEAD',
                    OR: [
                        { primaryTeamId: { in: teamIds } },
                        { teamMemberships: { some: { teamId: { in: teamIds } } } }
                    ]
                },
                select: { userId: true }
            })
            : [];
        const verifiers = leads.length > 0
            ? leads
            : await prisma.organizationMember.findMany({ where: { organizationId, role: 'ADMIN' }, select: { userId: true } });
        const targetIds = Array.from(new Set(verifiers.map((v) => v.userId))).filter((id) => id !== actorUserId);
        if (!targetIds.length) return;
        const rows = targetIds.map((targetId) => ({
            organizationId,
            senderId: actorUserId,
            targetType: 'INDIVIDUAL',
            targetId,
            type: 'PRIORITY_ALERT',
            event: 'okrtask',
            message: `${actorName} added a task to an OKR: ${taskTitle} (${keyResultTitle})`,
            link: `/tasks/${taskId}`
        }));
        await prisma.notification.createMany({ data: rows });
        void pushForNotifications(rows);
    } catch (error) {
        console.error('OKR task notification failed:', error);
    }
};

/** Whoever verifies this person's work: their team lead, or the admins for a lead or a member without one. */
const verifierIdsOf = async (organizationId: string, ownerId: string) => {
    const owner = await getMembershipWithTeams(prisma, ownerId, organizationId);
    if (!owner) return [] as string[];
    const teamIds = getMembershipTeamIds(owner);
    const leads = owner.role === 'MEMBER' && teamIds.length > 0
        ? await prisma.organizationMember.findMany({
            where: {
                organizationId,
                role: 'TEAM_LEAD',
                OR: [
                    { primaryTeamId: { in: teamIds } },
                    { teamMemberships: { some: { teamId: { in: teamIds } } } }
                ]
            },
            select: { userId: true }
        })
        : [];
    const verifiers = leads.length > 0
        ? leads
        : await prisma.organizationMember.findMany({ where: { organizationId, role: 'ADMIN' }, select: { userId: true } });
    return verifiers.map((v) => v.userId).filter((id) => id !== ownerId);
};

/** A comment on a task: the owner, the supporter and whoever verifies the owner's work hear about it. */
const notifyTaskComment = async (params: {
    task: { id: string; title: string; organizationId: string; assigneeId: string | null; supporterId: string | null };
    authorId: string;
    content: string;
}) => {
    const { task, authorId, content } = params;
    try {
        const author = await prisma.user.findUnique({ where: { id: authorId }, select: { name: true, email: true } });
        const verifiers = task.assigneeId ? await verifierIdsOf(task.organizationId, task.assigneeId) : [];
        const targets = Array.from(new Set([task.assigneeId, task.supporterId, ...verifiers]
            .filter((id): id is string => Boolean(id) && id !== authorId)));
        if (!targets.length) return;
        const plain = content.replace(/@\[([^\]]+)\]\(user:[a-f0-9-]+\)/g, '@$1').trim();
        const text = `${author?.name || author?.email || 'Someone'} commented on "${task.title}": ${plain}`;
        const rows = targets.map((targetId) => ({
            organizationId: task.organizationId,
            senderId: authorId,
            targetType: 'INDIVIDUAL',
            targetId,
            type: 'FEEDBACK',
            event: 'comments',
            message: text.length > 500 ? `${text.slice(0, 499)}…` : text,
            link: `/tasks/${task.id}`
        }));
        await prisma.notification.createMany({ data: rows });
        void pushForNotifications(rows);
    } catch (error) {
        console.error('Task comment notification failed:', error);
    }
};

/** Tells the people doing a task that a reviewer verified it or sent it back. */
const notifyTaskDecision = async (params: {
    taskId: string;
    taskTitle: string;
    organizationId: string;
    reviewerId: string;
    decision: 'APPROVED' | 'REJECTED';
    note?: string | null;
    assigneeId?: string | null;
    supporterId?: string | null;
}) => {
    const { taskId, taskTitle, organizationId, reviewerId, decision, note, assigneeId, supporterId } = params;
    try {
        const targets = Array.from(new Set([assigneeId, supporterId].filter((id): id is string => Boolean(id) && id !== reviewerId)));
        if (targets.length === 0) return;
        const reviewer = await prisma.user.findUnique({ where: { id: reviewerId }, select: { name: true, email: true } });
        const reviewerName = reviewer?.name || reviewer?.email || 'Your reviewer';
        const trimmedNote = typeof note === 'string' ? note.trim() : '';
        const message = decision === 'APPROVED'
            ? `${reviewerName} verified "${taskTitle}".`
            : `${reviewerName} returned "${taskTitle}"${trimmedNote ? `: ${trimmedNote}` : '. Open it to see what to change.'}`;
        const rows = targets.map((targetId) => ({
            organizationId,
            senderId: reviewerId,
            targetType: 'INDIVIDUAL',
            targetId,
            type: decision === 'APPROVED' ? 'TASK_VERIFIED' : 'TASK_RETURNED',
            event: 'verified',
            message: message.length > 500 ? `${message.slice(0, 499)}…` : message,
            link: `/tasks/${taskId}`
        }));
        await prisma.notification.createMany({ data: rows });
        void pushForNotifications(rows);
    } catch (error) {
        console.error('Task decision notification failed:', error);
    }
};

/** A completion day for work logged after the fact: a real date, not in the future, and within the last year. */
export const parseCompletionDate = (value: unknown, now = new Date()): { date: Date } | { error: string } => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(value)) {
        return { error: 'Choose the day the work was done.' };
    }
    const date = new Date(value.length === 10 ? `${value}T12:00:00.000Z` : value);
    if (Number.isNaN(date.getTime())) {
        return { error: 'Choose the day the work was done.' };
    }
    // A day of slack covers people whose today is already tomorrow in UTC.
    if (date.getTime() > now.getTime() + 36 * 60 * 60 * 1000) {
        return { error: "The day the work was done can't be in the future." };
    }
    if (date.getTime() < now.getTime() - 366 * 24 * 60 * 60 * 1000) {
        return { error: 'You can log work from the last 12 months.' };
    }
    return { date };
};

const ensureTaskIsActive = (task: { deletedAt: Date | null }) => {
    return !task.deletedAt;
};

/** Evidence links must be ordinary web addresses, so a link can never run script when someone opens it. */
export const parseEvidenceLink = (value: unknown): { url: string } | { error: string } => {
    if (typeof value !== 'string' || !value.trim()) return { error: 'Add the link to your evidence.' };
    let text = value.trim();
    if (!/^[a-z][a-z0-9+.-]*:/i.test(text)) text = `https://${text}`;
    if (text.length > 2000) return { error: 'That link is too long.' };
    try {
        const parsed = new URL(text);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
            return { error: 'Use a web link that starts with https://' };
        }
        if (!parsed.hostname || (!parsed.hostname.includes('.') && parsed.hostname !== 'localhost')) {
            return { error: "That doesn't look like a web link." };
        }
        return { url: parsed.toString() };
    } catch {
        return { error: "That doesn't look like a web link." };
    }
};

const resolveTaskTeamContext = async (params: {
    organizationId: string;
    assigneeId: string;
    supporterId?: string | null;
}) => {
    const { organizationId, assigneeId, supporterId } = params;

    const assigneeMembership = await getMembershipWithTeams(prisma, assigneeId, organizationId);

    if (!assigneeMembership) {
        throw new Error('Assignee is not a member of this organization');
    }
    if (assigneeMembership.role === 'ADMIN') {
        throw new Error('Admin users cannot be assigned as primary assignee');
    }

    let supporterMembership: any = null;
    if (supporterId) {
        if (supporterId === assigneeId) {
            throw new Error('Supporter cannot be the same as primary assignee');
        }

        supporterMembership = await getMembershipWithTeams(prisma, supporterId, organizationId);

        if (!supporterMembership) {
            throw new Error('Supporter is not a member of this organization');
        }
        if (supporterMembership.role === 'ADMIN') {
            throw new Error('Admin users cannot be supporters');
        }
    }

    return {
        assigneeMembership,
        supporterMembership,
        teamIds: uniqueIds([
            ...getMembershipTeamIds(assigneeMembership),
            ...getMembershipTeamIds(supporterMembership)
        ])
    };
};

const enforceMemberAssignmentScope = async (params: {
    actorMembership: any;
    actorUserId: string;
    organizationId: string;
    assigneeId: string;
    supporterId?: string | null;
}) => {
    const { actorMembership, actorUserId, organizationId, assigneeId, supporterId } = params;

    if (actorMembership.role !== 'MEMBER') {
        return;
    }

    const actorTeamIds = getMembershipTeamIds(actorMembership);

    const allowedMemberships = await prisma.organizationMember.findMany({
        where: {
            organizationId,
            OR: actorTeamIds.length > 0
                ? [
                    { userId: actorUserId },
                    {
                        role: { in: ['MEMBER', 'TEAM_LEAD'] },
                        OR: [
                            { primaryTeamId: { in: actorTeamIds } },
                            { teamMemberships: { some: { teamId: { in: actorTeamIds } } } }
                        ]
                    }
                ]
                : [{ userId: actorUserId }]
        },
        select: { userId: true }
    });

    const allowedUserIds = new Set(allowedMemberships.map((m) => m.userId));

    if (!allowedUserIds.has(assigneeId)) {
        throw new Error('Members can only assign tasks to their team members or team lead');
    }

    if (supporterId && !allowedUserIds.has(supporterId)) {
        throw new Error('Members can only select supporters from their team members or team lead');
    }
};

const ensureMembershipOrAssignment = async (userId: string, organizationId: string, task?: { assigneeId?: string | null; supporterId?: string | null }) => {
    const membership = await getMembershipWithTeams(prisma, userId, organizationId);

    if (!membership) {
        // Allow access if the user is explicitly the assignee or supporter on the task
        if (task && (userId === task.assigneeId || userId === task.supporterId)) {
            return { role: 'MEMBER', primaryTeamId: null, teamMemberships: [] } as any;
        }
        return null;
    }

    return membership;
};

const syncTaskTeams = async (taskId: string, teamIds: string[]) => {
    await prisma.taskTeam.deleteMany({ where: { taskId } });
    if (teamIds.length > 0) {
        await prisma.taskTeam.createMany({
            data: teamIds.map((teamId) => ({ taskId, teamId }))
        });
    }
};

export const getTasks = async (req: Request, res: Response) => {
    try {
        const userId = (req as any).user.userId;
        const { organizationId, status, assigneeId, view, clientId } = req.query;
        const taskView = resolveTaskView(view);

        const where: any = {};
        let membership: any = null;

        if (organizationId) {
            membership = await getMembershipWithTeams(prisma, userId, organizationId as string);

            if (!membership) {
                return res.status(403).json({ error: 'Access denied' });
            }

            if (taskView === 'deleted' && membership.role !== 'ADMIN') {
                return res.status(403).json({ error: 'Only admins can view recently deleted tasks' });
            }

            where.organizationId = organizationId;

            const accessibleTeamIds = await getAccessibleTeamIds(prisma, membership);
            if (taskView === 'active' && ['TEAM_LEAD', 'MEMBER'].includes(membership.role)) {
                where.OR = [
                    { assigneeId: userId },
                    { supporterId: userId },
                    ...(accessibleTeamIds.length > 0 ? [{ taskTeams: { some: { teamId: { in: accessibleTeamIds } } } }] : [])
                ];
            }
        } else {
            const memberships = await prisma.organizationMember.findMany({
                where: { userId }
            });

            if (taskView === 'deleted') {
                const adminOrgIds = memberships.filter((m) => m.role === 'ADMIN').map((m) => m.organizationId);
                where.organizationId = {
                    in: adminOrgIds
                };
            } else {
                where.organizationId = {
                    in: memberships.map((m) => m.organizationId)
                };
            }
        }

        if (taskView === 'deleted') {
            where.deletedAt = { not: null };
        } else {
            where.deletedAt = null;
        }

        if (status && taskView === 'active') {
            where.status = status;
        }

        if (assigneeId) {
            where.assigneeId = assigneeId;
        }
        if (clientId) {
            where.project = {
                clientId: clientId as string
            };
        }

        const tasks = await prisma.task.findMany({
            where,
            include: {
                createdBy: {
                    select: {
                        id: true,
                        email: true,
                        name: true
                    }
                },
                assignee: {
                    select: {
                        id: true,
                        email: true,
                        name: true
                    }
                },
                supporter: {
                    select: {
                        id: true,
                        email: true,
                        name: true
                    }
                },
                organization: {
                    select: {
                        id: true,
                        name: true
                    }
                },
                comments: {
                    include: {
                        user: {
                            select: {
                                id: true,
                                email: true,
                                name: true
                            }
                        }
                    },
                    orderBy: {
                        createdAt: 'desc'
                    }
                },
                attachments: true,
                krImpacts: {
                    include: {
                        okrKeyResult: {
                            select: {
                                id: true,
                                title: true,
                                metricName: true,
                                metricUnit: true,
                                targetValue: true,
                                weight: true,
                                okr: {
                                    select: {
                                        id: true,
                                        title: true
                                    }
                                }
                            }
                        }
                    }
                },
                taskTeams: {
                    include: {
                        team: {
                            select: {
                                id: true,
                                name: true
                            }
                        }
                    }
                }
            },
            orderBy: taskView === 'deleted'
                ? { deletedAt: 'desc' }
                : { createdAt: 'desc' }
        });

        res.json(tasks);
    } catch (error) {
        console.error('Get tasks error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};

export const createTask = async (req: Request, res: Response) => {
    try {
        const userId = (req as any).user.userId;
        const { title, description, organizationId, assigneeId, supporterId, dueDate, priority, alertTeamLead, keyResultId, status, completedAt } = req.body;
        const normalizedAssigneeId = assigneeId === '' ? null : assigneeId;
        const normalizedSupporterId = supporterId === '' ? null : supporterId;

        if (!title || !organizationId || !normalizedAssigneeId) {
            return res.status(400).json({ error: 'Title, organization and assignee are required' });
        }

        // Work logged after the fact: it is already done, so it goes straight to review with the day it was finished.
        const loggedCompletion = completedAt !== undefined && completedAt !== null && completedAt !== ''
            ? parseCompletionDate(completedAt)
            : null;
        if (loggedCompletion && 'error' in loggedCompletion) {
            return res.status(400).json({ error: loggedCompletion.error });
        }
        const loggedAt = loggedCompletion ? loggedCompletion.date : null;

        const membership = await prisma.organizationMember.findUnique({
            where: {
                userId_organizationId: {
                    userId,
                    organizationId
                }
            },
            include: {
                user: { select: { name: true } }
            }
        });

        if (!membership) {
            return res.status(403).json({ error: 'Access denied' });
        }

        const taskDueDate = dueDate ? new Date(dueDate) : null;
        const linkedKeyResult = keyResultId
            ? await prisma.okrKeyResult.findUnique({
                where: { id: keyResultId },
                include: {
                    okr: {
                        select: {
                            organizationId: true,
                            title: true,
                            periodStart: true,
                            periodEnd: true
                        }
                    }
                }
            })
            : null;

        if (keyResultId && (!linkedKeyResult || linkedKeyResult.okr.organizationId !== organizationId)) {
            return res.status(400).json({ error: 'Selected key result is invalid for this organization' });
        }

        const dateViolation = linkedKeyResult
            ? findTaskOkrDateViolation(taskDueDate, [linkedKeyResult])
            : null;
        if (dateViolation) {
            return res.status(400).json({ error: dateViolation });
        }

        const { teamIds } = await resolveTaskTeamContext({
            organizationId,
            assigneeId: normalizedAssigneeId,
            supporterId: normalizedSupporterId
        });

        await enforceMemberAssignmentScope({
            actorMembership: membership,
            actorUserId: userId,
            organizationId,
            assigneeId: normalizedAssigneeId,
            supporterId: normalizedSupporterId
        });

        const isDelegated = normalizedAssigneeId && normalizedAssigneeId !== userId;
        const alertTeamLeadValue = isDelegated ? true : (alertTeamLead ? true : false);

        const initialStatus = loggedAt ? 'COMPLETED' : (status || 'TODO');
        const isReviewer = ['ADMIN', 'TEAM_LEAD'].includes(membership.role);
        let finalStatus = initialStatus;
        let finalApprovalStatus = 'NOT_SUBMITTED';

        if (initialStatus === 'COMPLETED' || initialStatus === 'DONE' || initialStatus === 'IN_REVIEW') {
            finalStatus = isReviewer ? 'DONE' : 'IN_REVIEW';
            finalApprovalStatus = 'PENDING';
        } else if (alertTeamLeadValue) {
            finalApprovalStatus = 'PENDING';
        }

        const task = await prisma.$transaction(async (tx) => {
            const created = await tx.task.create({
                data: {
                    title,
                    description,
                    organizationId,
                    createdByUserId: userId,
                    assigneeId: normalizedAssigneeId,
                    supporterId: normalizedSupporterId,
                    dueDate: taskDueDate,
                    priority: priority || 'LOW',
                    status: finalStatus,
                    alertTeamLead: alertTeamLeadValue,
                    approvalStatus: finalApprovalStatus,
                    ...(loggedAt
                        ? { completedAt: loggedAt, loggedAfterFact: true }
                        : finalApprovalStatus === 'PENDING' && ['IN_REVIEW', 'DONE'].includes(finalStatus) ? { completedAt: new Date() } : {})
                }
            });

            await tx.activityLog.create({
                data: {
                    taskId: created.id,
                    userId,
                    action: 'TASK_CREATED',
                    description: loggedAt ? `Logged after the fact, done on ${loggedAt.toISOString().slice(0, 10)}` : 'Task created',
                    metadata: { initialStatus: finalStatus, ...(loggedAt ? { loggedAfterFact: true, completedAt: loggedAt.toISOString() } : {}) }
                }
            });

            if (teamIds.length > 0) {
                await tx.taskTeam.createMany({
                    data: teamIds.map((teamId) => ({ taskId: created.id, teamId }))
                });
            }

            if (linkedKeyResult) {
                await tx.taskKrImpact.create({
                    data: {
                        taskId: created.id,
                        okrKeyResultId: linkedKeyResult.id,
                        actualValue: 0
                    }
                });
            }

            return tx.task.findUnique({
                where: { id: created.id },
                include: {
                    createdBy: { select: { id: true, email: true, name: true } },
                    assignee: { select: { id: true, email: true, name: true } },
                    supporter: { select: { id: true, email: true, name: true } },
                    organization: { select: { id: true, name: true } },
                    krImpacts: {
                        include: {
                            okrKeyResult: {
                                select: {
                                    id: true,
                                    title: true,
                                    metricName: true,
                                    metricUnit: true,
                                    targetValue: true,
                                    weight: true,
                                    okr: { select: { id: true, title: true } }
                                }
                            }
                        }
                    },
                    taskTeams: { include: { team: { select: { id: true, name: true } } } }
                }
            });
        });

        await notifyTaskAssignment({
            assigneeId: task?.assignee?.id || '',
            assignerId: userId,
            taskTitle: task?.title || title,
            organizationId: organizationId,
            organizationName: task?.organization?.name || '',
            dueDate: task?.dueDate,
            priority: task?.priority,
            taskId: task?.id
        });

        if (task && !isReviewer && finalStatus === 'IN_REVIEW' && finalApprovalStatus === 'PENDING') {
            void notifyTaskPendingApproval({
                taskId: task.id,
                taskTitle: task.title,
                organizationId,
                actorUserId: userId
            });
        }

        // Someone's own new task that moves an OKR: whoever verifies their work hears about it.
        if (task && linkedKeyResult && !isDelegated) {
            void notifyKrLinkedTask({
                taskId: task.id,
                taskTitle: task.title,
                keyResultTitle: linkedKeyResult.title,
                organizationId,
                actorUserId: userId,
                actorName: membership.user?.name || 'Someone'
            });
        }

        // emit socket event for real-time updates
        try {
            const io = (global as any).io;
            if (io && organizationId) {
                io.to(`org:${organizationId}`).emit('task:created', task);
            }
        } catch (e) {
            console.error('Emit task created failed', e);
        }

        // Send alert to team leads if requested
        if (alertTeamLead && membership.role !== 'TEAM_LEAD' && membership.role !== 'ADMIN') {
            const teamLeads = await prisma.organizationMember.findMany({
                where: { organizationId, role: 'TEAM_LEAD' },
                include: { user: { select: { email: true, name: true } } }
            });

            for (const lead of teamLeads) {
                try {
                    await sendTaskAlertEmail({
                        to: lead.user.email,
                        taskTitle: title,
                        taskDescription: description,
                        creatorName: membership.user?.name || 'A team member',
                        organizationName: task?.organization?.name || ''
                    });
                } catch (alertErr) {
                    console.error('Failed to send task alert:', alertErr);
                }
            }
        }

        res.status(201).json(task);
    } catch (error: any) {
        console.error('Create task error:', error);
        const message = error instanceof Error ? error.message : 'Internal server error';
        res.status(message === 'Internal server error' ? 500 : 400).json({ error: message });
    }
};

export const getTaskById = async (req: Request, res: Response) => {
    try {
        const userId = (req as any).user.userId;
        const id = req.params.id as string;

        const task = await prisma.task.findUnique({
            where: { id: id },
            include: {
                createdBy: {
                    select: {
                        id: true,
                        email: true,
                        name: true
                    }
                },
                assignee: {
                    select: {
                        id: true,
                        email: true,
                        name: true
                    }
                },
                supporter: {
                    select: {
                        id: true,
                        email: true,
                        name: true
                    }
                },
                organization: {
                    select: {
                        id: true,
                        name: true
                    }
                },
                comments: {
                    include: {
                        user: {
                            select: {
                                id: true,
                                email: true,
                                name: true
                            }
                        }
                    },
                    orderBy: {
                        createdAt: 'desc'
                    }
                },
                attachments: true,
                krImpacts: {
                    include: {
                        okrKeyResult: {
                            select: {
                                id: true,
                                title: true,
                                metricName: true,
                                metricUnit: true,
                                targetValue: true,
                                weight: true,
                                okr: {
                                    select: {
                                        id: true,
                                        title: true
                                    }
                                }
                            }
                        }
                    }
                },
                taskTeams: {
                    include: {
                        team: {
                            select: {
                                id: true,
                                name: true
                            }
                        }
                    }
                }
            }
        });

        if (!task || task.deletedAt) {
            return res.status(404).json({ error: 'Task not found' });
        }

        let membership = await ensureMembershipOrAssignment(userId, task.organizationId, task as any);
        if (!membership) {
            return res.status(403).json({ error: 'Access denied' });
        }

        res.json(task);
    } catch (error) {
        console.error('Get task by ID error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};

export const updateTask = async (req: Request, res: Response) => {
    try {
        const userId = (req as any).user.userId;
        const id = req.params.id as string;
        const { title, description, status, assigneeId, supporterId, dueDate, priority, approvalAction, approvalNotes, alertTeamLead } = req.body;
        const hasAssigneeUpdate = assigneeId !== undefined;
        const normalizedAssigneeId = assigneeId === '' ? null : assigneeId;
        const hasSupporterUpdate = supporterId !== undefined;
        const normalizedSupporterId = supporterId === '' ? null : supporterId;

        const task = await prisma.task.findUnique({
            where: { id: id }
        });

        if (!task) {
            return res.status(404).json({ error: 'Task not found' });
        }

        if (!ensureTaskIsActive(task)) {
            return res.status(400).json({ error: 'Task is in Recently Deleted' });
        }

        let membership = await ensureMembershipOrAssignment(userId, task.organizationId, task as any);
        if (!membership) {
            return res.status(403).json({ error: 'Access denied' });
        }

        const isReviewer = ['ADMIN', 'TEAM_LEAD'].includes(membership.role);
        const nextApprovalPatch: any = {};
        if (approvalAction) {
            if (!isReviewer) {
                return res.status(403).json({ error: 'Only admins or team leads can review completed tasks' });
            }
            if (!['APPROVE', 'REJECT'].includes(approvalAction)) {
                return res.status(400).json({ error: 'Invalid approval action' });
            }
            const canBeReviewed = task.status === 'COMPLETED' || task.status === 'DONE' || task.status === 'IN_REVIEW' || task.approvalStatus === 'PENDING' || task.alertTeamLead;
            if (!canBeReviewed) {
                return res.status(400).json({ error: 'Only completed tasks pending approval or tasks requiring team lead review can be reviewed' });
            }
        }

        // Verified work is settled: only a reviewer can reopen it.
        if (status && status !== task.status && !isReviewer && task.approvalStatus === 'APPROVED') {
            return res.status(403).json({ error: 'This task is verified. Ask your team lead if it needs reopening.' });
        }

        if (status) {
            if (status === 'COMPLETED' || status === 'DONE' || status === 'IN_REVIEW') {
                let finalStatus = 'IN_REVIEW';
                let finalApproval = 'PENDING';
                let approvedById = null;
                let approvedAt = null;

                if (status === 'IN_REVIEW') {
                    finalStatus = 'IN_REVIEW';
                    finalApproval = 'PENDING';
                } else if (status === 'DONE') {
                    finalStatus = isReviewer ? 'DONE' : 'IN_REVIEW';
                    finalApproval = isReviewer ? 'APPROVED' : 'PENDING';
                    approvedById = isReviewer ? userId : null;
                    approvedAt = isReviewer ? new Date() : null;
                } else if (status === 'COMPLETED') {
                    finalStatus = isReviewer ? 'DONE' : 'IN_REVIEW';
                    finalApproval = isReviewer ? 'APPROVED' : 'PENDING';
                    approvedById = isReviewer ? userId : null;
                    approvedAt = isReviewer ? new Date() : null;
                }

                nextApprovalPatch.status = finalStatus;
                nextApprovalPatch.approvalStatus = finalApproval;
                nextApprovalPatch.approvedById = approvedById;
                nextApprovalPatch.approvedAt = approvedAt;
                nextApprovalPatch.approvalNotes = null;
                nextApprovalPatch.completedAt = task.completedAt ?? new Date();
                if (finalStatus === 'IN_REVIEW') {
                    nextApprovalPatch.alertTeamLead = true;
                }
            } else {
                nextApprovalPatch.status = status;
                // Back to open work: it isn't finished any more (a day logged after the fact is kept).
                if (!task.loggedAfterFact) nextApprovalPatch.completedAt = null;
                nextApprovalPatch.approvalStatus = 'NOT_SUBMITTED';
                nextApprovalPatch.approvedById = null;
                nextApprovalPatch.approvedAt = null;
                nextApprovalPatch.approvalNotes = null;
            }
        }

        const nextAssigneeId = hasAssigneeUpdate ? normalizedAssigneeId : task.assigneeId;
        const isDelegated = nextAssigneeId && nextAssigneeId !== task.createdByUserId;
        const alertTeamLeadValue = isDelegated ? true : (alertTeamLead !== undefined ? !!alertTeamLead : (nextApprovalPatch.alertTeamLead !== undefined ? nextApprovalPatch.alertTeamLead : task.alertTeamLead));

        nextApprovalPatch.alertTeamLead = alertTeamLeadValue;
        if (alertTeamLeadValue && (nextApprovalPatch.approvalStatus === undefined || nextApprovalPatch.approvalStatus === 'NOT_SUBMITTED' || nextApprovalPatch.approvalStatus === 'REJECTED')) {
            const currentApproval = nextApprovalPatch.approvalStatus !== undefined ? nextApprovalPatch.approvalStatus : task.approvalStatus;
            if (currentApproval === 'NOT_SUBMITTED' || currentApproval === 'REJECTED') {
                nextApprovalPatch.approvalStatus = 'PENDING';
            }
        } else if (!alertTeamLeadValue && (nextApprovalPatch.approvalStatus === undefined || nextApprovalPatch.approvalStatus === 'PENDING')) {
            const currentApproval = nextApprovalPatch.approvalStatus !== undefined ? nextApprovalPatch.approvalStatus : task.approvalStatus;
            if (currentApproval === 'PENDING') {
                nextApprovalPatch.approvalStatus = 'NOT_SUBMITTED';
            }
        }

        if (approvalAction === 'APPROVE') {
            nextApprovalPatch.status = 'DONE';
            nextApprovalPatch.approvalStatus = 'APPROVED';
            nextApprovalPatch.approvedById = userId;
            nextApprovalPatch.approvedAt = new Date();
            nextApprovalPatch.approvalNotes = approvalNotes || null;
        } else if (approvalAction === 'REJECT') {
            nextApprovalPatch.status = 'IN_PROGRESS';
            nextApprovalPatch.approvalStatus = 'REJECTED';
            nextApprovalPatch.approvedById = userId;
            nextApprovalPatch.approvedAt = new Date();
            nextApprovalPatch.approvalNotes = approvalNotes || null;
        }


        const nextSupporterId = hasSupporterUpdate ? normalizedSupporterId : task.supporterId;
        const shouldRecalculateTeams = hasAssigneeUpdate || hasSupporterUpdate;
        let teamIds: string[] | null = null;

        if (dueDate !== undefined) {
            const existingLinkedKeyResults = await prisma.okrKeyResult.findMany({
                where: {
                    impacts: { some: { taskId: id } }
                },
                include: {
                    okr: {
                        select: {
                            title: true,
                            periodStart: true,
                            periodEnd: true
                        }
                    }
                }
            });
            const dateViolation = findTaskOkrDateViolation(
                dueDate ? new Date(dueDate) : null,
                existingLinkedKeyResults
            );
            if (dateViolation) {
                return res.status(400).json({ error: dateViolation });
            }
        }

        if (shouldRecalculateTeams) {
            if (!nextAssigneeId) {
                return res.status(400).json({ error: 'Primary assignee is required' });
            }

            await enforceMemberAssignmentScope({
                actorMembership: membership,
                actorUserId: userId,
                organizationId: task.organizationId,
                assigneeId: nextAssigneeId,
                supporterId: nextSupporterId
            });

            const resolved = await resolveTaskTeamContext({
                organizationId: task.organizationId,
                assigneeId: nextAssigneeId,
                supporterId: nextSupporterId
            });
            teamIds = resolved.teamIds;
        }

        const updatedTask = await prisma.$transaction(async (tx) => {
            const updated = await tx.task.update({
                where: { id: id },
                data: {
                    ...(title && { title }),
                    ...(description !== undefined && { description }),
                    ...(status && { status }),
                    ...nextApprovalPatch,
                    ...(hasAssigneeUpdate && { assigneeId: normalizedAssigneeId }),
                    ...(hasSupporterUpdate && { supporterId: normalizedSupporterId }),
                    ...(dueDate !== undefined && { dueDate: dueDate ? new Date(dueDate) : null }),
                    ...(priority && { priority })
                }
            });

            // Log activity for changes
            const activityEntries: Array<{ action: string; description: string; metadata?: any }> = [];

            const formatStatusForLog = (s: string) => {
                if (s === 'CREATED' || s === 'TODO') return 'To Do';
                if (s === 'IN_PROGRESS') return 'In Progress';
                if (s === 'IN_REVIEW') return 'In Review';
                if (s === 'ON_HOLD') return 'On Hold';
                if (s === 'COMPLETED' || s === 'DONE') return 'Done';
                if (s === 'CANCELLED') return 'Cancelled';
                return s.replace(/_/g, ' ');
            };

            if (status && status !== task.status) {
                activityEntries.push({
                    action: 'STATUS_CHANGED',
                    description: `Status changed from ${formatStatusForLog(task.status)} to ${formatStatusForLog(status)}`,
                    metadata: { oldStatus: task.status, newStatus: status }
                });
            }

            if (approvalAction) {
                activityEntries.push({
                    action: 'TASK_UPDATED',
                    description: `Completion ${approvalAction === 'APPROVE' ? 'approved' : 'rejected'}`,
                    metadata: {
                        field: 'approvalStatus',
                        oldApprovalStatus: task.approvalStatus,
                        newApprovalStatus: nextApprovalPatch.approvalStatus,
                        approvalNotes: approvalNotes || null
                    }
                });
            }

            if (hasAssigneeUpdate && normalizedAssigneeId !== task.assigneeId) {
                activityEntries.push({
                    action: 'ASSIGNEE_CHANGED',
                    description: `Assignee changed`,
                    metadata: { oldAssigneeId: task.assigneeId, newAssigneeId: normalizedAssigneeId }
                });
            }

            if (hasSupporterUpdate && normalizedSupporterId !== task.supporterId) {
                activityEntries.push({
                    action: 'SUPPORTER_CHANGED',
                    description: `Supporter changed`,
                    metadata: { oldSupporterId: task.supporterId, newSupporterId: normalizedSupporterId }
                });
            }

            if (priority && priority !== task.priority) {
                activityEntries.push({
                    action: 'TASK_UPDATED',
                    description: `Priority changed from ${task.priority} to ${priority}`,
                    metadata: { oldPriority: task.priority, newPriority: priority }
                });
            }

            if (dueDate !== undefined) {
                const oldDue = task.dueDate ? new Date(task.dueDate).toISOString() : null;
                const newDue = dueDate ? new Date(dueDate).toISOString() : null;
                if (oldDue !== newDue) {
                    activityEntries.push({
                        action: 'TASK_UPDATED',
                        description: `Due date changed`,
                        metadata: { oldDueDate: oldDue, newDueDate: newDue }
                    });
                }
            }

            if (description !== undefined && description !== task.description) {
                activityEntries.push({
                    action: 'TASK_UPDATED',
                    description: 'Description updated',
                    metadata: { field: 'description' }
                });
            }

            if (title && title !== task.title) {
                activityEntries.push({
                    action: 'TASK_UPDATED',
                    description: 'Title updated',
                    metadata: { field: 'title' }
                });
            }

            // Create activity logs
            for (const entry of activityEntries) {
                await tx.activityLog.create({
                    data: {
                        taskId: id,
                        userId,
                        action: entry.action,
                        description: entry.description,
                        metadata: entry.metadata
                    }
                });
            }

            if (shouldRecalculateTeams) {
                await tx.taskTeam.deleteMany({ where: { taskId: updated.id } });
                if (teamIds && teamIds.length > 0) {
                    await tx.taskTeam.createMany({
                        data: teamIds.map((teamId) => ({ taskId: updated.id, teamId }))
                    });
                }
            }

            return tx.task.findUnique({
                where: { id: updated.id },
                include: {
                    createdBy: { select: { id: true, email: true, name: true } },
                    assignee: { select: { id: true, email: true, name: true } },
                    supporter: { select: { id: true, email: true, name: true } },
                    organization: { select: { id: true, name: true } },
                    krImpacts: {
                        include: {
                            okrKeyResult: {
                                select: {
                                    id: true,
                                    title: true,
                                    metricName: true,
                                    metricUnit: true,
                                    targetValue: true,
                                    weight: true,
                                    okr: { select: { id: true, title: true } }
                                }
                            }
                        }
                    },
                    taskTeams: { include: { team: { select: { id: true, name: true } } } }
                }
            });
        });

        if (hasAssigneeUpdate && normalizedAssigneeId && normalizedAssigneeId !== task.assigneeId) {
            await notifyTaskAssignment({
                assigneeId: normalizedAssigneeId,
                assignerId: userId,
                taskTitle: updatedTask?.title || task.title,
                organizationId: task.organizationId,
                organizationName: updatedTask?.organization?.name || '',
                dueDate: updatedTask?.dueDate,
                priority: updatedTask?.priority,
                taskId: task.id
            });
        }

        if (
            ['COMPLETED', 'DONE', 'IN_REVIEW'].includes(status) &&
            !isReviewer &&
            updatedTask?.approvalStatus === 'PENDING'
        ) {
            void notifyTaskPendingApproval({
                taskId: updatedTask.id,
                taskTitle: updatedTask.title,
                organizationId: task.organizationId,
                actorUserId: userId
            });
        }

        if (updatedTask && (approvalAction === 'APPROVE' || approvalAction === 'REJECT')) {
            void notifyTaskDecision({
                taskId: updatedTask.id,
                taskTitle: updatedTask.title,
                organizationId: task.organizationId,
                reviewerId: userId,
                decision: approvalAction === 'APPROVE' ? 'APPROVED' : 'REJECTED',
                note: approvalNotes,
                assigneeId: updatedTask.assigneeId,
                supporterId: updatedTask.supporterId
            });
        }

        // Notify assignee if edits were made by another user (e.g. team lead or creator)
        if (updatedTask && task.assigneeId && userId !== task.assigneeId) {
            const titleChanged = title && title !== task.title;
            const descriptionChanged = description !== undefined && description !== task.description;
            const priorityChanged = priority && priority !== task.priority;
            const dueDateChanged = dueDate !== undefined && (task.dueDate ? new Date(task.dueDate).getTime() : null) !== (dueDate ? new Date(dueDate).getTime() : null);
            const supporterChanged = hasSupporterUpdate && normalizedSupporterId !== task.supporterId;
            const assigneeChanged = hasAssigneeUpdate && normalizedAssigneeId !== task.assigneeId;

            if (titleChanged || descriptionChanged || priorityChanged || dueDateChanged || supporterChanged || assigneeChanged) {
                try {
                    const modifierUser = await prisma.user.findUnique({
                        where: { id: userId },
                        select: { name: true, email: true }
                    });
                    const modifierName = modifierUser?.name || modifierUser?.email || 'a reviewer';

                    const created = await prisma.notification.create({
                        data: {
                            organizationId: task.organizationId,
                            senderId: userId,
                            targetType: 'INDIVIDUAL',
                            targetId: task.assigneeId,
                            type: 'PRIORITY_ALERT',
                            message: `Your task "${updatedTask.title}" was modified by ${modifierName}.`,
                            link: `/tasks/${task.id}`
                        }
                    });
                    void pushForNotifications(created);
                } catch (notifErr) {
                    console.error('Failed to send modification notification:', notifErr);
                }
            }
        }

        // emit socket event for real-time updates
        try {
            const io = (global as any).io;
            if (io && task.organizationId) {
                io.to(`org:${task.organizationId}`).emit('task:updated', updatedTask);
            }
        } catch (e) {
            console.error('Emit task updated failed', e);
        }

        res.json(updatedTask);
    } catch (error: any) {
        console.error('Update task error:', error);
        const message = error instanceof Error ? error.message : 'Internal server error';
        res.status(message === 'Internal server error' ? 500 : 400).json({ error: message });
    }
};

export const deleteTask = async (req: Request, res: Response) => {
    try {
        const userId = (req as any).user.userId;
        const id = req.params.id as string;

        const task = await prisma.task.findUnique({
            where: { id: id }
        });

        if (!task) {
            return res.status(404).json({ error: 'Task not found' });
        }

        const membership = await prisma.organizationMember.findUnique({
            where: {
                userId_organizationId: {
                    userId,
                    organizationId: task.organizationId
                }
            }
        });

        if (!membership) {
            return res.status(403).json({ error: 'Access denied' });
        }

        let isAuthorized = membership.role === 'ADMIN' || task.createdByUserId === userId;

        if (!isAuthorized && membership.role === 'TEAM_LEAD') {
            const ledTeams = await prisma.team.findMany({
                where: {
                    organizationId: task.organizationId,
                    leadUserId: userId
                },
                select: { id: true }
            });
            const ledTeamIds = ledTeams.map(t => t.id);

            if (ledTeamIds.length > 0) {
                const taskTeamCount = await prisma.taskTeam.count({
                    where: {
                        taskId: task.id,
                        teamId: { in: ledTeamIds }
                    }
                });

                if (taskTeamCount > 0) {
                    isAuthorized = true;
                } else {
                    if (task.assigneeId) {
                        const assigneeMembershipCount = await prisma.organizationMember.count({
                            where: {
                                userId: task.assigneeId,
                                organizationId: task.organizationId,
                                OR: [
                                    { primaryTeamId: { in: ledTeamIds } },
                                    { teamMemberships: { some: { teamId: { in: ledTeamIds } } } }
                                ]
                            }
                        });
                        if (assigneeMembershipCount > 0) {
                            isAuthorized = true;
                        }
                    }

                    if (!isAuthorized && task.createdByUserId) {
                        const creatorMembershipCount = await prisma.organizationMember.count({
                            where: {
                                userId: task.createdByUserId,
                                organizationId: task.organizationId,
                                OR: [
                                    { primaryTeamId: { in: ledTeamIds } },
                                    { teamMemberships: { some: { teamId: { in: ledTeamIds } } } }
                                ]
                            }
                        });
                        if (creatorMembershipCount > 0) {
                            isAuthorized = true;
                        }
                    }
                }
            }
        }

        if (!isAuthorized) {
            return res.status(403).json({ error: 'Only admins, the task creator, or their team lead can delete this task' });
        }

        if (task.deletedAt) {
            return res.status(400).json({ error: 'Task already deleted' });
        }

        const updated = await prisma.task.update({
            where: { id: id },
            data: {
                deletedAt: new Date(),
                deletedById: userId
            }
        });
        // emit socket event for deletion
        try {
            const io = (global as any).io;
            if (io && updated.organizationId) {
                io.to(`org:${updated.organizationId}`).emit('task:deleted', { id: updated.id });
            }
        } catch (e) {
            console.error('Emit task deleted failed', e);
        }

        res.json({ message: 'Task moved to Recently Deleted' });
    } catch (error) {
        console.error('Delete task error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};

export const restoreTask = async (req: Request, res: Response) => {
    try {
        const userId = (req as any).user.userId;
        const id = req.params.id as string;

        const task = await prisma.task.findUnique({
            where: { id }
        });

        if (!task) {
            return res.status(404).json({ error: 'Task not found' });
        }

        const membership = await prisma.organizationMember.findUnique({
            where: {
                userId_organizationId: {
                    userId,
                    organizationId: task.organizationId
                }
            }
        });

        if (!membership || membership.role !== 'ADMIN') {
            return res.status(403).json({ error: 'Only admins can restore tasks' });
        }

        if (!task.deletedAt) {
            return res.status(400).json({ error: 'Task is not deleted' });
        }

        const restoredTask = await prisma.task.update({
            where: { id },
            data: {
                deletedAt: null,
                deletedById: null
            },
            include: {
                assignee: {
                    select: {
                        id: true,
                        email: true,
                        name: true
                    }
                },
                organization: {
                    select: {
                        id: true,
                        name: true
                    }
                },
                comments: {
                    include: {
                        user: {
                            select: {
                                id: true,
                                email: true,
                                name: true
                            }
                        }
                    },
                    orderBy: {
                        createdAt: 'desc'
                    }
                },
                attachments: true,
                krImpacts: {
                    include: {
                        okrKeyResult: {
                            select: {
                                id: true,
                                title: true,
                                metricName: true,
                                metricUnit: true,
                                targetValue: true,
                                weight: true,
                                okr: { select: { id: true, title: true } }
                            }
                        }
                    }
                },
                taskTeams: {
                    include: {
                        team: {
                            select: {
                                id: true,
                                name: true
                            }
                        }
                    }
                }
            }
        });

        res.json(restoredTask);
    } catch (error) {
        console.error('Restore task error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};

export const addComment = async (req: Request, res: Response) => {
    try {
        const userId = (req as any).user.userId;
        const id = req.params.id as string;
        const { content } = req.body;

        if (!content) {
            return res.status(400).json({ error: 'Comment content is required' });
        }

        const task = await prisma.task.findUnique({
            where: { id: id },
            include: { organization: true }
        });

        if (!task) {
            return res.status(404).json({ error: 'Task not found' });
        }

        if (!ensureTaskIsActive(task)) {
            return res.status(400).json({ error: 'Task is in Recently Deleted' });
        }

        let membership = await ensureMembershipOrAssignment(userId, task.organizationId, task as any);
        if (!membership) {
            return res.status(403).json({ error: 'Access denied' });
        }

        // Extract @mentions from content
        const mentionRegex = /@\[([^\]]+)\]\(user:([a-f0-9-]+)\)/g;
        const mentionedUserIds = new Set<string>();
        let match;
        while ((match = mentionRegex.exec(content)) !== null) {
            mentionedUserIds.add(match[2]);
        }

        const comment = await prisma.comment.create({
            data: {
                content,
                taskId: id,
                userId
            },
            include: {
                user: {
                    select: {
                        id: true,
                        email: true,
                        name: true
                    }
                }
            }
        });

        // Log activity
        await prisma.activityLog.create({
            data: {
                taskId: id,
                userId,
                action: 'COMMENT_ADDED',
                description: 'Added a comment',
                metadata: { commentId: comment.id }
            }
        });

        void notifyTaskComment({ task, authorId: userId, content });

        // Send notifications to mentioned users
        if (mentionedUserIds.size > 0) {
            const mentionedUsers = await prisma.user.findMany({
                where: { id: { in: Array.from(mentionedUserIds) } },
                select: { email: true, name: true }
            });

            const currentUser = await prisma.user.findUnique({
                where: { id: userId },
                select: { name: true }
            });

            for (const mentionedUser of mentionedUsers) {
                if (mentionedUser.email) {
                    await sendTaskAssignmentEmail({
                        to: mentionedUser.email,
                        assigneeName: mentionedUser.name,
                        taskTitle: task.title,
                        organizationName: task.organization.name,
                        assignerName: currentUser?.name || 'Someone',
                        dueDate: task.dueDate,
                        priority: task.priority
                    }).catch(() => { }); // Silent fail for notifications
                }
            }
        }

        res.status(201).json(comment);
    } catch (error) {
        console.error('Add comment error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};

export const getStats = async (req: Request, res: Response) => {
    try {
        const userId = (req as any).user.userId;
        const { organizationId, clientId } = req.query;

        let where: any = { deletedAt: null };
        let membership: any = null;

        if (organizationId) {
            membership = await getMembershipWithTeams(prisma, userId, organizationId as string);

            if (!membership) {
                return res.status(403).json({ error: 'Access denied' });
            }

            where.organizationId = organizationId;

            const accessibleTeamIds = await getAccessibleTeamIds(prisma, membership);
            if (['TEAM_LEAD', 'MEMBER'].includes(membership.role)) {
                where.OR = [
                    { assigneeId: userId },
                    { supporterId: userId },
                    ...(accessibleTeamIds.length > 0 ? [{ taskTeams: { some: { teamId: { in: accessibleTeamIds } } } }] : [])
                ];
            }
        } else {
            const memberships = await prisma.organizationMember.findMany({
                where: { userId }
            });
            where.organizationId = {
                in: memberships.map(m => m.organizationId)
            };
        }

        if (clientId) {
            where.project = {
                clientId: clientId as string
            };
        }

        const overdueCutoff = startOfToday();
        const [pending, ongoing, completed, overdue, onHold, myTasks] = await Promise.all([
            prisma.task.count({ where: { ...where, status: 'CREATED' } }),
            prisma.task.count({ where: { ...where, status: 'IN_PROGRESS' } }),
            prisma.task.count({ where: { ...where, status: { in: completedTaskStatuses } } }),
            prisma.task.count({
                where: {
                    ...where,
                    status: { notIn: [...completedTaskStatuses, 'ON_HOLD'] },
                    dueDate: { lt: overdueCutoff }
                }
            }),
            prisma.task.count({ where: { ...where, status: 'ON_HOLD' } }),
            prisma.task.count({ where: { ...where, assigneeId: userId } })
        ]);

        res.json({
            pending,
            ongoing,
            completed,
            overdue,
            onHold,
            myTasks,
            total: pending + ongoing + completed
        });
    } catch (error) {
        console.error('Get stats error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};

export const uploadAttachment = async (req: Request, res: Response) => {
    try {
        const userId = (req as any).user.userId;
        const id = req.params.id as string;

        if (!req.file) {
            return res.status(400).json({ error: 'No file uploaded' });
        }

        const task = await prisma.task.findUnique({
            where: { id: id },
            include: { organization: true }
        });

        if (!task) {
            return res.status(404).json({ error: 'Task not found' });
        }

        if (!ensureTaskIsActive(task)) {
            return res.status(400).json({ error: 'Task is in Recently Deleted' });
        }

        let membership = await ensureMembershipOrAssignment(userId, task.organizationId, task as any);
        if (!membership) {
            return res.status(403).json({ error: 'Access denied' });
        }

        const attachment = await prisma.attachment.create({
            data: {
                type: 'FILE',
                fileName: req.file.originalname,
                filePath: req.file.path,
                fileType: req.file.mimetype,
                taskId: id
            }
        });

        // Log activity
        await prisma.activityLog.create({
            data: {
                taskId: id,
                userId,
                action: 'ATTACHMENT_ADDED',
                description: `Added attachment: ${req.file.originalname}`,
                metadata: { attachmentId: attachment.id, fileName: req.file.originalname }
            }
        });

        res.status(201).json(attachment);
    } catch (error) {
        console.error('Upload attachment error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};

export const addLinkAttachment = async (req: Request, res: Response) => {
    try {
        const userId = (req as any).user.userId;
        const id = req.params.id as string;
        const { url, fileName } = req.body as { url?: string; fileName?: string };

        const link = parseEvidenceLink(url);
        if ('error' in link) {
            return res.status(400).json({ error: link.error });
        }
        const linkName = typeof fileName === 'string' && fileName.trim() ? fileName.trim().slice(0, 200) : null;

        const task = await prisma.task.findUnique({
            where: { id },
            include: { organization: true }
        });

        if (!task) {
            return res.status(404).json({ error: 'Task not found' });
        }

        if (!ensureTaskIsActive(task)) {
            return res.status(400).json({ error: 'Task is in Recently Deleted' });
        }

        const membership = await ensureMembershipOrAssignment(userId, task.organizationId, task as any);

        if (!membership) {
            return res.status(403).json({ error: 'Access denied' });
        }

        const attachment = await prisma.attachment.create({
            data: {
                type: 'LINK',
                fileName: linkName,
                url: link.url,
                taskId: id
            }
        });

        // Log activity
        await prisma.activityLog.create({
            data: {
                taskId: id,
                userId,
                action: 'ATTACHMENT_ADDED',
                description: `Added link: ${linkName || link.url}`,
                metadata: { attachmentId: attachment.id, url: link.url }
            }
        });

        return res.status(201).json(attachment);
    } catch (error) {
        console.error('Add link attachment error:', error);
        return res.status(500).json({ error: 'Internal server error' });
    }
};

export const getMemberStats = async (req: Request, res: Response) => {
    try {
        const userId = (req as any).user.userId;
        const { organizationId } = req.query;

        if (!organizationId) {
            return res.status(400).json({ error: 'Organization ID is required' });
        }

        const membership = await getMembershipWithTeams(prisma, userId, organizationId as string);

        if (!membership || (membership.role !== 'ADMIN' && membership.role !== 'TEAM_LEAD')) {
            return res.status(403).json({ error: 'Only admins and team leads can access team statistics' });
        }

        const accessibleTeamIds = await getAccessibleTeamIds(prisma, membership);
        if (membership.role === 'TEAM_LEAD' && accessibleTeamIds.length === 0) {
            return res.json([]);
        }

        const members = await prisma.organizationMember.findMany({
            where: {
                organizationId: organizationId as string,
                ...(membership.role === 'TEAM_LEAD'
                    ? {
                        OR: [
                            { primaryTeamId: { in: accessibleTeamIds } },
                            { teamMemberships: { some: { teamId: { in: accessibleTeamIds } } } }
                        ]
                    }
                    : {})
            },
            include: {
                user: {
                    select: {
                        id: true,
                        name: true,
                        email: true
                    }
                }
            }
        });

        const memberStats = await Promise.all(members.map(async (m) => {
            const overdueCutoff = startOfToday();
            const [pending, ongoing, completed, overdue, okrLinkedTasks] = await Promise.all([
                prisma.task.count({ where: { organizationId: organizationId as string, assigneeId: m.userId, status: 'CREATED', deletedAt: null } }),
                prisma.task.count({ where: { organizationId: organizationId as string, assigneeId: m.userId, status: 'IN_PROGRESS', deletedAt: null } }),
                prisma.task.count({ where: { organizationId: organizationId as string, assigneeId: m.userId, status: { in: completedTaskStatuses }, deletedAt: null } }),
                prisma.task.count({
                    where: {
                        organizationId: organizationId as string,
                        assigneeId: m.userId,
                        deletedAt: null,
                        status: { notIn: [...completedTaskStatuses, 'ON_HOLD'] },
                        dueDate: { lt: overdueCutoff }
                    }
                }),
                prisma.taskKrImpact.count({
                    where: {
                        task: {
                            organizationId: organizationId as string,
                            assigneeId: m.userId,
                            deletedAt: null
                        }
                    }
                })
            ]);

            const total = pending + ongoing + completed;
            let performanceScore = 0;
            let temperature = '🔴 Low Activity';

            if (total > 0) {
                const completionRate = (completed / total) * 50; // 50 points max
                const deadlineRate = ((total - overdue) / total) * 30; // 30 points max
                const okrContribution = (okrLinkedTasks / total) * 20; // 20 points max
                performanceScore = Math.round(completionRate + deadlineRate + okrContribution);

                if (performanceScore > 75) temperature = '🔥 High Performance';
                else if (performanceScore > 35) temperature = '🟡 Moderate Performance';
            }

            return {
                userId: m.userId,
                name: m.user.name || m.user.email,
                stats: {
                    pending,
                    ongoing,
                    completed,
                    overdue,
                    total,
                    performanceScore,
                    temperature
                }
            };
        }));

        res.json(memberStats);
    } catch (error) {
        console.error('Get member stats error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};

export const getTeamDistribution = async (req: Request, res: Response) => {
    try {
        const userId = (req as any).user.userId;
        const { organizationId } = req.query;

        if (!organizationId) {
            return res.status(400).json({ error: 'Organization ID is required' });
        }

        const membership = await getMembershipWithTeams(prisma, userId, organizationId as string);

        if (!membership || (membership.role !== 'ADMIN' && membership.role !== 'TEAM_LEAD')) {
            return res.status(403).json({ error: 'Only admins and team leads can access team distribution' });
        }

        const accessibleTeamIds = await getAccessibleTeamIds(prisma, membership);
        if (membership.role === 'TEAM_LEAD' && accessibleTeamIds.length === 0) {
            return res.json([]);
        }

        const teams = await prisma.team.findMany({
            where: {
                organizationId: organizationId as string,
                ...(membership.role === 'TEAM_LEAD' ? { id: { in: accessibleTeamIds } } : {})
            },
            include: {
                leadUser: {
                    select: { id: true, name: true, email: true }
                },
                members: {
                    include: {
                        organizationMember: {
                            include: {
                                user: {
                                    select: { id: true, name: true, email: true }
                                }
                            }
                        }
                    }
                }
            },
            orderBy: { name: 'asc' }
        });

        const data = await Promise.all(teams.map(async (team) => {
            const [created, inProgress, completed] = await Promise.all([
                prisma.task.count({ where: { organizationId: organizationId as string, deletedAt: null, status: 'CREATED', taskTeams: { some: { teamId: team.id } } } }),
                prisma.task.count({ where: { organizationId: organizationId as string, deletedAt: null, status: 'IN_PROGRESS', taskTeams: { some: { teamId: team.id } } } }),
                prisma.task.count({ where: { organizationId: organizationId as string, deletedAt: null, status: { in: completedTaskStatuses }, taskTeams: { some: { teamId: team.id } } } })
            ]);

            const people = await Promise.all(team.members.map(async (member) => {
                const orgMember = member.organizationMember;
                const [mCreated, mInProgress, mCompleted] = await Promise.all([
                    prisma.task.count({ where: { organizationId: organizationId as string, deletedAt: null, assigneeId: orgMember.userId, status: 'CREATED' } }),
                    prisma.task.count({ where: { organizationId: organizationId as string, deletedAt: null, assigneeId: orgMember.userId, status: 'IN_PROGRESS' } }),
                    prisma.task.count({ where: { organizationId: organizationId as string, deletedAt: null, assigneeId: orgMember.userId, status: { in: completedTaskStatuses } } })
                ]);

                return {
                    userId: orgMember.user.id,
                    name: orgMember.user.name || orgMember.user.email,
                    role: orgMember.role,
                    stats: {
                        created: mCreated,
                        inProgress: mInProgress,
                        completed: mCompleted,
                        total: mCreated + mInProgress + mCompleted
                    }
                };
            }));

            return {
                teamId: team.id,
                teamName: team.name,
                leadUser: team.leadUser,
                stats: {
                    created,
                    inProgress,
                    completed,
                    total: created + inProgress + completed
                },
                people
            };
        }));

        return res.json(data);
    } catch (error) {
        console.error('Get team distribution error:', error);
        return res.status(500).json({ error: 'Internal server error' });
    }
};

export const deleteComment = async (req: Request, res: Response) => {
    try {
        const userId = (req as any).user.userId;
        const commentId = req.params.commentId as string;

        const comment = await prisma.comment.findUnique({
            where: { id: commentId },
            include: { task: true }
        });

        if (!comment) {
            return res.status(404).json({ error: 'Comment not found' });
        }

        if (!ensureTaskIsActive(comment.task)) {
            return res.status(400).json({ error: 'Task is in Recently Deleted' });
        }

        let membership = await ensureMembershipOrAssignment(userId, comment.task.organizationId, comment.task as any);

        if (!membership) {
            return res.status(403).json({ error: 'Access denied' });
        }

        if (comment.userId !== userId && membership.role !== 'ADMIN') {
            return res.status(403).json({ error: 'You can only delete your own comments' });
        }

        await prisma.comment.delete({
            where: { id: commentId }
        });

        // Log activity
        await prisma.activityLog.create({
            data: {
                taskId: comment.taskId,
                userId,
                action: 'COMMENT_DELETED',
                description: 'Deleted a comment',
                metadata: { commentId }
            }
        });

        res.json({ message: 'Comment deleted successfully' });
    } catch (error) {
        console.error('Delete comment error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};

export const deleteAttachment = async (req: Request, res: Response) => {
    try {
        const userId = (req as any).user.userId;
        const attachmentId = req.params.attachmentId as string;

        const attachment = await prisma.attachment.findUnique({
            where: { id: attachmentId },
            include: { task: true }
        });

        if (!attachment) {
            return res.status(404).json({ error: 'Attachment not found' });
        }

        if (!ensureTaskIsActive(attachment.task)) {
            return res.status(400).json({ error: 'Task is in Recently Deleted' });
        }

        let membership = await ensureMembershipOrAssignment(userId, attachment.task.organizationId, attachment.task as any);

        if (!membership || membership.role !== 'ADMIN') {
            return res.status(403).json({ error: 'Only admins can delete attachments' });
        }

        await prisma.attachment.delete({
            where: { id: attachmentId }
        });

        // Log activity
        await prisma.activityLog.create({
            data: {
                taskId: attachment.taskId,
                userId,
                action: 'ATTACHMENT_DELETED',
                description: `Deleted attachment: ${attachment.fileName || 'file'}`,
                metadata: { attachmentId }
            }
        });

        res.json({ message: 'Attachment deleted successfully' });
    } catch (error) {
        console.error('Delete attachment error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};

export const submitWork = async (req: Request, res: Response) => {
    try {
        const userId = (req as any).user.userId;
        const taskId = req.params.id as string;
        const { description } = req.body;

        const task = await prisma.task.findUnique({
            where: { id: taskId },
            include: { organization: true }
        });

        if (!task) {
            return res.status(404).json({ error: 'Task not found' });
        }

        if (!ensureTaskIsActive(task)) {
            return res.status(400).json({ error: 'Task is in Recently Deleted' });
        }

        // Only assignee or supporter can submit work
        if (task.assigneeId !== userId && task.supporterId !== userId) {
            return res.status(403).json({ error: 'Only assignee or supporter can submit work' });
        }

        const now = new Date();
        const submission = await prisma.$transaction(async (tx) => {
            const created = await tx.workSubmission.create({
                data: {
                    taskId,
                    userId,
                    description: description || null
                }
            });

            await tx.task.update({
                where: { id: taskId },
                data: {
                    status: 'COMPLETED',
                    approvalStatus: 'PENDING',
                    completedAt: task.completedAt ?? now,
                    approvedById: null,
                    approvedAt: null,
                    approvalNotes: null
                }
            });

            await tx.activityLog.create({
                data: {
                    taskId,
                    userId,
                    action: 'SUBMISSION_CREATED',
                    description: `${task.assigneeId === userId ? 'Assignee' : 'Supporter'} submitted work`,
                    metadata: { submissionId: created.id }
                }
            });

            return created;
        });

        void notifyTaskPendingApproval({
            taskId,
            taskTitle: task.title,
            organizationId: task.organizationId,
            actorUserId: userId
        });

        res.json({ message: 'Work submitted successfully', submission });
    } catch (error) {
        console.error('Submit work error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};

export const getSubmissions = async (req: Request, res: Response) => {
    try {
        const taskId = req.params.id as string;
        const userId = (req as any).user.userId;

        const task = await prisma.task.findUnique({
            where: { id: taskId },
            include: { organization: true }
        });

        if (!task) {
            return res.status(404).json({ error: 'Task not found' });
        }

        if (!ensureTaskIsActive(task)) {
            return res.status(400).json({ error: 'Task is in Recently Deleted' });
        }

        const membership = await prisma.organizationMember.findUnique({
            where: {
                userId_organizationId: {
                    userId,
                    organizationId: task.organizationId
                }
            }
        });

        if (!membership) {
            return res.status(403).json({ error: 'Access denied' });
        }

        const submissions = await prisma.workSubmission.findMany({
            where: { taskId },
            include: {
                user: {
                    select: { id: true, name: true, email: true }
                }
            },
            orderBy: { submittedAt: 'desc' }
        });

        res.json(submissions);
    } catch (error) {
        console.error('Get submissions error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};

export const reviewSubmission = async (req: Request, res: Response) => {
    try {
        const userId = (req as any).user.userId;
        const taskId = req.params.id as string;
        const submissionId = req.params.submissionId as string;
        const { status, reviewNotes } = req.body;

        const task = await prisma.task.findUnique({
            where: { id: taskId },
            include: { organization: true }
        });

        if (!task) {
            return res.status(404).json({ error: 'Task not found' });
        }

        if (!ensureTaskIsActive(task)) {
            return res.status(400).json({ error: 'Task is in Recently Deleted' });
        }

        const membership = await prisma.organizationMember.findUnique({
            where: {
                userId_organizationId: {
                    userId,
                    organizationId: task.organizationId
                }
            }
        });

        if (!membership || !['ADMIN', 'TEAM_LEAD'].includes(membership.role)) {
            return res.status(403).json({ error: 'Only reviewers can review submissions' });
        }

        if (!['PENDING', 'REVIEWED', 'APPROVED', 'REJECTED'].includes(status)) {
            return res.status(400).json({ error: 'Invalid status' });
        }

        const reviewedAt = new Date();
        const submission = await prisma.$transaction(async (tx) => {
            const updated = await tx.workSubmission.update({
                where: { id: submissionId },
                data: {
                    status,
                    reviewNotes: reviewNotes || null,
                    reviewedAt,
                    reviewedBy: userId
                },
                include: {
                    user: {
                        select: { id: true, name: true, email: true }
                    }
                }
            });

            if (status === 'APPROVED') {
                await tx.task.update({
                    where: { id: taskId },
                    data: {
                        status: 'COMPLETED',
                        approvalStatus: 'APPROVED',
                        approvedById: userId,
                        approvedAt: reviewedAt,
                        approvalNotes: reviewNotes || null
                    }
                });
            } else if (status === 'REJECTED') {
                await tx.task.update({
                    where: { id: taskId },
                    data: {
                        status: 'IN_PROGRESS',
                        approvalStatus: 'REJECTED',
                        approvedById: userId,
                        approvedAt: reviewedAt,
                        approvalNotes: reviewNotes || null
                    }
                });
            } else if (status === 'PENDING') {
                await tx.task.update({
                    where: { id: taskId },
                    data: {
                        status: 'COMPLETED',
                        approvalStatus: 'PENDING',
                        approvedById: null,
                        approvedAt: null,
                        approvalNotes: null
                    }
                });
            }

            await tx.activityLog.create({
                data: {
                    taskId,
                    userId,
                    action: 'SUBMISSION_REVIEWED',
                    description: `Submission ${status.toLowerCase()}`,
                    metadata: { submissionId, status }
                }
            });

            return updated;
        });

        if (status === 'APPROVED' || status === 'REJECTED') {
            void notifyTaskDecision({
                taskId,
                taskTitle: task.title,
                organizationId: task.organizationId,
                reviewerId: userId,
                decision: status,
                note: reviewNotes,
                assigneeId: task.assigneeId,
                supporterId: task.supporterId
            });
        }

        res.json({ message: 'Submission reviewed successfully', submission });
    } catch (error) {
        console.error('Review submission error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};

export const getTaskKrImpacts = async (req: Request, res: Response) => {
    try {
        const taskId = req.params.id as string;
        const userId = (req as any).user.userId as string;

        const task = await prisma.task.findUnique({
            where: { id: taskId }
        });

        if (!task) {
            return res.status(404).json({ error: 'Task not found' });
        }

        if (!ensureTaskIsActive(task)) {
            return res.status(400).json({ error: 'Task is in Recently Deleted' });
        }

        const membership = await prisma.organizationMember.findUnique({
            where: {
                userId_organizationId: {
                    userId,
                    organizationId: task.organizationId
                }
            }
        });

        if (!membership) {
            return res.status(403).json({ error: 'Access denied' });
        }

        const impacts = await prisma.taskKrImpact.findMany({
            where: { taskId },
            include: {
                okrKeyResult: {
                    select: {
                        id: true,
                        title: true,
                        metricName: true,
                        metricUnit: true,
                        targetValue: true,
                        weight: true,
                        okr: {
                            select: {
                                id: true,
                                title: true
                            }
                        }
                    }
                }
            },
            orderBy: { createdAt: 'desc' }
        });

        return res.json(impacts);
    } catch (error) {
        console.error('Get task KR impacts error:', error);
        return res.status(500).json({ error: 'Internal server error' });
    }
};

export const upsertTaskKrImpacts = async (req: Request, res: Response) => {
    try {
        const taskId = req.params.id as string;
        const userId = (req as any).user.userId as string;
        const { impacts } = req.body as {
            impacts?: Array<{
                okrKeyResultId?: string;
                plannedValue?: number | string | null;
                actualValue?: number | string;
                notes?: string | null;
            }>;
        };

        if (!Array.isArray(impacts)) {
            return res.status(400).json({ error: 'impacts array is required' });
        }

        const task = await prisma.task.findUnique({
            where: { id: taskId }
        });

        if (!task) {
            return res.status(404).json({ error: 'Task not found' });
        }

        if (!ensureTaskIsActive(task)) {
            return res.status(400).json({ error: 'Task is in Recently Deleted' });
        }

        const membership = await prisma.organizationMember.findUnique({
            where: {
                userId_organizationId: {
                    userId,
                    organizationId: task.organizationId
                }
            }
        });

        if (!membership) {
            return res.status(403).json({ error: 'Access denied' });
        }

        const canEdit =
            membership.role === 'ADMIN' ||
            membership.role === 'TEAM_LEAD' ||
            task.createdByUserId === userId ||
            task.assigneeId === userId ||
            task.supporterId === userId;
        if (!canEdit) {
            return res.status(403).json({ error: 'Only admins, team leads, the task creator, assignee, or supporter can edit KR impacts' });
        }

        const sanitized = impacts
            .map((impact) => {
                const actualValue = typeof impact.actualValue === 'number'
                    ? impact.actualValue
                    : typeof impact.actualValue === 'string' && impact.actualValue.trim() !== ''
                        ? Number(impact.actualValue)
                        : null;
                const plannedValue = typeof impact.plannedValue === 'number'
                    ? impact.plannedValue
                    : typeof impact.plannedValue === 'string' && impact.plannedValue.trim() !== ''
                        ? Number(impact.plannedValue)
                        : null;
                return {
                    okrKeyResultId: impact.okrKeyResultId || '',
                    actualValue,
                    plannedValue,
                    notes: impact.notes?.trim() || null
                };
            })
            .filter((impact) => impact.okrKeyResultId);

        const invalidImpact = sanitized.find((impact) => impact.actualValue === null || Number.isNaN(impact.actualValue));
        if (invalidImpact) {
            return res.status(400).json({ error: 'Each impact entry must have a valid actualValue' });
        }

        const krIds = Array.from(new Set(sanitized.map((impact) => impact.okrKeyResultId)));
        const keyResults = krIds.length > 0
            ? await prisma.okrKeyResult.findMany({
                where: { id: { in: krIds } },
                include: {
                    okr: {
                        select: {
                            organizationId: true,
                            title: true,
                            periodStart: true,
                            periodEnd: true
                        }
                    }
                }
            })
            : [];
        if (keyResults.length !== krIds.length || keyResults.some((kr) => kr.okr.organizationId !== task.organizationId)) {
            return res.status(400).json({ error: 'One or more key results are invalid for this task organization' });
        }

        const dateViolation = findTaskOkrDateViolation(task.dueDate, keyResults);
        if (dateViolation) {
            return res.status(400).json({ error: dateViolation });
        }

        const result = await prisma.$transaction(async (tx) => {
            await tx.taskKrImpact.deleteMany({ where: { taskId } });

            if (sanitized.length > 0) {
                for (const impact of sanitized) {
                    await tx.taskKrImpact.create({
                        data: {
                            taskId,
                            okrKeyResultId: impact.okrKeyResultId,
                            plannedValue: impact.plannedValue,
                            actualValue: impact.actualValue as number,
                            notes: impact.notes
                        }
                    });
                }
            }

            return tx.taskKrImpact.findMany({
                where: { taskId },
                include: {
                    okrKeyResult: {
                        select: {
                            id: true,
                            title: true,
                            metricName: true,
                            metricUnit: true,
                            targetValue: true,
                            weight: true,
                            okr: {
                                select: {
                                    id: true,
                                    title: true
                                }
                            }
                        }
                    }
                },
                orderBy: { createdAt: 'desc' }
            });
        });

        // Notify members if any KR impact's metricName references a member (match by normalized name or email)
        try {
            const taskWithOrg = await prisma.task.findUnique({ where: { id: taskId }, include: { organization: true, assignee: { select: { id: true, email: true, name: true } } } });
            if (taskWithOrg) {
                const members = await prisma.organizationMember.findMany({ where: { organizationId: taskWithOrg.organizationId }, include: { user: { select: { id: true, name: true, email: true } } } });
                const memberNameMap = new Map<string, any>();
                members.forEach((m) => {
                    const nameKey = normalizeOrgName(m.user.name || '');
                    const emailKey = normalizeOrgName(m.user.email || '');
                    if (nameKey) memberNameMap.set(nameKey, m);
                    if (emailKey) memberNameMap.set(emailKey, m);
                });

                for (const impact of result) {
                    const metric = impact.okrKeyResult?.metricName || impact.okrKeyResult?.title || '';
                    if (!metric) continue;
                    const normalizedMetric = normalizeOrgName(metric);
                    const matched = memberNameMap.get(normalizedMetric);
                    if (matched) {
                        try {
                            // create in-app notification
                            const created = await prisma.notification.create({
                                data: {
                                    organizationId: taskWithOrg.organizationId,
                                    senderId: userId,
                                    targetType: 'INDIVIDUAL',
                                    targetId: matched.user.id,
                                    type: 'PRIORITY_ALERT',
                                    event: 'comments',
                                    message: `You've been mentioned in task "${taskWithOrg.title}" via metric: ${metric}`,
                                    link: `/tasks/${taskId}`
                                }
                            });
                            void pushForNotifications(created, { skipEmail: true });

                            // send email (silent fail)
                            if (matched.user.email) {
                                const assigner = await prisma.user.findUnique({ where: { id: userId }, select: { name: true, email: true } });
                                await sendTaskAssignmentEmail({
                                    to: matched.user.email,
                                    assigneeName: matched.user.name,
                                    taskTitle: taskWithOrg.title,
                                    organizationName: taskWithOrg.organization?.name || '',
                                    assignerName: assigner?.name || assigner?.email || 'Someone',
                                    dueDate: taskWithOrg.dueDate || undefined,
                                    priority: taskWithOrg.priority || undefined
                                }).catch(() => { });
                            }
                        } catch (notifyErr) {
                            console.error('Failed to notify member for KR impact metric match:', notifyErr);
                        }
                    }
                }
            }
        } catch (err) {
            console.error('KR impact notify pass failed:', err);
        }

        return res.json(result);
    } catch (error) {
        console.error('Upsert task KR impacts error:', error);
        return res.status(500).json({ error: 'Internal server error' });
    }
};

export const getActivityTimeline = async (req: Request, res: Response) => {
    try {
        const taskId = req.params.id as string;
        const userId = (req as any).user.userId;

        const task = await prisma.task.findUnique({
            where: { id: taskId },
            include: { organization: true }
        });

        if (!task) {
            return res.status(404).json({ error: 'Task not found' });
        }

        if (!ensureTaskIsActive(task)) {
            return res.status(400).json({ error: 'Task is in Recently Deleted' });
        }

        const membership = await prisma.organizationMember.findUnique({
            where: {
                userId_organizationId: {
                    userId,
                    organizationId: task.organizationId
                }
            }
        });

        if (!membership) {
            return res.status(403).json({ error: 'Access denied' });
        }

        const activities = await prisma.activityLog.findMany({
            where: { taskId },
            include: {
                user: {
                    select: { id: true, name: true, email: true }
                }
            },
            orderBy: { createdAt: 'desc' },
            take: 50
        });

        res.json(activities);
    } catch (error) {
        console.error('Get activity timeline error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};

export const duplicateTask = async (req: Request, res: Response) => {
    try {
        const taskId = req.params.id as string;
        const userId = (req as any).user.userId;

        const originalTask = await prisma.task.findUnique({
            where: { id: taskId },
            include: {
                taskTeams: true,
                krImpacts: true
            }
        });

        if (!originalTask) {
            return res.status(404).json({ error: 'Task not found' });
        }

        if (!ensureTaskIsActive(originalTask)) {
            return res.status(400).json({ error: 'Task is in Recently Deleted' });
        }

        const membership = await prisma.organizationMember.findUnique({
            where: {
                userId_organizationId: {
                    userId,
                    organizationId: originalTask.organizationId
                }
            }
        });

        if (!membership) {
            return res.status(403).json({ error: 'Access denied' });
        }

        // Duplicate the task
        const duplicatedTask = await prisma.$transaction(async (tx) => {
            const created = await tx.task.create({
                data: {
                    title: `${originalTask.title} (Copy)`,
                    description: originalTask.description,
                    organizationId: originalTask.organizationId,
                    createdByUserId: userId,
                    assigneeId: originalTask.assigneeId,
                    supporterId: originalTask.supporterId,
                    dueDate: originalTask.dueDate,
                    priority: originalTask.priority,
                    status: 'CREATED',
                    alertTeamLead: originalTask.alertTeamLead,
                    approvalStatus: 'NOT_SUBMITTED'
                }
            });

            await tx.activityLog.create({
                data: {
                    taskId: created.id,
                    userId,
                    action: 'TASK_CREATED',
                    description: `Duplicated from “${originalTask.title}”`,
                    metadata: { duplicatedFrom: originalTask.id }
                }
            });

            if (originalTask.taskTeams.length > 0) {
                await tx.taskTeam.createMany({
                    data: originalTask.taskTeams.map((tt) => ({
                        taskId: created.id,
                        teamId: tt.teamId
                    }))
                });
            }

            if (originalTask.krImpacts.length > 0) {
                await tx.taskKrImpact.createMany({
                    data: originalTask.krImpacts.map((ki) => ({
                        taskId: created.id,
                        okrKeyResultId: ki.okrKeyResultId,
                        plannedValue: ki.plannedValue,
                        actualValue: 0,
                        notes: ki.notes
                    }))
                });
            }

            return tx.task.findUnique({
                where: { id: created.id },
                include: {
                    createdBy: { select: { id: true, email: true, name: true } },
                    assignee: { select: { id: true, email: true, name: true } },
                    supporter: { select: { id: true, email: true, name: true } },
                    organization: { select: { id: true, name: true } },
                    krImpacts: {
                        include: {
                            okrKeyResult: {
                                select: {
                                    id: true,
                                    title: true,
                                    metricName: true,
                                    metricUnit: true,
                                    targetValue: true,
                                    weight: true,
                                    contributionPct: true
                                }
                            }
                        }
                    },
                    taskTeams: {
                        include: {
                            team: {
                                select: {
                                    id: true,
                                    name: true
                                }
                            }
                        }
                    }
                }
            });
        });

        res.json(duplicatedTask);
    } catch (error) {
        console.error('Duplicate task error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};
