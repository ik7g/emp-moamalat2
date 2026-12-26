import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INACTIVITY_TIMEOUT_MS,
  buildPerformanceSummary,
  buildSafeCsvContent,
  canAccessPage,
  filterAndSortTransactions,
  filterTransactionsForUser,
  getArabicDayName,
  isSessionInactive,
  isSessionRevokedByOtherDevice,
  sanitizeText,
  validateDualName,
  validatePassword,
  validateTransactionInput,
} from './security.ts';
import { DEFAULT_ROLE_PERMISSIONS, type TransactionRecord } from '../types/models.ts';

test('sanitizeText strips XSS vectors while keeping Arabic text intact', () => {
  const dirty = '<script>alert("xss")</script>ملاحظة مهمة onclick=evil() javascript:void(0)';
  const clean = sanitizeText(dirty, 500);
  assert.equal(clean.includes('<script>'), false);
  assert.equal(clean.includes('javascript:'), false);
  assert.equal(clean.includes('onclick='), false);
  assert.ok(clean.includes('ملاحظة مهمة'));
});

test('validateDualName enforces at least two words and blocks single names or HTML', () => {
  assert.equal(validateDualName('أحمد').valid, false);
  assert.equal(validateDualName('أحمد محمد').valid, true);
  assert.equal(validateDualName('سارة عبدالله القحطاني').valid, true);
  assert.equal(validateDualName('أحمد <script>').valid, false);
  assert.equal(validateDualName('أحمد 123').valid, false);
});

test('validatePassword requires 8+ chars with letters and numbers', () => {
  assert.equal(validatePassword('abc123').valid, false);
  assert.equal(validatePassword('abcdefgh').valid, false);
  assert.equal(validatePassword('12345678').valid, false);
  assert.equal(validatePassword('Pass1234').valid, true);
  assert.equal(validatePassword('كلمة1234').valid, true);
});

test('getArabicDayName computes exact Arabic weekday from YYYY-MM-DD', () => {
  assert.equal(getArabicDayName('2026-12-25'), 'الجمعة');
  assert.equal(getArabicDayName('2026-12-27'), 'الأحد');
  assert.equal(getArabicDayName('invalid'), '');
});

test('validateTransactionInput validates count, date, dayName, and sanitizes notes', () => {
  const bad = validateTransactionInput({ count: 0, date: '2026-12-25', notes: 'test' });
  assert.equal(bad.valid, false);

  const ok = validateTransactionInput({
    count: 15,
    date: '2026-12-25',
    notes: '<b>إنجاز</b> المعاملات الصباحية',
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.count, 15);
  assert.equal(ok.dayName, 'الجمعة');
  assert.equal(ok.monthKey, '2026-12');
  assert.equal(ok.notes, 'إنجاز المعاملات الصباحية');
});

test('RBAC enforces strict isolation for employees and blocks forbidden supervisor pages', () => {
  assert.equal(canAccessPage('employee', 'new-transaction', DEFAULT_ROLE_PERMISSIONS), true);
  assert.equal(canAccessPage('employee', 'all-report', DEFAULT_ROLE_PERMISSIONS), false);
  assert.equal(canAccessPage('employee', 'users-admin', DEFAULT_ROLE_PERMISSIONS), false);
  assert.equal(canAccessPage('supervisor', 'all-report', DEFAULT_ROLE_PERMISSIONS), true);
  assert.equal(canAccessPage('supervisor', 'users-admin', DEFAULT_ROLE_PERMISSIONS), false);
  assert.equal(canAccessPage('supervisor', 'permissions-admin', DEFAULT_ROLE_PERMISSIONS), false);
  assert.equal(canAccessPage('admin', 'permissions-admin', DEFAULT_ROLE_PERMISSIONS), true);

  const sampleTxs: TransactionRecord[] = [
    {
      id: '1',
      registrationNumber: 1,
      userId: 'u1',
      employeeName: 'أحمد علي',
      count: 10,
      date: '2026-12-01',
      monthKey: '2026-12',
      dayName: 'الثلاثاء',
      notes: '',
      createdAt: '',
      updatedAt: '',
    },
    {
      id: '2',
      registrationNumber: 2,
      userId: 'u2',
      employeeName: 'خالد سعد',
      count: 25,
      date: '2026-12-02',
      monthKey: '2026-12',
      dayName: 'الأربعاء',
      notes: '',
      createdAt: '',
      updatedAt: '',
    },
  ];
  assert.equal(
    filterTransactionsForUser(sampleTxs, 'u1', 'employee', DEFAULT_ROLE_PERMISSIONS).length,
    1
  );
  assert.equal(
    filterTransactionsForUser(sampleTxs, 'u1', 'admin', DEFAULT_ROLE_PERMISSIONS).length,
    2
  );
});

test('buildPerformanceSummary ranks employees and flags top performer', () => {
  const txs: TransactionRecord[] = [
    {
      id: '1',
      registrationNumber: 1,
      userId: 'u1',
      employeeName: 'أحمد علي',
      count: 10,
      date: '2026-12-01',
      monthKey: '2026-12',
      dayName: 'الثلاثاء',
      notes: '',
      createdAt: '',
      updatedAt: '',
    },
    {
      id: '2',
      registrationNumber: 2,
      userId: 'u2',
      employeeName: 'سارة محمد',
      count: 30,
      date: '2026-12-02',
      monthKey: '2026-12',
      dayName: 'الأربعاء',
      notes: '',
      createdAt: '',
      updatedAt: '',
    },
    {
      id: '3',
      registrationNumber: 3,
      userId: 'u1',
      employeeName: 'أحمد علي',
      count: 5,
      date: '2026-12-03',
      monthKey: '2026-12',
      dayName: 'الخميس',
      notes: '',
      createdAt: '',
      updatedAt: '',
    },
  ];

  const summary = buildPerformanceSummary(txs);
  assert.equal(summary.length, 2);
  assert.equal(summary[0].employeeName, 'سارة محمد');
  assert.equal(summary[0].totalTransactions, 30);
  assert.equal(summary[0].submissionCount, 1);
  assert.equal(summary[0].isTopPerformer, true);
  assert.equal(summary[1].totalTransactions, 15);
  assert.equal(summary[1].submissionCount, 2);
  assert.equal(summary[1].isTopPerformer, false);
});

test('buildSafeCsvContent neutralizes Excel formula injection', () => {
  const csv = buildSafeCsvContent(['الاسم', 'ملاحظات'], [['أحمد علي', '=CMD()']]);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes(`"'=CMD()"`));
});

