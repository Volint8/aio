import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'
import fs from 'fs'
import path from 'path'

const prisma = new PrismaClient()

// Safety: refuse to run seed script in production unless explicitly forced
const nodeEnv = process.env.NODE_ENV || 'development'
if (nodeEnv === 'production' && process.env.FORCE_SEED !== 'true') {
    console.error('Refusing to run seed in production environment. Set FORCE_SEED=true to override.')
    process.exit(1)
}

const ORG_NAME = 'Dummy Organization'
const ORG_SLUG = 'dummy-organization'
const TEAM_COUNT = 3
const MEMBER_COUNT = 15

// Same rule the API uses for organization and team names (normalizeOrgName in src/utils/org.utils.ts).
const normalizeName = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ')

type Role = 'ADMIN' | 'TEAM_LEAD' | 'MEMBER'
type Account = { email: string; password: string; name: string; role: Role; team?: number }

function accounts(): Account[] {
    const list: Account[] = [{ email: 'admin@example.com', password: 'Password123!', name: 'Admin User', role: 'ADMIN' }]
    for (let i = 1; i <= TEAM_COUNT; i++) {
        list.push({ email: `teamlead${i}@example.com`, password: 'TeamLead123!', name: `Team Lead ${i}`, role: 'TEAM_LEAD', team: i - 1 })
    }
    // Members are spread evenly across the teams.
    for (let i = 1; i <= MEMBER_COUNT; i++) {
        list.push({ email: `member${i}@example.com`, password: 'Member123!', name: `Member ${i}`, role: 'MEMBER', team: (i - 1) % TEAM_COUNT })
    }
    return list
}

async function main() {
    const existing = await prisma.organization.findUnique({ where: { slug: ORG_SLUG } })
    if (existing) {
        console.log(`"${ORG_NAME}" is already seeded; nothing to do. Reset the database to seed again.`)
        return
    }

    console.log('Seeding database with dummy accounts...')
    const list = accounts()
    const taken = await prisma.user.findMany({ where: { email: { in: list.map((a) => a.email) } }, select: { email: true } })
    if (taken.length > 0) {
        throw new Error(`These seed emails are already in use: ${taken.map((u) => u.email).join(', ')}. Reset the database to seed again.`)
    }

    // Hash outside the transaction: bcrypt is slow and would hold it open.
    const hashes = await Promise.all(list.map((a) => bcrypt.hash(a.password, 10)))

    const org = await prisma.$transaction(async (tx) => {
        const org = await tx.organization.create({
            data: { name: ORG_NAME, normalizedName: normalizeName(ORG_NAME), slug: ORG_SLUG }
        })

        const teams = []
        for (let i = 1; i <= TEAM_COUNT; i++) {
            teams.push(await tx.team.create({
                data: { organizationId: org.id, name: `Team ${i}`, normalizedName: normalizeName(`Team ${i}`) }
            }))
        }

        for (const [index, account] of list.entries()) {
            const user = await tx.user.create({
                data: {
                    email: account.email,
                    passwordHash: hashes[index],
                    name: account.name,
                    role: account.role === 'ADMIN' ? 'ADMIN' : 'USER',
                    isVerified: true,
                    signupSource: 'SYSTEM',
                    initialRole: account.role
                }
            })

            // A team member belongs to a team through primaryTeamId plus a team membership row,
            // the same way the API adds people to teams. Admins aren't in a team.
            const team = account.team === undefined ? undefined : teams[account.team]
            await tx.organizationMember.create({
                data: {
                    userId: user.id,
                    organizationId: org.id,
                    role: account.role,
                    primaryTeamId: team?.id ?? null,
                    ...(team ? { teamMemberships: { create: { teamId: team.id } } } : {})
                }
            })

            if (team && account.role === 'TEAM_LEAD') {
                await tx.team.update({ where: { id: team.id }, data: { leadUserId: user.id } })
            }
        }
        return org
    }, { timeout: 60_000 })

    const lines: string[] = ['# Dummy Accounts', '', `Organization: ${org.name} (slug: ${org.slug})`, '', '## Users', '']
    for (const a of list) {
        lines.push(`- **Name**: ${a.name}`)
        lines.push(`  - **Email**: ${a.email}`)
        lines.push(`  - **Password**: ${a.password}`)
        lines.push(`  - **Role**: ${a.role}`)
        if (a.team !== undefined) lines.push(`  - **Team**: Team ${a.team + 1}`)
        lines.push('')
    }
    const out = path.join(__dirname, '..', 'DUMMY_ACCOUNTS.md')
    fs.writeFileSync(out, lines.join('\n'))

    console.log(`Seeding complete. Wrote ${path.relative(process.cwd(), out) || out}`)
}

main()
    .catch((e) => {
        console.error(e)
        process.exitCode = 1
    })
    .finally(async () => {
        await prisma.$disconnect()
    })
