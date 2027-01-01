import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AUDIT_STANDARDS,
  FINDING_TYPES,
  createReviewExpiry,
  isNonconformity,
  parseClauseReferences,
  validateClosure,
} from '../../src/utils/clientAuditHelpers.js';

test('audit standards include ISMS, QMS, EMS, and SOC 2', () => {
  assert.deepEqual(AUDIT_STANDARDS.map((item) => item.value), [
    'ISO/IEC 27001:2022', 'ISO 9001:2026', 'ISO 14001', 'SOC 2',
  ]);
});

test('review access expiry accepts only 7, 30, or 90 days', () => {
  const baseTime = Date.UTC(2027, 0, 1);
  assert.equal(createReviewExpiry(7, baseTime), new Date(baseTime + 7 * 86400000).toISOString());
  assert.equal(createReviewExpiry('30', baseTime), new Date(baseTime + 30 * 86400000).toISOString());
  assert.equal(createReviewExpiry(90, baseTime), new Date(baseTime + 90 * 86400000).toISOString());
  assert.throws(() => createReviewExpiry(14, baseTime), RangeError);
});

test('clause and control references are trimmed, empty values removed, and duplicates collapsed', () => {
  assert.deepEqual(parseClauseReferences(' A.5.1, 4.1, A.5.1, , 9.2 '), ['A.5.1', '4.1', '9.2']);
});

test('only minor and major nonconformities require a corrective action workflow', () => {
  assert.equal(isNonconformity('minor_nc'), true);
  assert.equal(isNonconformity('major_nc'), true);
  assert.equal(isNonconformity('observation'), false);
  assert.equal(FINDING_TYPES.length, 5);
});

test('closure requires root cause, corrective action, and verification', () => {
  assert.match(validateClosure({}), /root cause/);
  assert.match(validateClosure({ root_cause: 'Cause found' }), /corrective action/);
  assert.match(validateClosure({ root_cause: 'Cause found', corrective_action: 'Fix applied' }), /verification/);
  assert.equal(validateClosure({ root_cause: 'Cause', corrective_action: 'Fix', closure_verification: 'Test passed' }), '');
});