test('isSessionInactive triggers after 10 minutes of inactivity', () => {
  assert.equal(INACTIVITY_TIMEOUT_MS, 600_000);
  const base = 1_700_000_000_000;
  assert.equal(isSessionInactive(base, base + 9 * 60 * 1000), false);
  assert.equal(isSessionInactive(base, base + 10 * 60 * 1000), true);
  assert.equal(isSessionInactive(base, base + 12 * 60 * 1000), true);
});

test('isSessionRevokedByOtherDevice detects newer server epoch only beyond tolerance', () => {
  const localEpoch = Date.parse('2026-12-25T10:00:00.000Z');
  assert.equal(isSessionRevokedByOtherDevice('2026-12-25T10:00:00.500Z', localEpoch), false);
  assert.equal(isSessionRevokedByOtherDevice('2026-12-25T10:00:05.000Z', localEpoch), true);
  assert.equal(isSessionRevokedByOtherDevice(undefined, localEpoch), false);
  assert.equal(isSessionRevokedByOtherDevice('2026-12-25T10:00:05.000Z', null), false);
});

test('filterAndSortTransactions searches, filters by period, and sorts accurately', () => {
  const txs: TransactionRecord[] = [
    {
      id: '1',
      registrationNumber: 10,
      userId: 'u1',
      employeeName: 'أحمد علي',
      count: 4,
      date: '2026-12-25',
      monthKey: '2026-12',
      dayName: 'الجمعة',
      notes: 'توثيق جوازات',
      createdAt: '',
      updatedAt: '',
    },
    {
      id: '2',
      registrationNumber: 12,
      userId: 'u1',
      employeeName: 'أحمد علي',
      count: 15,
      date: '2026-12-21',
      monthKey: '2026-12',
      dayName: 'الإثنين',
      notes: 'تصديق شهادات',
      createdAt: '',
      updatedAt: '',
    },
    {
      id: '3',
      registrationNumber: 11,
      userId: 'u1',
      employeeName: 'أحمد علي',
      count: 8,
      date: '2026-12-10',
      monthKey: '2026-12',
      dayName: 'الخميس',
      notes: 'تأشيرات',
      createdAt: '',
      updatedAt: '',
    },
  ];

  // Search by registration number or Arabic notes
  assert.deepEqual(
    filterAndSortTransactions(txs, { search: '#12' }).map((t) => t.id),
    ['2']
  );
  assert.deepEqual(
    filterAndSortTransactions(txs, { search: 'جوازات' }).map((t) => t.id),
    ['1']
  );

  // Period filtering relative to todayStr
  assert.deepEqual(
    filterAndSortTransactions(txs, { period: 'today', todayStr: '2026-12-25' }).map((t) => t.id),
    ['1']
  );
  assert.deepEqual(
    filterAndSortTransactions(txs, { period: 'last7days', todayStr: '2026-12-25' }).map((t) => t.id),
    ['2', '1']
  );

  // Sort by count ascending / descending
  assert.deepEqual(
    filterAndSortTransactions(txs, { sortBy: 'count', sortDir: 'desc' }).map((t) => t.id),
    ['2', '3', '1']
  );
  assert.deepEqual(
    filterAndSortTransactions(txs, { sortBy: 'registrationNumber', sortDir: 'asc' }).map((t) => t.id),
    ['1', '3', '2']
  );
});

