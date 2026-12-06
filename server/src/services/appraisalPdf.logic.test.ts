import { test } from 'node:test';
import assert from 'node:assert/strict';
import { badgeScore, contentsPageCount, inNameOrder, reportSubjectName } from './appraisalPdf.logic';

test('reportSubjectName: the report header first, then the subject', () => {
  assert.equal(reportSubjectName({ reportSections: { header: { name: 'Joy Udoh' } }, subjectName: 'x' }), 'Joy Udoh');
  assert.equal(reportSubjectName({ subjectName: 'Growth' }), 'Growth');
  assert.equal(reportSubjectName({ subjectUser: { name: null, email: 'a@b.co' } }), 'a@b.co');
  assert.equal(reportSubjectName({}), 'Organisation');
});

test('inNameOrder: alphabetical, case ignored, without changing the input', () => {
  const input = [{ subjectName: 'veronica Udoh' }, { subjectName: 'Ejiose Ikuenobe' }, { subjectName: 'Idoko Adoyi' }];
  assert.deepEqual(inNameOrder(input).map((r) => r.subjectName), ['Ejiose Ikuenobe', 'Idoko Adoyi', 'veronica Udoh']);
  assert.equal(input[0].subjectName, 'veronica Udoh');
});

test('contentsPageCount: one page until it fills up', () => {
  assert.equal(contentsPageCount(0), 1);
  assert.equal(contentsPageCount(11), 1);
  assert.equal(contentsPageCount(26), 1);
  assert.equal(contentsPageCount(27), 2);
});

test('badgeScore: fits the circle', () => {
  assert.equal(badgeScore(17.39), '17.4');
  assert.equal(badgeScore(80), '80');
  assert.equal(badgeScore('62.25'), '62.3');
  assert.equal(badgeScore(null), '—');
  assert.equal(badgeScore('No data recorded'), '—');
});
