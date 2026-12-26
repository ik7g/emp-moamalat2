import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Calendar,
  CalendarCheck,
  CheckCircle2,
  ClipboardList,
  FilePlus2,
  Hash,
  Layers,
  Lock,
  MessageSquareText,
  Search,
  TrendingUp,
  Trophy,
  User,
  X,
} from 'lucide-react';
import { createTransaction } from '../services/dataStore.ts';
import type {
  AppUser,
  PageElementConfig,
  PageLayoutConfig,
  SystemCountersState,
  TransactionRecord,
} from '../types/models.ts';
import { getEffectivePageLayout } from '../utils/pageLayout.ts';
import {
  type RecentTxPeriodFilter,
  type RecentTxSortField,
  type SortDirection,
  buildPerformanceSummary,
  filterAndSortTransactions,
  formatArabicMonthLabel,
  getArabicDayName,
  getCurrentMonthKey,
  getTodayDateString,
  validateTransactionInput,
} from '../utils/security.ts';
import { ConfigurablePageGrid } from './PageLayoutRenderer.tsx';

interface NewTransactionPageProps {
  user: AppUser;
  counters: SystemCountersState;
  recentMyTransactions: TransactionRecord[];
  allVisibleTransactions: TransactionRecord[];
  layout?: PageLayoutConfig;
  onCreated?: (tx: TransactionRecord) => void;
}

