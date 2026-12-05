import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCompletionDate } from './task.controller';

const now = new Date('2026-12-05T10:00:00Z');

test('accepts a past calendar day and pins it to midday UTC', () => {
  const r = parseCompletionDate('2026-12-02', now);
  assert.ok('date' in r);
  assert.equal((r as { date: Date }).date.toISOString(), '2026-12-02T12:00:00.000Z');
});

test('accepts today, and tomorrow-in-UTC for people ahead of UTC', () => {
  assert.ok('date' in parseCompletionDate('2026-12-05', now));
  assert.ok('date' in parseCompletionDate('2026-12-06', now));
});

test('refuses the future', () => {
  assert.deepEqual(parseCompletionDate('2026-12-08', now), { error: "The day the work was done can't be in the future." });
});

test('refuses more than a year back', () => {
  assert.deepEqual(parseCompletionDate('2025-11-01', now), { error: 'You can log work from the last 12 months.' });
});

test('refuses junk', () => {
  for (const v of ['', 'yesterday', 42, null, '2026-13-45']) {
    assert.ok('error' in parseCompletionDate(v, now), String(v));
  }
});

test('evidence links: web addresses only', async () => {
  const { parseEvidenceLink } = await import('./task.controller');
  assert.deepEqual(parseEvidenceLink('https://docs.example.com/a?b=1'), { url: 'https://docs.example.com/a?b=1' });
  assert.deepEqual(parseEvidenceLink('  drive.example.com/file  '), { url: 'https://drive.example.com/file' });
  assert.ok('error' in parseEvidenceLink('javascript:alert(1)'));
  assert.ok('error' in parseEvidenceLink('JavaScript:alert(1)'));
  assert.ok('error' in parseEvidenceLink('data:text/html,hi'));
  assert.ok('error' in parseEvidenceLink('notalink'));
  assert.ok('error' in parseEvidenceLink(''));
  assert.ok('error' in parseEvidenceLink(undefined));
  assert.ok('error' in parseEvidenceLink(`https://a.example/${'x'.repeat(2100)}`));
});
