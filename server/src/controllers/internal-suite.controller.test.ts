// Run with: npm test (node's built-in test runner through ts-node; no database needed).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildAdminSummary, buildStaffSummary } from './internal-suite.controller';

type Summary = ReturnType<typeof buildAdminSummary> | ReturnType<typeof buildStaffSummary>;

/** The suite drops the whole response if any limit in TOOL_SUMMARY_CONTRACT.md is broken. */
function assertWithinContract(summary: Summary) {
    assert.ok(summary.cards.length <= 6);
    assert.equal(summary.table.columns.length, 3);
    assert.ok(summary.table.rows.length <= 20);
    const strings: string[] = [summary.table.title, summary.table.action, ...summary.table.columns];
    for (const card of summary.cards) strings.push(card.label, card.value, card.note);
    for (const row of summary.table.rows) {
        assert.equal(row.cells.length, 3);
        assert.equal(typeof row.ok, 'boolean');
        strings.push(...row.cells);
    }
    for (const value of strings) {
        assert.equal(typeof value, 'string');
        assert.ok(value.length <= 120, `too long: ${value}`);
    }
}

const person = (name: string) => ({ name, email: `${name.split(' ')[0].toLowerCase()}@lagoon.test` });
const short = (date: Date) => date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

describe('buildAdminSummary', () => {
    const emmanuel = person('Emmanuel Adeyemi');
    const cycle = { cycle: '2026/27', periodStart: new Date('2026-09-01T00:00:00Z'), periodEnd: new Date('2027-07-31T00:00:00Z') };

    it('shows the cycle and where everyone is in it', () => {
        const summary = buildAdminSummary({
            cycle,
            members: [
                { userId: 'funmi', person: person('Funmi Oladele'), teamLead: emmanuel },
                { userId: 'ibrahim', person: person('Ibrahim Yusuf'), teamLead: emmanuel },
                { userId: 'sade', person: person('Sade Bakare'), teamLead: null },
                { userId: 'tobi', person: { name: null, email: 'tobi@lagoon.test' }, teamLead: null },
            ],
            appraisals: [
                { subjectUserId: 'ibrahim', status: 'GENERATED', createdBy: person('Admin User') },
                { subjectUserId: 'sade', status: 'GENERATED', createdBy: person('Adaeze Okonkwo') },
                { subjectUserId: 'sade', status: 'PUBLISHED', createdBy: person('Adaeze Okonkwo') },
            ],
        });

        assert.deepEqual(summary.cards, [
            { label: 'Current cycle', value: '2026/27', note: `${short(cycle.periodStart)} – ${short(cycle.periodEnd)}` },
            { label: 'Appraisals generated', value: '50%', note: '2 of 4 people' },
            { label: 'Appraisals published', value: '25%', note: '1 of 4' },
        ]);
        assert.equal(summary.table.title, 'Appraisal progress');
        assert.deepEqual(summary.table.columns, ['Staff member', 'Reviewer', 'Stage']);
        assert.equal(summary.table.action, 'Open cycle settings');
        assert.deepEqual(summary.table.rows, [
            { cells: ['Funmi Oladele', 'Emmanuel Adeyemi', 'Not started'], ok: false },
            { cells: ['tobi@lagoon.test', 'Not assigned', 'Not started'], ok: false },
            { cells: ['Ibrahim Yusuf', 'Emmanuel Adeyemi', 'Being prepared'], ok: true },
            { cells: ['Sade Bakare', 'Adaeze Okonkwo', 'Published'], ok: true },
        ]);
        assertWithinContract(summary);
    });

    it('reads sensibly before any appraisal exists', () => {
        const summary = buildAdminSummary({ cycle: null, members: [], appraisals: [] });
        assert.deepEqual(summary.cards, [
            { label: 'Current cycle', value: 'None yet', note: 'No appraisals generated yet' },
            { label: 'Appraisals generated', value: 'None', note: '0 of 0 people' },
            { label: 'Appraisals published', value: 'None', note: '0 of 0' },
        ]);
        assertWithinContract(summary);
    });

    it('keeps to the row and length limits', () => {
        const summary = buildAdminSummary({
            cycle: { cycle: 'C'.repeat(200), periodStart: null, periodEnd: null },
            members: Array.from({ length: 30 }, (_, i) => ({ userId: `u${i}`, person: person(`Person ${i} ${'x'.repeat(150)}`), teamLead: null })),
            appraisals: [],
        });
        assert.equal(summary.table.rows.length, 20);
        assertWithinContract(summary);
    });
});

describe('buildStaffSummary', () => {
    const due = new Date('2027-07-31T00:00:00Z');

    it('shows the person their appraisal, objectives and evidence', () => {
        const summary = buildStaffSummary({
            cycle: { cycle: '2026/27', periodStart: null, periodEnd: null },
            myAppraisal: { status: 'GENERATED' },
            lastRated: { overallRating: 'GOOD', cycle: '2025/26 year-end' },
            keyResults: [
                { title: 'Raise Year 8 reading ages', approvalStatus: 'APPROVED', evidence: 3, due },
                { title: 'Complete SEN diploma module 2', approvalStatus: 'APPROVED', evidence: 1, due },
                { title: 'Lead one parent workshop', approvalStatus: 'PENDING', evidence: 0, due },
                { title: 'Observe two colleagues', approvalStatus: 'REJECTED', evidence: 2, due },
            ],
        });

        assert.deepEqual(summary.cards, [
            { label: 'My appraisal', value: 'Being prepared', note: '2026/27' },
            { label: 'Objectives', value: '4', note: '2 approved, 1 awaiting approval' },
            { label: 'Last rating', value: 'Good', note: '2025/26 year-end' },
        ]);
        assert.equal(summary.table.title, 'My objectives');
        assert.deepEqual(summary.table.columns, ['Objective', 'Evidence', 'Due']);
        assert.equal(summary.table.action, 'Start self-review');
        assert.deepEqual(summary.table.rows.map((row) => [row.cells[1], row.ok]), [
            ['3 tasks', true],
            ['1 task', true],
            ['None yet', false],
            ['2 tasks', false],
        ]);
        assert.equal(summary.table.rows[0].cells[2], short(due));
        assertWithinContract(summary);
    });

    it('reads sensibly for someone new', () => {
        const summary = buildStaffSummary({ cycle: null, myAppraisal: null, lastRated: null, keyResults: [] });
        assert.deepEqual(summary.cards, [
            { label: 'My appraisal', value: 'No cycle yet', note: 'Nothing to do yet' },
            { label: 'Objectives', value: '0', note: 'None assigned yet' },
            { label: 'Last rating', value: 'None yet', note: 'No published appraisal' },
        ]);
        assertWithinContract(summary);
    });

    it('says when a cycle exists but nothing has started for this person', () => {
        const summary = buildStaffSummary({ cycle: { cycle: '2026/27', periodStart: null, periodEnd: null }, myAppraisal: null, lastRated: null, keyResults: [] });
        assert.deepEqual(summary.cards[0], { label: 'My appraisal', value: 'Not started', note: '2026/27' });
    });
});
