import { Request, Response } from 'express';
import { Prisma, PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { makeUniqueOrgName, makeUniqueSlug, normalizeOrgName } from '../utils/org.utils';
import { otpExpiryDate, randomOtp } from '../utils/auth.utils';
import { sendProvisioningOnboardingEmail } from '../services/email.service';
import { seatsOf } from '../services/seats.service';
import { seatsLeft } from '../services/seats.logic';

/** The Suite can't add someone to an organisation whose Apraizal plan is full. Admins are never refused. */
const suiteSeatRefusal = async (organizationId: string, email?: string) => {
    const seats = await seatsOf(organizationId, { exceptEmail: email });
    if (seatsLeft(seats) >= 1) return null;
    return `This organisation's Apraizal plan is full (${seats.members} people on ${seats.cap} seats). An Apraizal admin needs to upgrade before more people can be added.`;
};
import { mapRoleToOrgRole, nextPrimaryTeam, parseDepartment, suiteProfile, syncedOrgRole } from './internal-provisioning.logic';

const prisma: PrismaClient = (global as any).prisma || new PrismaClient();

const normalizeEmail = (email: string): string => email.trim().toLowerCase();


/**
 * Puts someone in the team named after their department in the Suite, creating it when it is new, and takes them out of
 * the team for the department they left. Teams added here in Apraizal are left alone. Admins are never in teams.
 */
const applySuiteTeam = async (
    tx: Prisma.TransactionClient,
    input: { organizationId: string; userId: string; department: string | null },
) => {
    const member = await tx.organizationMember.findUnique({
        where: { userId_organizationId: { userId: input.userId, organizationId: input.organizationId } },
        select: { id: true, role: true, primaryTeamId: true, suiteTeamId: true },
    });
    if (!member) return;

    const department = member.role === 'ADMIN' ? null : input.department;
    let teamId: string | null = null;
    if (department) {
        const team = await tx.team.upsert({
            where: { organizationId_normalizedName: { organizationId: input.organizationId, normalizedName: normalizeOrgName(department) } },
            update: {},
            create: { organizationId: input.organizationId, name: department, normalizedName: normalizeOrgName(department) },
            select: { id: true },
        });
        teamId = team.id;
    }

    const oldTeamId = member.suiteTeamId;
    if (oldTeamId && oldTeamId !== teamId) {
        await tx.organizationMemberTeam.deleteMany({ where: { organizationMemberId: member.id, teamId: oldTeamId } });
        await tx.team.updateMany({ where: { id: oldTeamId, leadUserId: input.userId }, data: { leadUserId: null } });
    }
    if (teamId) {
        await tx.organizationMemberTeam.upsert({
            where: { organizationMemberId_teamId: { organizationMemberId: member.id, teamId } },
            update: {},
            create: { organizationMemberId: member.id, teamId },
        });
        // A team lead leads their department's team when it has no lead yet.
        if (member.role === 'TEAM_LEAD') {
            await tx.team.updateMany({ where: { id: teamId, leadUserId: null }, data: { leadUserId: input.userId } });
        }
    }

    await tx.organizationMember.update({
        where: { id: member.id },
        data: { suiteTeamId: teamId, primaryTeamId: nextPrimaryTeam(member.primaryTeamId, oldTeamId, teamId) },
    });
};

const parseOptionalString = (value: unknown): string | undefined => {
    if (typeof value !== 'string') return undefined;
    const trimmed = value.trim();
    return trimmed ? trimmed : undefined;
};

const parseRequiredString = (value: unknown, fieldName: string): string => {
    const parsed = parseOptionalString(value);
    if (!parsed) {
        throw new Error(`${fieldName} is required`);
    }

    return parsed;
};

const parseEmail = (value: unknown): string => {
    const parsed = parseRequiredString(value, 'email');
    const basicEmailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!basicEmailRegex.test(parsed)) {
        throw new Error('Invalid email address');
    }

    return normalizeEmail(parsed);
};

const parseOptionalOrgId = (value: unknown): string | undefined => {
    const parsed = parseOptionalString(value);
    return parsed || undefined;
};

const parseRole = (value: unknown): string => {
    const parsed = parseRequiredString(value, 'role').toLowerCase();
    if (!['admin', 'member', 'team_lead'].includes(parsed)) {
        throw new Error('Invalid role');
    }

    return parsed;
};

