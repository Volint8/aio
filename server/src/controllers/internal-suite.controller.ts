import { Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';

/**
 * Read-only figures for the Volint Suite portal (docs/TOOL_SUMMARY_CONTRACT.md in volint-suite-api).
 * Limits set by the contract: at most 6 cards and 20 rows, exactly 3 columns, strings up to 120 characters.
 * The suite drops the whole response if any limit is broken, so every string goes through clip().
 *
 * The portal design talks about review cycles, self-reviews and sign-off. Apraizal's own equivalents are
 * used: a cycle is the `cycle` of the latest individual appraisals, an appraisal is generated and then
 * published, and objectives are the key results assigned to someone.
 */
const prisma: PrismaClient = (global as any).prisma || new PrismaClient();

const MAX_ROWS = 20;
const clip = (value: unknown, max = 120): string => String(value ?? '').slice(0, max);
const day = (date: Date) => date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const titleCase = (value: string) => value.charAt(0) + value.slice(1).toLowerCase();
const share = (part: number, whole: number) => (whole === 0 ? 'None' : `${Math.round((100 * part) / whole)}%`);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

type Named = { name: string | null; email: string } | null | undefined;
const nameOf = (person: Named) => (person ? person.name || person.email : '');

export type Stage = 'Not started' | 'Being prepared' | 'Published';
const stageOf = (status: string | undefined): Stage => (!status ? 'Not started' : status === 'PUBLISHED' ? 'Published' : 'Being prepared');
const STAGE_ORDER: Record<Stage, number> = { 'Not started': 0, 'Being prepared': 1, Published: 2 };

export type Cycle = { cycle: string; periodStart: Date | null; periodEnd: Date | null } | null;
export type AdminData = {
    cycle: Cycle;
    members: Array<{ userId: string; person: Named; teamLead: Named }>;
    /** This cycle's individual appraisals. */
    appraisals: Array<{ subjectUserId: string | null; status: string; createdBy: Named }>;
};

const cycleNote = (cycle: NonNullable<Cycle>) =>
    cycle.periodStart && cycle.periodEnd ? `${day(cycle.periodStart)} – ${day(cycle.periodEnd)}` : cycle.periodEnd ? `Ends ${day(cycle.periodEnd)}` : 'Latest appraisals';

/** Whole organisation: where everyone is in the current appraisal cycle. */
export function buildAdminSummary(data: AdminData) {
    const bySubject = new Map<string, AdminData['appraisals'][number]>();
    for (const appraisal of data.appraisals) {
        if (!appraisal.subjectUserId) continue;
        // Someone appraised twice in a cycle counts once, at their furthest stage.
        const current = bySubject.get(appraisal.subjectUserId);
        if (!current || STAGE_ORDER[stageOf(appraisal.status)] > STAGE_ORDER[stageOf(current.status)]) bySubject.set(appraisal.subjectUserId, appraisal);
    }

    const people = data.members.map((member) => {
        const appraisal = bySubject.get(member.userId);
        return {
            name: nameOf(member.person),
            reviewer: nameOf(member.teamLead) || nameOf(appraisal?.createdBy) || 'Not assigned',
            stage: stageOf(appraisal?.status),
        };
    });
    const total = people.length;
    const generated = people.filter((p) => p.stage !== 'Not started').length;
    const published = people.filter((p) => p.stage === 'Published').length;

    // People who still need something done come first.
    const rows = [...people]
        .sort((a, b) => STAGE_ORDER[a.stage] - STAGE_ORDER[b.stage] || a.name.localeCompare(b.name))
        .slice(0, MAX_ROWS)
        .map((p) => ({ cells: [clip(p.name), clip(p.reviewer), p.stage], ok: p.stage !== 'Not started' }));

    return {
        cards: [
            data.cycle
                ? { label: 'Current cycle', value: clip(data.cycle.cycle), note: clip(cycleNote(data.cycle)) }
                : { label: 'Current cycle', value: 'None yet', note: 'No appraisals generated yet' },
            { label: 'Appraisals generated', value: share(generated, total), note: `${generated} of ${total} ${total === 1 ? 'person' : 'people'}` },
            { label: 'Appraisals published', value: share(published, total), note: `${published} of ${total}` },
        ],
        table: {
            title: 'Appraisal progress',
            columns: ['Staff member', 'Reviewer', 'Stage'],
            action: 'Open cycle settings',
            rows,
        },
    };
}

export type StaffData = {
    cycle: Cycle;
    /** This person's appraisal in the current cycle, if any. */
    myAppraisal: { status: string } | null;
    lastRated: { overallRating: string; cycle: string } | null;
    keyResults: Array<{ title: string; approvalStatus: string; evidence: number; due: Date }>;
};

/** One person: their appraisal, their objectives and the work logged against them. */
export function buildStaffSummary(data: StaffData) {
    const approved = data.keyResults.filter((kr) => kr.approvalStatus === 'APPROVED').length;
    const pending = data.keyResults.filter((kr) => kr.approvalStatus === 'PENDING').length;
    const objectiveNote = data.keyResults.length === 0
        ? 'None assigned yet'
        : [approved && `${approved} approved`, pending && `${pending} awaiting approval`].filter(Boolean).join(', ') || 'None approved yet';

    return {
        cards: [
            {
                label: 'My appraisal',
                value: data.cycle ? stageOf(data.myAppraisal?.status) : 'No cycle yet',
                note: clip(data.cycle ? data.cycle.cycle : 'Nothing to do yet'),
            },
            { label: 'Objectives', value: String(data.keyResults.length), note: clip(objectiveNote) },
            data.lastRated
                ? { label: 'Last rating', value: clip(titleCase(data.lastRated.overallRating)), note: clip(data.lastRated.cycle) }
                : { label: 'Last rating', value: 'None yet', note: 'No published appraisal' },
        ],
        table: {
            title: 'My objectives',
            columns: ['Objective', 'Evidence', 'Due'],
            action: 'Start self-review',
            rows: data.keyResults.slice(0, MAX_ROWS).map((kr) => ({
                cells: [clip(kr.title), kr.evidence ? plural(kr.evidence, 'task') : 'None yet', day(kr.due)],
                ok: kr.evidence > 0 && kr.approvalStatus !== 'REJECTED',
            })),
        },
    };
}

const PERSON = { select: { name: true, email: true } } as const;

/** The cycle of the most recent individual appraisal is taken to be the current one. */
async function currentCycle(organizationId: string): Promise<Cycle> {
    const latest = await prisma.appraisal.findFirst({
        where: { organizationId, subjectType: 'INDIVIDUAL' },
        orderBy: { createdAt: 'desc' },
        select: { cycle: true, periodStart: true, periodEnd: true },
    });
    return latest;
}

async function adminData(organizationId: string): Promise<AdminData> {
    const cycle = await currentCycle(organizationId);
    const [members, appraisals] = await Promise.all([
        prisma.organizationMember.findMany({
            where: { organizationId, user: { deletedAt: null } },
            select: { userId: true, user: PERSON, primaryTeam: { select: { leadUser: PERSON } } },
        }),
        cycle
            ? prisma.appraisal.findMany({
                where: { organizationId, subjectType: 'INDIVIDUAL', cycle: cycle.cycle },
                select: { subjectUserId: true, status: true, createdByUser: PERSON },
            })
            : Promise.resolve([]),
    ]);
    return {
        cycle,
        members: members.map((m) => ({ userId: m.userId, person: m.user, teamLead: m.primaryTeam?.leadUser ?? null })),
        appraisals: appraisals.map((a) => ({ subjectUserId: a.subjectUserId, status: a.status, createdBy: a.createdByUser })),
    };
}

async function staffData(organizationId: string, userId: string): Promise<StaffData> {
    const cycle = await currentCycle(organizationId);
    const [myAppraisal, lastRated, keyResults] = await Promise.all([
        cycle
            ? prisma.appraisal.findFirst({
                where: { organizationId, subjectType: 'INDIVIDUAL', subjectUserId: userId, cycle: cycle.cycle },
                orderBy: { createdAt: 'desc' }, select: { status: true },
            })
            : Promise.resolve(null),
        prisma.appraisal.findFirst({
            where: { organizationId, subjectUserId: userId, status: 'PUBLISHED', overallRating: { not: null } },
            orderBy: { createdAt: 'desc' }, select: { overallRating: true, cycle: true },
        }),
        prisma.okrKeyResult.findMany({
            where: { assignedUserId: userId, okr: { organizationId, status: { not: 'COMPLETED' } } },
            select: { title: true, approvalStatus: true, okr: { select: { periodEnd: true } }, _count: { select: { impacts: true } } },
            orderBy: { okr: { periodEnd: 'asc' } },
            take: MAX_ROWS,
        }),
    ]);
    return {
        cycle, myAppraisal,
        lastRated: lastRated?.overallRating ? { overallRating: lastRated.overallRating, cycle: lastRated.cycle } : null,
        keyResults: keyResults.map((kr) => ({ title: kr.title, approvalStatus: kr.approvalStatus, evidence: kr._count.impacts, due: kr.okr.periodEnd })),
    };
}

export const getSuiteSummary = async (req: Request, res: Response) => {
    const toolUserId = typeof req.query.toolUserId === 'string' ? req.query.toolUserId : '';
    const toolOrganizationId = typeof req.query.toolOrganizationId === 'string' ? req.query.toolOrganizationId : '';
    const audience = req.query.audience === 'staff' ? 'staff' : 'admin';
    if (!toolUserId) return res.status(400).json({ error: 'toolUserId is required' });

    // The person has to belong to the organisation they are asking about, and only ever sees that organisation.
    const membership = await prisma.organizationMember.findFirst({
        where: { userId: toolUserId, ...(toolOrganizationId ? { organizationId: toolOrganizationId } : {}) },
    });
    if (!membership) return res.status(404).json({ error: 'Member not found in this organisation' });

    const data = audience === 'admin'
        ? buildAdminSummary(await adminData(membership.organizationId))
        : buildStaffSummary(await staffData(membership.organizationId, toolUserId));
    return res.json({ success: true, data });
};