export const NewTransactionPage: React.FC<NewTransactionPageProps> = ({
  user,
  counters,
  recentMyTransactions,
  allVisibleTransactions,
  layout,
  onCreated,
}) => {
  const [count, setCount] = useState<string>('1');
  const [date, setDate] = useState<string>(() => getTodayDateString());
  const [notes, setNotes] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Search, period filter, and sorting state for full-width recent-table
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [periodFilter, setPeriodFilter] = useState<RecentTxPeriodFilter>('all');
  const [sortBy, setSortBy] = useState<RecentTxSortField>('registrationNumber');
  const [sortDir, setSortDir] = useState<SortDirection>('desc');
  const [showAllRows, setShowAllRows] = useState<boolean>(false);

  const todayStr = getTodayDateString();
  const todayArabicDay = useMemo(() => getArabicDayName(todayStr), [todayStr]);
  const currentMonthKey = getCurrentMonthKey();
  const nextRegNumber = counters.lastRegistrationNumber + 1;
  const computedDayName = useMemo(() => getArabicDayName(date), [date]);

  const filteredRecentTransactions = useMemo(
    () =>
      filterAndSortTransactions(recentMyTransactions, {
        search: searchQuery,
        period: periodFilter,
        sortBy,
        sortDir,
        todayStr,
        monthKey: currentMonthKey,
      }),
    [recentMyTransactions, searchQuery, periodFilter, sortBy, sortDir, todayStr, currentMonthKey]
  );

  const visibleRecentRows = useMemo(() => {
    if (showAllRows || searchQuery.trim() || periodFilter !== 'all') {
      return filteredRecentTransactions;
    }
    return filteredRecentTransactions.slice(0, 12);
  }, [filteredRecentTransactions, showAllRows, searchQuery, periodFilter]);

  const kpiStats = useMemo(() => {
    const todayRows = recentMyTransactions.filter((tx) => tx.date === todayStr);
    const todayTotal = todayRows.reduce((sum, tx) => sum + tx.count, 0);
    const monthTotal = recentMyTransactions.reduce((sum, tx) => sum + tx.count, 0);

    const summary = buildPerformanceSummary(allVisibleTransactions);
    const mySummary = summary.find((row) => row.userId === user.uid);
    const totalPeers = summary.length;

    return {
      todayTotal,
      todayEntries: todayRows.length,
      monthTotal,
      monthEntries: recentMyTransactions.length,
      myRank: mySummary?.rank ?? null,
      totalPeers,
    };
  }, [recentMyTransactions, allVisibleTransactions, todayStr, user.uid]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    const check = validateTransactionInput({
      count: Number(count),
      date,
      notes,
    });
    if (!check.valid) {
      setError(check.error || 'يرجى التحقق من البيانات المدخلة.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await createTransaction(user, {
        count: check.count!,
        date: check.date!,
        notes: check.notes ?? '',
      });
      setSuccessMsg(
        `تم تسجيل المعاملة بنجاح برقم قيد (${created.registrationNumber}) وبعدد (${created.count}) معاملة ليوم ${created.dayName}.`
      );
      setCount('1');
      setNotes('');
      onCreated?.(created);
    } catch (err) {
      setError((err as Error).message || 'تعذر حفظ المعاملة.');
    } finally {
      setSubmitting(false);
    }
  };

  const activeLayout = layout ?? getEffectivePageLayout('new-transaction');

  const renderBuiltin = (el: PageElementConfig): React.ReactNode => {
    switch (el.builtinKey) {
      case 'header':
        return (
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
                {el.title}
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                {el.subtitle || 'توثيق فوري للمعاملات برقم قيد تسلسلي محمي'} · {formatArabicMonthLabel(currentMonthKey)}
              </p>
            </div>
          </div>
        );

      case 'kpi-today':
        return (
          <div className="enterprise-card rounded-2xl p-5 flex items-center justify-between gap-4 h-full hover:shadow-md transition-all duration-150">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {el.title}
              </p>
              <p className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold tabular-nums text-emerald-600 dark:text-emerald-400">
                {kpiStats.todayTotal.toLocaleString('ar-EG')}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {kpiStats.todayEntries > 0
                  ? `${kpiStats.todayEntries.toLocaleString('ar-EG')} قيد مسجل اليوم`
                  : el.subtitle || 'لا توجد قيود مسجلة اليوم'}
              </p>
            </div>
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
              <CalendarCheck className="h-6 w-6" />
            </div>
          </div>
        );

      case 'kpi-month':
        return (
          <div className="enterprise-card rounded-2xl p-5 flex items-center justify-between gap-4 h-full hover:shadow-md transition-all duration-150">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {el.title}
              </p>
              <p className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold tabular-nums text-indigo-600 dark:text-indigo-400">
                {kpiStats.monthTotal.toLocaleString('ar-EG')}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                عبر {kpiStats.monthEntries.toLocaleString('ar-EG')} عملية إدخال
              </p>
            </div>
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-indigo-500/12 text-indigo-600 dark:text-indigo-400">
              <Layers className="h-6 w-6" />
            </div>
          </div>
        );

      case 'kpi-last-reg':
        return (
          <div className="enterprise-card rounded-2xl p-5 flex items-center justify-between gap-4 h-full hover:shadow-md transition-all duration-150">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {el.title}
              </p>
              <p className="mt-1.5 font-mono-tabular text-2xl sm:text-3xl font-extrabold text-amber-600 dark:text-amber-400">
                #{counters.lastRegistrationNumber.toLocaleString('en-US')}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
                القيد التالي: #{nextRegNumber}
              </p>
            </div>
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-500/12 text-amber-600 dark:text-amber-400">
              <Hash className="h-6 w-6" />
            </div>
          </div>
        );

      case 'kpi-rank':
        return (
          <div className="enterprise-card rounded-2xl p-5 flex items-center justify-between gap-4 h-full hover:shadow-md transition-all duration-150">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {el.title}
              </p>
              <p className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold tabular-nums text-cyan-600 dark:text-cyan-400">
                {kpiStats.myRank ? `#${kpiStats.myRank.toLocaleString('ar-EG')}` : '—'}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {kpiStats.myRank
                  ? kpiStats.totalPeers > 1
                    ? `من أصل ${kpiStats.totalPeers.toLocaleString('ar-EG')} موظفين نشطين`
                    : 'سجل إنجاز الشهر الحالي'
                  : el.subtitle || 'سجّل معاملة لتفعيل الترتيب'}
              </p>
            </div>
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-cyan-500/12 text-cyan-600 dark:text-cyan-400">
              <Trophy className="h-6 w-6" />
            </div>
          </div>
        );

      case 'kpi-strip':
        return (
          <section aria-label="ملخص المؤشرات السريعة" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* KPI 1: Today's Transactions */}
        <div className="enterprise-card rounded-2xl p-5 flex items-center justify-between gap-4 hover:shadow-md transition-all duration-150">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              إجمالي معاملات اليوم
            </p>
            <p className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold tabular-nums text-emerald-600 dark:text-emerald-400">
              {kpiStats.todayTotal.toLocaleString('ar-EG')}
            </p>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {kpiStats.todayEntries > 0
                ? `${kpiStats.todayEntries.toLocaleString('ar-EG')} قيد مسجل اليوم`
                : 'لا توجد قيود مسجلة اليوم'}
            </p>
          </div>
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
            <CalendarCheck className="h-6 w-6" />
          </div>
        </div>

        {/* KPI 2: Month's Transactions */}
        <div className="enterprise-card rounded-2xl p-5 flex items-center justify-between gap-4 hover:shadow-md transition-all duration-150">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              إجمالي معاملات الشهر
            </p>
            <p className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold tabular-nums text-indigo-600 dark:text-indigo-400">
              {kpiStats.monthTotal.toLocaleString('ar-EG')}
            </p>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              عبر {kpiStats.monthEntries.toLocaleString('ar-EG')} عملية إدخال
            </p>
          </div>
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-indigo-500/12 text-indigo-600 dark:text-indigo-400">
            <Layers className="h-6 w-6" />
          </div>
        </div>

        {/* KPI 3: Last Registration Number */}
        <div className="enterprise-card rounded-2xl p-5 flex items-center justify-between gap-4 hover:shadow-md transition-all duration-150">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              آخر رقم قيد مسجل
            </p>
            <p className="mt-1.5 font-mono-tabular text-2xl sm:text-3xl font-extrabold text-amber-600 dark:text-amber-400">
              #{counters.lastRegistrationNumber.toLocaleString('en-US')}
            </p>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
              القيد التالي: #{nextRegNumber}
            </p>
          </div>
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-500/12 text-amber-600 dark:text-amber-400">
            <Hash className="h-6 w-6" />
          </div>
        </div>

        {/* KPI 4: Employee Rank */}
        <div className="enterprise-card rounded-2xl p-5 flex items-center justify-between gap-4 hover:shadow-md transition-all duration-150">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              ترتيب الموظف
            </p>
            <p className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold tabular-nums text-cyan-600 dark:text-cyan-400">
              {kpiStats.myRank ? `#${kpiStats.myRank.toLocaleString('ar-EG')}` : '—'}
            </p>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {kpiStats.myRank
                ? kpiStats.totalPeers > 1
                  ? `من أصل ${kpiStats.totalPeers.toLocaleString('ar-EG')} موظفين نشطين`
                  : 'سجل إنجاز الشهر الحالي'
                : 'سجّل معاملة لتفعيل الترتيب'}
            </p>
          </div>
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-cyan-500/12 text-cyan-600 dark:text-cyan-400">
            <Trophy className="h-6 w-6" />
          </div>
        </div>
          </section>
        );

      case 'entry-form':
        return (
          <form
            onSubmit={handleSubmit}
            className="h-full enterprise-card rounded-2xl p-5 sm:p-6 flex flex-col justify-between space-y-5"
          >
            <div className="space-y-5">
              <div className="flex items-center gap-3 border-b border-[var(--border-subtle)] pb-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)]">
                  <FilePlus2 className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                    {el.title}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {el.subtitle || 'تُغلق المعاملة تلقائياً بعد الاعتماد لضمان سلامة التدقيق'}
                  </p>
                </div>
              </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 p-3.5 text-xs sm:text-sm text-red-800 dark:text-red-200"
              >
                {error}
              </div>
            )}

            {successMsg && (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50 dark:bg-emerald-950/40 p-3.5 text-xs sm:text-sm text-emerald-800 dark:text-emerald-200"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{successMsg}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Read-only Auto Registration Number */}
              <div>
                <label htmlFor="tx-reg-num" className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  <Hash className="h-3.5 w-3.5 text-slate-400" />
                  <span>رقم القيد (تلقائي)</span>
                </label>
                <div className="relative">
                  <input
                    id="tx-reg-num"
                    type="text"
                    readOnly
                    value={String(nextRegNumber)}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3.5 py-2.5 text-sm font-mono-tabular font-bold text-slate-900 dark:text-white cursor-not-allowed"
                  />
                  <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                </div>
              </div>

              {/* Read-only Employee Dual Name */}
              <div>
                <label htmlFor="tx-employee-name" className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  <User className="h-3.5 w-3.5 text-slate-400" />
                  <span>اسم الموظف</span>
                </label>
                <div className="relative">
                  <input
                    id="tx-employee-name"
                    type="text"
                    readOnly
                    value={user.dualName}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3.5 py-2.5 text-sm font-semibold text-slate-900 dark:text-white cursor-not-allowed"
                  />
                  <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {/* Count */}
              <div>
                <label htmlFor="tx-count" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  عدد المعاملات
                </label>
                <input
                  id="tx-count"
                  type="number"
                  min={1}
                  max={100000}
                  step={1}
                  required
                  value={count}
                  onChange={(e) => setCount(e.target.value)}
                  className="enterprise-input w-full bg-[var(--surface-bg)] px-3.5 py-2.5 text-sm font-mono-tabular font-bold text-slate-900 dark:text-white"
                />
              </div>

              {/* Date */}
              <div>
                <label htmlFor="tx-date" className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  <Calendar className="h-3.5 w-3.5 text-slate-400" />
                  <span>التاريخ</span>
                </label>
                <input
                  id="tx-date"
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="enterprise-input w-full bg-[var(--surface-bg)] px-3.5 py-2.5 text-sm font-mono-tabular text-slate-900 dark:text-white"
                />
              </div>

              {/* Auto Arabic Day */}
              <div>
                <label htmlFor="tx-day" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  اليوم (تلقائي)
                </label>
                <input
                  id="tx-day"
                  type="text"
                  readOnly
                  value={computedDayName || '—'}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3.5 py-2.5 text-sm font-semibold text-slate-800 dark:text-slate-200 cursor-not-allowed"
                />
              </div>
            </div>

            {/* Notes */}
            <div>
              <label htmlFor="tx-notes" className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                <MessageSquareText className="h-3.5 w-3.5 text-slate-400" />
                <span>الملاحظات (اختياري)</span>
              </label>
              <textarea
                id="tx-notes"
                rows={4}
                maxLength={1000}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="أضف تفاصيل أو ملاحظات المعاملة إن وجدت..."
                className="enterprise-input w-full bg-[var(--surface-bg)] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white resize-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="btn-accent inline-flex w-full items-center justify-center gap-2 py-3.5 px-5 text-sm font-bold disabled:opacity-50 min-h-[48px] cursor-pointer"
          >
            <FilePlus2 className="h-4 w-4 shrink-0" />
            <span>{submitting ? 'جاري تسجيل المعاملة...' : 'اعتماد وإرسال المعاملة'}</span>
          </button>
          </form>
        );

      case 'quick-daily-stats':
        return (
          <section
            aria-label={el.title}
            className="h-full rounded-2xl bg-gradient-to-br from-emerald-600 via-emerald-700 to-emerald-800 dark:from-emerald-700 dark:via-emerald-800 dark:to-emerald-950 p-6 text-white shadow-sm flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-display text-base sm:text-lg font-bold text-white/95">
                  {el.title}
                </h3>
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white">
                  <TrendingUp className="h-5 w-5" />
                </div>
              </div>

              <div className="mt-5">
                <p className="font-display text-4xl sm:text-5xl font-extrabold tabular-nums tracking-tight text-white">
                  {kpiStats.todayTotal.toLocaleString('ar-EG')}
                </p>
                <p className="mt-2 text-xs sm:text-sm text-emerald-50/90 leading-relaxed">
                  إجمالي المعاملات المسجلة لهذا اليوم ({todayArabicDay || 'اليوم'})
                </p>
              </div>
            </div>

            <div className="mt-6 space-y-4">
              <div className="border-t border-white/20 pt-4 grid grid-cols-2 gap-4">
                <div>
                  <p className="text-xs font-medium text-emerald-100/85">
                    إجمالي كل المعاملات:
                  </p>
                  <p className="mt-1 font-display text-xl sm:text-2xl font-extrabold tabular-nums text-white">
                    {kpiStats.monthTotal.toLocaleString('ar-EG')}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium text-emerald-100/85">
                    إجمالي السجلات:
                  </p>
                  <p className="mt-1 font-display text-xl sm:text-2xl font-extrabold tabular-nums text-white">
                    {kpiStats.monthEntries.toLocaleString('ar-EG')}
                  </p>
                </div>
              </div>

              <div className="border-t border-white/15 pt-4 grid grid-cols-2 gap-4 text-xs">
                <div>
                  <p className="text-emerald-100/80">آخر رقم قيد:</p>
                  <p className="mt-0.5 font-mono-tabular text-sm font-bold text-white">
                    #{counters.lastRegistrationNumber.toLocaleString('en-US')}
                  </p>
                </div>
                <div>
                  <p className="text-emerald-100/80">ترتيبك الحالي:</p>
                  <p className="mt-0.5 font-display text-sm font-bold text-white tabular-nums">
                    {kpiStats.myRank ? `#${kpiStats.myRank.toLocaleString('ar-EG')}` : '—'}
                  </p>
                </div>
              </div>
            </div>
          </section>
        );

      case 'recent-table': {
        const hasActiveFilter = Boolean(searchQuery.trim()) || periodFilter !== 'all';
        const periodButtons: Array<{ value: RecentTxPeriodFilter; label: string }> = [
          { value: 'all', label: 'الكل' },
          { value: 'today', label: 'اليوم' },
          { value: 'last7days', label: 'آخر 7 أيام' },
          { value: 'month', label: 'هذا الشهر' },
        ];

        return (
          <section className="h-full enterprise-card rounded-2xl overflow-hidden flex flex-col">
            {/* Header & Toolbar */}
            <div className="border-b border-[var(--border-subtle)] px-5 sm:px-6 py-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-muted)] text-[var(--accent-text)]">
                    <ClipboardList className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                      {el.title}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {el.subtitle || 'عرض لحظي مع إمكانية البحث والفرز لآخر قيودك المعتمدة'}
                    </p>
                  </div>
                </div>

                <span className="text-xs font-bold tabular-nums text-[var(--accent-text)] whitespace-nowrap">
                  {filteredRecentTransactions.length.toLocaleString('ar-EG')} سجل
                </span>
              </div>

              {/* Search, Period Filter, and Sort Controls */}
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pt-1">
                {/* Search Box */}
                <div className="relative flex-1 min-w-[220px]">
                  <label htmlFor="recent-tx-search" className="sr-only">
                    بحث في المعاملات المسجلة
                  </label>
                  <Search className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <input
                    id="recent-tx-search"
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="بحث برقم القيد، التاريخ، اليوم، أو الملاحظات..."
                    className="enterprise-input h-10 w-full bg-[var(--surface-bg)] pr-9 pl-9 text-xs sm:text-sm text-slate-900 dark:text-white"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="مسح البحث"
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* Period Quick Filters */}
                  <div
                    role="group"
                    aria-label="تصفية حسب الفترة"
                    className="inline-flex items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-1 gap-1"
                  >
                    {periodButtons.map((btn) => {
                      const active = periodFilter === btn.value;
                      return (
                        <button
                          key={btn.value}
                          type="button"
                          onClick={() => setPeriodFilter(btn.value)}
                          className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                            active
                              ? 'bg-[var(--accent-primary)] text-white shadow-xs'
                              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {btn.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* Sort Field + Direction */}
                  <div className="flex items-center gap-1.5">
                    <label htmlFor="recent-tx-sort" className="sr-only">
                      ترتيب المعاملات حسب
                    </label>
                    <div className="relative flex items-center">
                      <ArrowUpDown className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-slate-400" />
                      <select
                        id="recent-tx-sort"
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value as RecentTxSortField)}
                        className="enterprise-input h-10 bg-[var(--surface-bg)] pr-8 pl-3 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
                      >
                        <option value="registrationNumber">رقم القيد (#)</option>
                        <option value="date">التاريخ</option>
                        <option value="count">عدد المعاملات</option>
                      </select>
                    </div>

                    <button
                      type="button"
                      onClick={() => setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
                      aria-label={sortDir === 'desc' ? 'الترتيب تنازلي — اضغط للتبديل إلى تصاعدي' : 'الترتيب تصاعدي — اضغط للتبديل إلى تنازلي'}
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                    >
                      {sortDir === 'desc' ? (
                        <>
                          <ArrowDown className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                          <span>تنازلي</span>
                        </>
                      ) : (
                        <>
                          <ArrowUp className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                          <span>تصاعدي</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {recentMyTransactions.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center p-10 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--surface-muted)] text-slate-400 mb-3">
                  <ClipboardList className="h-7 w-7" />
                </div>
                <p className="font-display text-sm font-bold text-slate-800 dark:text-slate-200">
                  لا توجد معاملات مسجلة حتى الآن
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-xs">
                  املأ نموذج القيد بالأعلى واضغط «اعتماد وإرسال المعاملة» لتظهر معاملاتك هنا فوراً.
                </p>
              </div>
            ) : filteredRecentTransactions.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center p-10 text-center space-y-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--surface-muted)] text-slate-400">
                  <Search className="h-6 w-6" />
                </div>
                <div>
                  <p className="font-display text-sm font-bold text-slate-800 dark:text-slate-200">
                    لا توجد نتائج مطابقة لخيارات البحث أو التصفية
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    جرّب تغيير كلمة البحث أو اختيار «الكل» لعرض جميع القيود.
                  </p>
                </div>
                {hasActiveFilter && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setPeriodFilter('all');
                    }}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] px-4 py-2 text-xs font-bold text-[var(--accent-text)] hover:bg-[var(--surface-hover)] cursor-pointer"
                  >
                    إعادة ضبط البحث
                  </button>
                )}
              </div>
            ) : (
              <div className="flex-1 flex flex-col justify-between">
                {/* Desktop / Tablet Full-Width Table */}
                <div className="hidden sm:block overflow-x-auto">
                  <table className="w-full text-right text-sm">
                    <thead className="border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] text-xs font-bold text-slate-600 dark:text-slate-300">
                      <tr>
                        <th className="px-5 py-3.5">رقم القيد</th>
                        <th className="px-5 py-3.5">اليوم والتاريخ</th>
                        <th className="px-5 py-3.5">عدد المعاملات</th>
                        <th className="px-5 py-3.5">الملاحظات</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {visibleRecentRows.map((tx) => (
                        <tr
                          key={tx.id}
                          className="hover:bg-[var(--surface-hover)] transition-colors"
                        >
                          <td className="px-5 py-3.5 font-mono-tabular font-bold text-slate-900 dark:text-white whitespace-nowrap">
                            #{tx.registrationNumber}
                          </td>
                          <td className="px-5 py-3.5 whitespace-nowrap">
                            <span className="font-medium text-slate-800 dark:text-slate-200">
                              {tx.dayName}
                            </span>
                            <span className="mx-1.5 text-slate-300 dark:text-slate-600">·</span>
                            <span className="font-mono-tabular text-xs text-slate-500 dark:text-slate-400">
                              {tx.date}
                            </span>
                          </td>
                          <td className="px-5 py-3.5 tabular-nums font-extrabold text-[var(--accent-text)] whitespace-nowrap">
                            {tx.count.toLocaleString('ar-EG')} معاملة
                          </td>
                          <td className="px-5 py-3.5 text-xs text-slate-600 dark:text-slate-300 max-w-md truncate">
                            {tx.notes || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Compact Cards */}
                <div className="sm:hidden divide-y divide-[var(--border-subtle)]">
                  {visibleRecentRows.map((tx) => (
                    <div key={tx.id} className="p-4 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-mono-tabular text-sm font-bold text-slate-900 dark:text-white">
                          قيد #{tx.registrationNumber}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {tx.dayName} · <span className="font-mono-tabular">{tx.date}</span>
                        </p>
                        {tx.notes && (
                          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 truncate">
                            {tx.notes}
                          </p>
                        )}
                      </div>
                      <span className="tabular-nums text-sm font-extrabold text-[var(--accent-text)] shrink-0">
                        {tx.count.toLocaleString('ar-EG')} معاملة
                      </span>
                    </div>
                  ))}
                </div>

                {/* Show All / Collapse Footer when unfiltered rows exceed 12 */}
                {!hasActiveFilter && filteredRecentTransactions.length > 12 && (
                  <div className="border-t border-[var(--border-subtle)] bg-[var(--surface-muted)]/35 px-5 py-3 flex items-center justify-between text-xs">
                    <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                      يُعرض {visibleRecentRows.length.toLocaleString('ar-EG')} من أصل {filteredRecentTransactions.length.toLocaleString('ar-EG')} سجل
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowAllRows((prev) => !prev)}
                      className="font-bold text-[var(--accent-text)] hover:underline cursor-pointer"
                    >
                      {showAllRows ? 'عرض أحدث 12 سجلاً فقط' : 'عرض جميع السجلات'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>
        );
      }

      default:
        return null;
    }
  };

  return (
    <ConfigurablePageGrid
      layout={activeLayout}
      renderBuiltin={renderBuiltin}
      transactions={allVisibleTransactions}
      counters={counters}
      user={user}
    />
  );
};