const buildProvisioningSetupUrl = (email: string): string => {
    const clientBaseUrl = (process.env.CLIENT_URL || 'http://localhost:5173').split(',')[0];
    return `${clientBaseUrl.replace(/\/$/, '')}/forgot-password?email=${encodeURIComponent(email)}&source=volint-provisioning`;
};

export const lookupProvisioningUser = async (req: Request, res: Response) => {
    try {
        const email = parseEmail(req.query.email);
        const toolOrganizationId = parseOptionalOrgId(req.query.toolOrganizationId);

        const user = await prisma.user.findFirst({
            where: {
                email: {
                    equals: email,
                    mode: 'insensitive',
                },
            },
        });

        if (!user) {
            return res.status(200).json({ success: true, data: { exists: false } });
        }

        const memberships = await prisma.organizationMember.findMany({
            where: {
                userId: user.id,
            },
            orderBy: { joinedAt: 'asc' },
        });

        const scopedMembership = toolOrganizationId
            ? memberships.find((membership) => membership.organizationId === toolOrganizationId)
            : undefined;

        const membership = scopedMembership || memberships[0];

        return res.status(200).json({
            success: true,
            data: {
                exists: true,
                toolUserId: user.id,
                currentRole: (membership?.role || 'MEMBER').toLowerCase(),
                toolOrganizationId: membership?.organizationId,
            },
        });
    } catch (error) {
        const message = error instanceof Error ? error.message : 'Internal server error';
        return res.status(400).json({ success: false, message });
    }
};

export const deleteProvisioningUser = async (req: Request, res: Response) => {
    try {
        const toolUserId = parseRequiredString(req.params.userId, 'userId');
        const toolOrganizationId = parseOptionalOrgId(req.body.toolOrganizationId);

        const user = await prisma.user.findUnique({ where: { id: toolUserId } });
        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        if (toolOrganizationId) {
            await prisma.organizationMember.deleteMany({
                where: {
                    userId: toolUserId,
                    organizationId: toolOrganizationId,
                },
            });

            const remainingMemberships = await prisma.organizationMember.count({
                where: { userId: toolUserId },
            });

            if (remainingMemberships === 0) {
                await prisma.user.update({
                    where: { id: toolUserId },
                    data: {
                        deletedAt: new Date(),
                        purgedAt: null,
                        otp: null,
                        otpExpiresAt: null,
                        passwordResetOtp: null,
                        passwordResetOtpExpiresAt: null,
                        pendingInviteId: null,
                    },
                });
            }

            return res.status(200).json({ success: true, data: { deleted: true } });
        }

        await prisma.user.update({
            where: { id: toolUserId },
            data: {
                deletedAt: new Date(),
                purgedAt: null,
                otp: null,
                otpExpiresAt: null,
                passwordResetOtp: null,
                passwordResetOtpExpiresAt: null,
                pendingInviteId: null,
            },
        });

        return res.status(200).json({ success: true, data: { deleted: true } });
    } catch (error) {
        const message = error instanceof Error ? error.message : 'Internal server error';
        return res.status(400).json({ success: false, message });
    }
};

