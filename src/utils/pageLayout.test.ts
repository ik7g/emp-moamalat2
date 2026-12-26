import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_PAGE_IDS,
  addPageElement,
  computeDynamicMetric,
  deletePageElement,
  getDefaultPageLayout,
  getEffectivePageLayout,
  getMissingBuiltinElements,
  isSafeExternalUrl,
  movePageElement,
  resetPageLayout,
  sanitizePageLayouts,
  updatePageElement,
} from './pageLayout.ts';
import type { AppUser, TransactionRecord } from '../types/models.ts';
import { getTodayDateString } from './security.ts';

test('every PageId has a valid non-empty default blueprint', () => {
  for (const pageId of ALL_PAGE_IDS) {
    const layout = getDefaultPageLayout(pageId);
    assert.equal(layout.pageId, pageId);
    assert.ok(layout.elements.length >= 2, `Expected at least 2 elements on ${pageId}`);
    assert.equal(layout.elements[0].builtinKey, 'header');
  }

  const newTx = getDefaultPageLayout('new-transaction');
  const keys = newTx.elements.map((e) => e.builtinKey);
  assert.deepEqual(keys, [
    'header',
    'kpi-today',
    'kpi-month',
    'kpi-last-reg',
    'kpi-rank',
    'entry-form',
    'quick-daily-stats',
    'recent-table',
  ]);
  assert.equal(newTx.elements.find((e) => e.builtinKey === 'kpi-today')?.colSpan, 'quarter');
  assert.equal(newTx.elements.find((e) => e.builtinKey === 'entry-form')?.colSpan, 'half');
  assert.equal(newTx.elements.find((e) => e.builtinKey === 'quick-daily-stats')?.colSpan, 'half');
  assert.equal(newTx.elements.find((e) => e.builtinKey === 'recent-table')?.colSpan, 'full');
});

test('CRUD + reordering + restoring missing builtins works immutably', () => {
  const base = getEffectivePageLayout('new-transaction');
  const initialCount = base.elements.length;

  // Add custom notice
  const added = addPageElement(base, {
    kind: 'notice',
    title: 'تعميم إداري هام',
    content: 'يرجى إغلاق جميع المعاملات قبل نهاية الدوام.',
    visible: true,
    colSpan: 'full',
    tone: 'amber',
  });
  assert.equal(added.elements.length, initialCount + 1);
  assert.equal(base.elements.length, initialCount);

  const customEl = added.elements[added.elements.length - 1];
  assert.equal(customEl.title, 'تعميم إداري هام');

  // Move up
  const movedUp = movePageElement(added, customEl.id, 'up');
  assert.equal(movedUp.elements[initialCount - 1].id, customEl.id);

  // Move down
  const movedDown = movePageElement(movedUp, customEl.id, 'down');
  assert.equal(movedDown.elements[initialCount].id, customEl.id);

  // Edit element
  const edited = updatePageElement(movedDown, customEl.id, {
    title: 'تعميم محدث',
    visible: false,
    colSpan: 'half',
  });
  const editedEl = edited.elements.find((e) => e.id === customEl.id)!;
  assert.equal(editedEl.title, 'تعميم محدث');
  assert.equal(editedEl.visible, false);
  assert.equal(editedEl.colSpan, 'half');

  // Delete built-in kpi-today and detect it in missing builtins
  const withoutKpi = deletePageElement(edited, 'builtin:kpi-today');
  assert.equal(withoutKpi.elements.some((e) => e.id === 'builtin:kpi-today'), false);
  const missing = getMissingBuiltinElements('new-transaction', withoutKpi.elements);
  assert.equal(missing.length, 1);
  assert.equal(missing[0].builtinKey, 'kpi-today');

  // Reset layout restores original defaults
  const reset = resetPageLayout('new-transaction');
  assert.equal(reset.elements.length, initialCount);
  assert.equal(reset.elements.some((e) => e.id === 'builtin:kpi-today'), true);
});