export const createProvisioningUser = async (req: Request, res: Response) => {
    try {
        const email = parseEmail(req.body.email);
        const firstName = parseRequiredString(req.body.firstName, 'firstName');
        const lastName = parseRequiredString(req.body.lastName, 'lastName');
        const fullName = `${firstName} ${lastName}`.trim();
        const role = parseRole(req.body.role);
        const toolOrganizationId = parseOptionalOrgId(req.body.toolOrganizationId);
        const organizationName = parseRequiredString(req.body.organizationName, 'organizationName');
        const department = parseDepartment(req.body.department);
        const { jobTitle } = suiteProfile(req.body);
        const onboardingOtp = randomOtp();
        const onboardingOtpExpiresAt = otpExpiryDate();

        if (role !== 'admin' && !toolOrganizationId) {
            return res.status(422).json({ success: false, message: 'toolOrganizationId is required for non-admin users' });
        }

        const existingUser = await prisma.user.findFirst({
            where: {
                email: {
                    equals: email,
                    mode: 'insensitive',
                },
            },
        });

        if (existingUser) {
            return res.status(409).json({ success: false, message: 'User with this email already exists' });
        }

        if (role !== 'admin') {
            const refusal = await suiteSeatRefusal(String(toolOrganizationId), email);
            if (refusal) return res.status(409).json({ success: false, code: 'SEATS_FULL', message: refusal });
        }

        const passwordHash = await bcrypt.hash(Math.random().toString(36) + Date.now().toString(36), 10);

        const result = await prisma.$transaction(async (tx) => {
            const createdUser = await tx.user.create({
                data: {
                    email,
                    passwordHash,
                    name: fullName,
                    jobTitle: jobTitle ?? undefined,
                    role: 'USER',
                    isVerified: true,
                    signupSource: 'SYSTEM',
                    initialRole: role === 'admin' ? 'ADMIN' : 'MEMBER',
                    passwordResetOtp: onboardingOtp,
                    passwordResetOtpExpiresAt: onboardingOtpExpiresAt,
                },
            });

            if (role === 'admin') {
                const uniqueOrgName = await makeUniqueOrgName(organizationName);
                const normalizedName = normalizeOrgName(uniqueOrgName);
                const slug = await makeUniqueSlug(uniqueOrgName);

                const organization = await tx.organization.create({
                    data: {
                        name: uniqueOrgName,
                        normalizedName,
                        slug,
                    },
                });

                await tx.organizationMember.create({
                    data: {
                        userId: createdUser.id,
                        organizationId: organization.id,
                        role: 'ADMIN',
                    },
                });

                return {
                    toolUserId: createdUser.id,
                    toolOrganizationId: organization.id,
                };
            }

            const organization = await tx.organization.findUnique({ where: { id: String(toolOrganizationId) } });
            if (!organization) {
                throw new Error('Target organization not found for provisioning');
            }

            await tx.organizationMember.create({
                data: {
                    userId: createdUser.id,
                    organizationId: organization.id,
                    role: mapRoleToOrgRole(role),
                },
            });
            if (department !== undefined) {
                await applySuiteTeam(tx, { organizationId: organization.id, userId: createdUser.id, department });
            }

            return {
                toolUserId: createdUser.id,
                toolOrganizationId: organization.id,
            };
        });

        try {
            await sendProvisioningOnboardingEmail({
                to: email,
                otp: onboardingOtp,
                organizationName,
                recipientName: fullName,
                setupUrl: buildProvisioningSetupUrl(email),
            });
        } catch (emailError) {
            console.error('Failed to send provisioning onboarding email:', emailError);
        }

        return res.status(201).json({ success: true, data: result });
    } catch (error) {
        const message = error instanceof Error ? error.message : 'Internal server error';
        return res.status(400).json({ success: false, message });
    }
};