test('sanitizePageLayouts strips XSS and blocks unsafe URL schemes', () => {
  assert.equal(isSafeExternalUrl('https://portal.gov.sa/docs'), true);
  assert.equal(isSafeExternalUrl('http://intranet.local/guide'), true);
  assert.equal(isSafeExternalUrl('javascript:alert(1)'), false);
  assert.equal(isSafeExternalUrl('data:text/html,<script>alert(1)</script>'), false);

  const sanitized = sanitizePageLayouts({
    'my-report': {
      pageId: 'my-report',
      elements: [
        {
          id: 'custom-1',
          kind: 'notice',
          title: '<script>alert(1)</script>تنبيه رسمي',
          content: '<img src=x onerror=alert(1)>محتوى آمن',
          visible: true,
          colSpan: 'full',
          tone: 'emerald',
        },
        {
          id: 'custom-link',
          kind: 'link',
          title: 'دليل العمل',
          url: 'javascript:alert(1)',
          visible: true,
          colSpan: 'half',
        },
        {
          id: 'custom-sig',
          kind: 'signature',
          title: 'أ. خالد السعيد',
          subtitle: 'مدير العمليات',
          visible: true,
          colSpan: 'third',
        },
        {
          id: 'bad-builtin',
          kind: 'builtin',
          builtinKey: 'non-existent-key',
          title: 'عنصر مزيف',
          visible: true,
          colSpan: 'full',
        },
      ],
    },
    'invalid-page-id': {
      pageId: 'invalid-page-id',
      elements: [],
    },
  });

  assert.ok(sanitized['my-report']);
  assert.equal((sanitized as Record<string, unknown>)['invalid-page-id'], undefined);
  assert.equal(sanitized['my-report']!.elements.length, 3);
  assert.equal(sanitized['my-report']!.elements[0].title, 'تنبيه رسمي');
  assert.equal(sanitized['my-report']!.elements[0].content, 'محتوى آمن');
  assert.equal(sanitized['my-report']!.elements[1].url, undefined);
  assert.equal(sanitized['my-report']!.elements[2].kind, 'signature');
  assert.equal(sanitized['my-report']!.elements[2].colSpan, 'third');
});

test('computeDynamicMetric calculates live KPI values accurately', () => {
  const today = getTodayDateString();
  const user: AppUser = {
    uid: 'u1',
    email: 'a@example.com',
    dualName: 'أحمد صالح',
    role: 'employee',
    isBanned: false,
    createdAt: '',
    updatedAt: '',
  };
  const txs: TransactionRecord[] = [
    {
      id: 't1',
      registrationNumber: 1,
      userId: 'u1',
      employeeName: 'أحمد صالح',
      count: 5,
      date: today,
      monthKey: today.slice(0, 7),
      dayName: 'الأحد',
      notes: '',
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 't2',
      registrationNumber: 2,
      userId: 'u2',
      employeeName: 'خالد محمد',
      count: 10,
      date: '2026-12-01',
      monthKey: '2026-12',
      dayName: 'الثلاثاء',
      notes: '',
      createdAt: '',
      updatedAt: '',
    },
  ];

  const myToday = computeDynamicMetric({
    metricKey: 'today-my-count',
    transactions: txs,
    counters: { lastRegistrationNumber: 2, updatedAt: '' },
    user,
  });
  assert.equal(myToday.value, (5).toLocaleString('ar-EG'));

  const totalMonth = computeDynamicMetric({
    metricKey: 'month-total-count',
    transactions: txs,
    counters: { lastRegistrationNumber: 2, updatedAt: '' },
    user,
  });
  assert.equal(totalMonth.value, (15).toLocaleString('ar-EG'));

  const lastReg = computeDynamicMetric({
    metricKey: 'last-reg-number',
    transactions: txs,
    counters: { lastRegistrationNumber: 42, updatedAt: '' },
    user,
  });
  assert.equal(lastReg.value, '#42');

  const rank = computeDynamicMetric({
    metricKey: 'my-rank',
    transactions: txs,
    user,
  });
  assert.equal(rank.value, `#${(2).toLocaleString('ar-EG')}`);
});