export const syncProvisioningUser = async (req: Request, res: Response) => {
    try {
        const toolUserId = parseRequiredString(req.params.userId, 'userId');
        const role = parseRole(req.body.role);
        const toolOrganizationId = parseOptionalOrgId(req.body.toolOrganizationId);
        const organizationName = parseRequiredString(req.body.organizationName, 'organizationName');
        const department = parseDepartment(req.body.department);
        const profile = suiteProfile(req.body);

        const user = await prisma.user.findUnique({ where: { id: toolUserId } });
        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        // A new email from the Suite, unless another account here already has it.
        let newEmail: string | undefined;
        if (profile.email && profile.email !== user.email.toLowerCase()) {
            const taken = await prisma.user.findFirst({
                where: { email: { equals: profile.email, mode: 'insensitive' }, id: { not: toolUserId } },
                select: { id: true },
            });
            if (taken) console.warn(`[Provisioning] Email from the Suite is used by another account; kept the old one for ${toolUserId}.`);
            else newEmail = profile.email;
        }

        if (role !== 'admin' && !toolOrganizationId) {
            return res.status(422).json({ success: false, message: 'toolOrganizationId is required for non-admin users' });
        }

        // Someone new to this organisation takes a seat; people already in it are always kept in step.
        if (role !== 'admin') {
            const member = await prisma.organizationMember.findUnique({
                where: { userId_organizationId: { userId: toolUserId, organizationId: String(toolOrganizationId) } },
                select: { id: true },
            });
            const refusal = member ? null : await suiteSeatRefusal(String(toolOrganizationId), user.email);
            if (refusal) return res.status(409).json({ success: false, code: 'SEATS_FULL', message: refusal });
        }

        await prisma.$transaction(async (tx) => {
            await tx.user.update({
                where: { id: toolUserId },
                data: {
                    deletedAt: null,
                    isVerified: true,
                    initialRole: role === 'admin' ? 'ADMIN' : 'MEMBER',
                    // Name, job title and email come from the Suite.
                    ...(profile.name ? { name: profile.name } : {}),
                    ...(profile.jobTitle !== undefined ? { jobTitle: profile.jobTitle } : {}),
                    ...(newEmail ? { email: newEmail } : {}),
                },
            });

            if (role === 'admin') {
                const existingAdminMembership = await tx.organizationMember.findFirst({
                    where: {
                        userId: toolUserId,
                        role: 'ADMIN',
                    },
                });

                // Prefer the existing membership org over whatever is passed, to guard
                // against callers that send the user ID instead of the org ID.
                const targetOrgId = existingAdminMembership?.organizationId || toolOrganizationId;

                if (targetOrgId) {
                    await tx.organizationMember.upsert({
                        where: {
                            userId_organizationId: {
                                userId: toolUserId,
                                organizationId: targetOrgId,
                            },
                        },
                        update: {
                            role: 'ADMIN',
                        },
                        create: {
                            userId: toolUserId,
                            organizationId: targetOrgId,
                            role: 'ADMIN',
                        },
                    });
                    // Admins don't lead teams: a lead made admin leaves those teams without a lead.
                    await tx.team.updateMany({ where: { organizationId: targetOrgId, leadUserId: toolUserId }, data: { leadUserId: null } });
                    // Admins aren't in teams, so they leave their department's team.
                    await applySuiteTeam(tx, { organizationId: targetOrgId, userId: toolUserId, department: null });
                    return;
                }

                const uniqueOrgName = await makeUniqueOrgName(organizationName);
                const normalizedName = normalizeOrgName(uniqueOrgName);
                const slug = await makeUniqueSlug(uniqueOrgName);

                const organization = await tx.organization.create({
                    data: {
                        name: uniqueOrgName,
                        normalizedName,
                        slug,
                    },
                });

                await tx.organizationMember.create({
                    data: {
                        userId: toolUserId,
                        organizationId: organization.id,
                        role: 'ADMIN',
                    },
                });

                return;
            }

            const org = await tx.organization.findUnique({ where: { id: String(toolOrganizationId) } });
            if (!org) {
                throw new Error('Target organization not found for provisioning');
            }

            const existing = await tx.organizationMember.findUnique({
                where: { userId_organizationId: { userId: toolUserId, organizationId: org.id } },
                select: { role: true },
            });

            const nextRole = existing ? syncedOrgRole(existing.role, role, req.body.roleChosenInSuite === true) : mapRoleToOrgRole(role);
            await tx.organizationMember.upsert({
                where: {
                    userId_organizationId: {
                        userId: toolUserId,
                        organizationId: org.id,
                    },
                },
                update: {
                    role: nextRole,
                },
                create: {
                    userId: toolUserId,
                    organizationId: org.id,
                    role: nextRole,
                },
            });
            // Only a team lead can lead a team. Someone the Suite sets back to member stops leading
            // their teams, or those teams could never be saved again.
            if (nextRole !== 'TEAM_LEAD') {
                await tx.team.updateMany({ where: { organizationId: org.id, leadUserId: toolUserId }, data: { leadUserId: null } });
            }
            if (department !== undefined) {
                await applySuiteTeam(tx, { organizationId: org.id, userId: toolUserId, department });
            }
        });

        return res.status(200).json({ success: true, data: { synced: true } });
    } catch (error) {
        const message = error instanceof Error ? error.message : 'Internal server error';
        return res.status(400).json({ success: false, message });
    }
};

export const disableProvisioningUser = async (req: Request, res: Response) => {
    try {
        const toolUserId = parseRequiredString(req.params.userId, 'userId');
        const toolOrganizationId = parseOptionalOrgId(req.body.toolOrganizationId);

        const user = await prisma.user.findUnique({ where: { id: toolUserId } });
        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        if (toolOrganizationId) {
            await prisma.organizationMember.deleteMany({
                where: {
                    userId: toolUserId,
                    organizationId: toolOrganizationId,
                },
            });

            return res.status(200).json({ success: true, data: { disabled: true } });
        }

        await prisma.user.update({
            where: { id: toolUserId },
            data: {
                deletedAt: new Date(),
            },
        });

        return res.status(200).json({ success: true, data: { disabled: true } });
    } catch (error) {
        const message = error instanceof Error ? error.message : 'Internal server error';
        return res.status(400).json({ success: false, message });
    }
};
