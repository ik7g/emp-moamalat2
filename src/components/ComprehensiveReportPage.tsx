import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  Edit3,
  FileSpreadsheet,
  LayoutGrid,
  Plus,
  Printer,
  Search,
  Settings2,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  deleteTransactionAsAdmin,
  fetchArchivedTransactions,
  saveIdentitySettings,
  updateTransactionAsAdmin,
} from '../services/dataStore.ts';
import type {
  AppUser,
  IdentitySettings,
  LeadershipOfficial,
  PageElementConfig,
  PageLayoutConfig,
  RolePermissionsConfig,
  SystemCountersState,
  TransactionRecord,
} from '../types/models.ts';
import { getEffectivePageLayout } from '../utils/pageLayout.ts';
import {
  buildSafeCsvContent,
  formatArabicMonthLabel,
  getCurrentMonthKey,
} from '../utils/security.ts';
import { ConfigurablePageGrid } from './PageLayoutRenderer.tsx';

interface ComprehensiveReportPageProps {
  user: AppUser;
  identity: IdentitySettings;
  permissions: RolePermissionsConfig;
  currentMonthTransactions: TransactionRecord[];
  counters?: SystemCountersState;
  layout?: PageLayoutConfig;
  onOpenPageBuilder?: () => void;
  onIdentityUpdated: (identity: IdentitySettings) => void;
}

export const ComprehensiveReportPage: React.FC<ComprehensiveReportPageProps> = ({
  user,
  identity,
  permissions,
  currentMonthTransactions,
  counters,
  layout,
  onOpenPageBuilder,
  onIdentityUpdated,
}) => {
  const currentMonthKey = getCurrentMonthKey();
  const [selectedMonth, setSelectedMonth] = useState(currentMonthKey);
  const [archivedRows, setArchivedRows] = useState<TransactionRecord[] | null>(null);
  const [loadingMonth, setLoadingMonth] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  // Template & Signatories customization modal
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [tplTitle, setTplTitle] = useState(identity.reportTemplate.comprehensiveTitle);
  const [tplSubtitle, setTplSubtitle] = useState(identity.reportTemplate.comprehensiveSubtitle);
  const [tplFooter, setTplFooter] = useState(identity.reportTemplate.footerNote);
  const [tplShowNotes, setTplShowNotes] = useState(identity.reportTemplate.showNotesInComprehensive);
  const [tplShowSignatures, setTplShowSignatures] = useState(identity.reportTemplate.showSignatureBlock);
  const [tplDesignerName, setTplDesignerName] = useState(identity.designerOrSupervisorName);
  const [tplOfficials, setTplOfficials] = useState<LeadershipOfficial[]>(identity.officials);
  const [savingTpl, setSavingTpl] = useState(false);

  // Admin Edit/Delete Transaction modal
  const [editingTx, setEditingTx] = useState<TransactionRecord | null>(null);
  const [editCount, setEditCount] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [deletingTx, setDeletingTx] = useState<TransactionRecord | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const isAdmin = user.role === 'admin';

  useEffect(() => {
    if (!showTemplateModal) return;
    setTplTitle(identity.reportTemplate.comprehensiveTitle);
    setTplSubtitle(identity.reportTemplate.comprehensiveSubtitle);
    setTplFooter(identity.reportTemplate.footerNote);
    setTplShowNotes(identity.reportTemplate.showNotesInComprehensive);
    setTplShowSignatures(identity.reportTemplate.showSignatureBlock);
    setTplDesignerName(identity.designerOrSupervisorName);
    setTplOfficials(identity.officials.map((o) => ({ ...o })));
  }, [showTemplateModal, identity]);

  const handleMonthChange = async (month: string) => {
    setSelectedMonth(month);
    if (month === currentMonthKey) {
      setArchivedRows(null);
      return;
    }
    setLoadingMonth(true);
    try {
      const res = await fetchArchivedTransactions({ user, permissions, monthKey: month });
      setArchivedRows(res.transactions);
    } finally {
      setLoadingMonth(false);
    }
  };

  const activeRows = selectedMonth === currentMonthKey ? currentMonthTransactions : (archivedRows ?? []);
  const filteredRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return activeRows;
    return activeRows.filter(
      (r) =>
        r.employeeName.toLowerCase().includes(q) ||
        String(r.registrationNumber).includes(q) ||
        r.dayName.includes(q) ||
        r.date.includes(q) ||
        r.notes.toLowerCase().includes(q)
    );
  }, [activeRows, searchTerm]);

  const totalCount = useMemo(
    () => filteredRows.reduce((sum, r) => sum + r.count, 0),
    [filteredRows]
  );

  const handleExportExcel = () => {
    const headers = ['رقم القيد', 'اسم الموظف', 'عدد المعاملات', 'اليوم', 'التاريخ'];
    if (identity.reportTemplate.showNotesInComprehensive) headers.push('الملاحظات');

    const rows = filteredRows.map((r) => {
      const base: (string | number)[] = [
        r.registrationNumber,
        r.employeeName,
        r.count,
        r.dayName,
        r.date,
      ];
      if (identity.reportTemplate.showNotesInComprehensive) base.push(r.notes || '');
      return base;
    });

    const csv = buildSafeCsvContent(headers, rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `التقرير-الشامل-${selectedMonth}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanOfficials = tplOfficials.filter((o) => o.name.trim() || o.title.trim());
    const updated: IdentitySettings = {
      ...identity,
      designerOrSupervisorName: isAdmin ? tplDesignerName : identity.designerOrSupervisorName,
      officials: isAdmin ? cleanOfficials : identity.officials,
      reportTemplate: {
        ...identity.reportTemplate,
        comprehensiveTitle: tplTitle,
        comprehensiveSubtitle: tplSubtitle,
        footerNote: tplFooter,
        showNotesInComprehensive: tplShowNotes,
        showSignatureBlock: tplShowSignatures,
      },
    };
    if (!isAdmin) {
      onIdentityUpdated(updated);
      setShowTemplateModal(false);
      return;
    }
    setSavingTpl(true);
    try {
      const saved = await saveIdentitySettings(user, updated);
      onIdentityUpdated(saved);
      setShowTemplateModal(false);
      setActionMsg('تم حفظ قالب التقرير والأسماء بنجاح.');
    } finally {
      setSavingTpl(false);
    }
  };

  const handleQuickDeleteOfficial = async (id: string) => {
    if (!isAdmin) return;
    const saved = await saveIdentitySettings(user, {
      ...identity,
      officials: identity.officials.filter((o) => o.id !== id),
    });
    onIdentityUpdated(saved);
    setActionMsg('تم حذف الاسم من التقرير.');
  };

  const handleQuickDeleteSupervisor = async () => {
    if (!isAdmin) return;
    const saved = await saveIdentitySettings(user, {
      ...identity,
      designerOrSupervisorName: '',
    });
    onIdentityUpdated(saved);
    setActionMsg('تم حذف اسم مشرف النظام من التقرير.');
  };

  const handleConfirmEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTx || !isAdmin) return;
    await updateTransactionAsAdmin(user, editingTx, {
      count: Number(editCount),
      date: editDate,
      notes: editNotes,
    });
    if (archivedRows) {
      setArchivedRows((prev) =>
        prev
          ? prev.map((r) =>
              r.id === editingTx.id
                ? { ...r, count: Number(editCount), date: editDate, notes: editNotes }
                : r
            )
          : null
      );
    }
    setEditingTx(null);
    setActionMsg(`تم تحديث المعاملة رقم قيد #${editingTx.registrationNumber}.`);
  };

  const handleConfirmDelete = async () => {
    if (!deletingTx || !isAdmin) return;
    await deleteTransactionAsAdmin(user, deletingTx);
    if (archivedRows) {
      setArchivedRows((prev) => (prev ? prev.filter((r) => r.id !== deletingTx.id) : null));
    }
    setActionMsg(`تم حذف المعاملة رقم قيد #${deletingTx.registrationNumber}.`);
    setDeletingTx(null);
  };

  return (
    <div className="space-y-6 print-container">
      {/* Print-Only Official Letterhead */}
      <div className="hidden print-only border-b-2 border-slate-800 pb-4 mb-6">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {identity.logoDataUrl && (
              <img src={identity.logoDataUrl} alt="الشعار" className="h-14 w-14 object-contain" />
            )}
            <div>
              <p className="text-sm font-bold text-slate-800">{identity.entityName}</p>
              <h1 className="text-xl font-extrabold text-slate-950">
                {identity.reportTemplate.comprehensiveTitle}
              </h1>
              <p className="text-xs text-slate-600">{identity.reportTemplate.comprehensiveSubtitle}</p>
            </div>
          </div>
          <div className="text-left text-xs text-slate-600">
            <p>الفترة: {formatArabicMonthLabel(selectedMonth)}</p>
            <p className="tabular-nums">إجمالي المعاملات: {totalCount.toLocaleString('ar-EG')}</p>
            <p className="tabular-nums">عدد مرات التسجيل: {filteredRows.length.toLocaleString('ar-EG')}</p>
          </div>
        </div>
      </div>

      {actionMsg && (
        <div className="no-print rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-200">
          {actionMsg}
        </div>
      )}

      {/* Screen Header & Toolbar + Dynamic Layout */}
      <ConfigurablePageGrid
        layout={layout ?? getEffectivePageLayout('all-report')}
        transactions={currentMonthTransactions}
        counters={counters}
        user={user}
        renderBuiltin={(el: PageElementConfig): React.ReactNode => {
          switch (el.builtinKey) {
            case 'header':
              return (
                <div className="no-print flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                  <div>
                    <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
                      {identity.reportTemplate.comprehensiveTitle || el.title}
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                      {identity.reportTemplate.comprehensiveSubtitle} · {formatArabicMonthLabel(selectedMonth)}
                    </p>
                  </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <CalendarDays className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="month"
              aria-label="تصفية الشهر"
              value={selectedMonth}
              onChange={(e) => void handleMonthChange(e.target.value || currentMonthKey)}
              className="enterprise-input h-10 bg-[var(--surface-bg)] pr-9 pl-3 text-xs font-mono-tabular text-slate-800 dark:text-slate-200"
            />
          </div>

          <div className="relative w-full sm:w-52">
            <Search className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="بحث بالموظف أو القيد..."
              className="enterprise-input h-10 w-full bg-[var(--surface-bg)] pr-9 pl-3 text-xs text-slate-900 dark:text-white"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowTemplateModal(true)}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] px-3.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-[var(--surface-hover)] transition-all cursor-pointer"
          >
            <Settings2 className="h-4 w-4" />
            <span>{isAdmin ? 'تعديل القالب والأسماء' : 'تعديل القالب'}</span>
          </button>

          {isAdmin && onOpenPageBuilder && (
            <button
              type="button"
              onClick={onOpenPageBuilder}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] px-3.5 text-xs font-bold text-[var(--accent-text)] hover:bg-[var(--accent-soft)] transition-all cursor-pointer"
            >
              <LayoutGrid className="h-4 w-4" />
              <span>إدارة عناصر التقرير</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-3.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-all cursor-pointer"
          >
            <FileSpreadsheet className="h-4 w-4" />
            <span>تصدير Excel</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="btn-accent inline-flex h-10 items-center gap-1.5 px-4 text-xs font-semibold cursor-pointer"
          >
            <Printer className="h-4 w-4" />
            <span>طباعة / PDF</span>
          </button>
                  </div>
                </div>
              );

            case 'kpi-total':
              return (
                <div className="no-print enterprise-card rounded-2xl p-5 h-full">
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{el.title}</p>
                  <p className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold tabular-nums text-[var(--accent-text)]">
                    {totalCount.toLocaleString('ar-EG')}
                  </p>
                </div>
              );

            case 'kpi-entries':
              return (
                <div className="no-print enterprise-card rounded-2xl p-5 h-full">
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{el.title}</p>
                  <p className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold tabular-nums text-slate-900 dark:text-white">
                    {filteredRows.length.toLocaleString('ar-EG')}
                  </p>
                </div>
              );

            case 'kpi-period':
              return (
                <div className="no-print enterprise-card rounded-2xl p-5 h-full">
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{el.title}</p>
                  <p className="mt-2 font-display text-base font-extrabold text-slate-900 dark:text-white">
                    {formatArabicMonthLabel(selectedMonth)}
                  </p>
                </div>
              );

            case 'kpi-strip':
              return (
                <div className="no-print grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="enterprise-card rounded-2xl p-5">
                      <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">إجمالي عدد المعاملات</p>
                      <p className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold tabular-nums text-[var(--accent-text)]">
                        {totalCount.toLocaleString('ar-EG')}
                      </p>
                    </div>
                    <div className="enterprise-card rounded-2xl p-5">
                      <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">عدد مرات تسجيل المعاملات</p>
                      <p className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold tabular-nums text-slate-900 dark:text-white">
                        {filteredRows.length.toLocaleString('ar-EG')}
                      </p>
                    </div>
                    <div className="enterprise-card rounded-2xl p-5">
                      <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">الفترة المعروضة</p>
                      <p className="mt-2 font-display text-base font-extrabold text-slate-900 dark:text-white">
                        {formatArabicMonthLabel(selectedMonth)}
                      </p>
                    </div>
                  </div>
              );

            case 'records-table':
              return loadingMonth ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-[var(--surface-bg)] p-8 text-center text-sm text-slate-500">
          جاري جلب السجلات...
        </div>
      ) : filteredRows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-[var(--surface-bg)] p-10 text-center text-sm text-slate-500">
          لا توجد سجلات مطابقة في هذا الشهر.
        </div>
      ) : (
        <>
          {/* Desktop + Print Table */}
          <div className="hidden md:block print:block overflow-hidden enterprise-card rounded-2xl">
            <div className="overflow-x-auto">
              <table className="w-full text-right text-sm">
                <thead className="border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] text-xs font-bold text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="px-5 py-3.5">رقم القيد</th>
                    <th className="px-5 py-3.5">اسم الموظف</th>
                    <th className="px-5 py-3.5">عدد المعاملات</th>
                    <th className="px-5 py-3.5">اليوم</th>
                    <th className="px-5 py-3.5">التاريخ</th>
                    {identity.reportTemplate.showNotesInComprehensive && (
                      <th className="px-5 py-3.5">الملاحظات</th>
                    )}
                    {isAdmin && <th className="no-print px-5 py-3.5 text-center">إدارة</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {filteredRows.map((row) => (
                    <tr key={row.id} className="hover:bg-[var(--surface-hover)] transition-colors">
                      <td className="px-5 py-3.5 font-mono-tabular font-bold text-slate-900 dark:text-white">
                        #{row.registrationNumber}
                      </td>
                      <td className="px-5 py-3.5 font-semibold text-slate-900 dark:text-white">
                        {row.employeeName}
                      </td>
                      <td className="px-5 py-3.5 tabular-nums font-extrabold text-[var(--accent-text)]">
                        {row.count.toLocaleString('ar-EG')}
                      </td>
                      <td className="px-5 py-3.5 text-slate-700 dark:text-slate-300">{row.dayName}</td>
                      <td className="px-5 py-3.5 font-mono-tabular text-slate-600 dark:text-slate-400">
                        {row.date}
                      </td>
                      {identity.reportTemplate.showNotesInComprehensive && (
                        <td className="px-5 py-3.5 text-slate-600 dark:text-slate-300 max-w-xs">
                          {row.notes || '—'}
                        </td>
                      )}
                      {isAdmin && (
                        <td className="no-print px-5 py-3.5">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTx(row);
                                setEditCount(String(row.count));
                                setEditDate(row.date);
                                setEditNotes(row.notes);
                              }}
                              aria-label={`تعديل معاملة ${row.registrationNumber}`}
                              className="rounded-xl p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 transition-colors"
                            >
                              <Edit3 className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingTx(row)}
                              aria-label={`حذف معاملة ${row.registrationNumber}`}
                              className="rounded-xl p-2 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40 transition-colors"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Responsive Cards */}
          <div className="md:hidden print:hidden space-y-3">
            {filteredRows.map((row) => (
              <article
                key={row.id}
                className="enterprise-card rounded-2xl p-4 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-tabular text-xs font-bold text-slate-500 dark:text-slate-400">
                    قيد #{row.registrationNumber}
                  </span>
                  <span className="tabular-nums text-sm font-extrabold text-[var(--accent-text)]">
                    {row.count.toLocaleString('ar-EG')} معاملة
                  </span>
                </div>
                <p className="text-sm font-bold text-slate-900 dark:text-white">{row.employeeName}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {row.dayName} · <span className="font-mono-tabular">{row.date}</span>
                </p>
                {identity.reportTemplate.showNotesInComprehensive && row.notes && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 border-t border-slate-100 dark:border-slate-800 pt-2">
                    {row.notes}
                  </p>
                )}
                {isAdmin && (
                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingTx(row);
                        setEditCount(String(row.count));
                        setEditDate(row.date);
                        setEditNotes(row.notes);
                      }}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
                    >
                      تعديل
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingTx(row)}
                      className="rounded-lg border border-red-200 dark:border-red-900 px-3 py-1.5 text-xs font-medium text-red-700 dark:text-red-300"
                    >
                      حذف
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>
        </>
      );

            case 'signatures': {
              const hasAnyName =
                identity.officials.length > 0 || Boolean(identity.designerOrSupervisorName);
              if (!identity.reportTemplate.showSignatureBlock && !isAdmin) return null;
              if (!hasAnyName && !isAdmin) return null;

              return (
                <section
                  className={`enterprise-card rounded-2xl p-6 print-container print:border-t print:border-slate-300 print:pt-6 ${
                    !identity.reportTemplate.showSignatureBlock ? 'no-print opacity-75 border-dashed' : ''
                  }`}
                >
                  {isAdmin && (
                    <div className="no-print flex flex-wrap items-center justify-between gap-2 pb-4 mb-5 border-b border-[var(--border-subtle)]">
                      <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                        {el.title}
                        {!identity.reportTemplate.showSignatureBlock && ' (مخفي عند الطباعة)'}
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setShowTemplateModal(true)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] px-3 py-1.5 text-xs font-bold text-[var(--accent-text)] hover:bg-[var(--accent-soft)] cursor-pointer"
                        >
                          <UserPlus className="h-3.5 w-3.5" />
                          <span>إضافة / تعديل الأسماء</span>
                        </button>
                        {onOpenPageBuilder && (
                          <button
                            type="button"
                            onClick={onOpenPageBuilder}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-[var(--surface-hover)] cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            <span>إضافة عنصر للتقرير</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {hasAnyName ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 text-center">
                      {identity.officials.map((off) => (
                        <div key={off.id} className="relative group space-y-3 rounded-xl p-2">
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => void handleQuickDeleteOfficial(off.id)}
                              aria-label={`حذف ${off.name || off.title} من التقرير`}
                              title="حذف هذا الاسم من التقرير"
                              className="no-print absolute top-1 left-1 rounded-lg p-1.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <p className="text-xs font-bold text-slate-600 dark:text-slate-300 print:text-slate-800">
                            {off.title}
                          </p>
                          <p className="font-display text-sm font-bold text-slate-900 dark:text-white print:text-slate-950">
                            {off.name}
                          </p>
                          <div className="mx-auto w-36 border-b border-dashed border-slate-300 dark:border-slate-700 print:border-slate-400 pt-4" />
                        </div>
                      ))}
                      {identity.designerOrSupervisorName && (
                        <div className="relative group space-y-3 rounded-xl p-2">
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => void handleQuickDeleteSupervisor()}
                              aria-label="حذف اسم مشرف النظام من التقرير"
                              title="حذف اسم مشرف النظام من التقرير"
                              className="no-print absolute top-1 left-1 rounded-lg p-1.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <p className="text-xs font-bold text-slate-600 dark:text-slate-300 print:text-slate-800">
                            مشرف النظام
                          </p>
                          <p className="font-display text-sm font-bold text-slate-900 dark:text-white print:text-slate-950">
                            {identity.designerOrSupervisorName}
                          </p>
                          <div className="mx-auto w-36 border-b border-dashed border-slate-300 dark:border-slate-700 print:border-slate-400 pt-4" />
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="no-print text-center text-xs text-slate-500 dark:text-slate-400 py-3">
                      لا توجد أسماء مضافة في خانات التوقيع حالياً — اضغط «إضافة / تعديل الأسماء» لإضافة اسم جديد.
                    </p>
                  )}

                  {identity.reportTemplate.footerNote && (
                    <p className="mt-6 text-center text-[11px] text-slate-500 dark:text-slate-400 print:text-slate-500">
                      {identity.reportTemplate.footerNote}
                    </p>
                  )}
                </section>
              );
            }

            default:
              return null;
          }
        }}
      />

      {/* Template & Signatories Editor Modal */}
      {showTemplateModal && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSaveTemplate}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                {isAdmin ? 'تعديل قالب التقرير الشامل والأسماء' : 'تعديل قالب التقرير الشامل'}
              </h3>
              <button
                type="button"
                onClick={() => setShowTemplateModal(false)}
                aria-label="إغلاق النافذة"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                عنوان التقرير
              </label>
              <input
                type="text"
                required
                value={tplTitle}
                onChange={(e) => setTplTitle(e.target.value)}
                className="enterprise-input w-full bg-[var(--surface-bg)] px-3 py-2 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                العنوان الفرعي
              </label>
              <input
                type="text"
                value={tplSubtitle}
                onChange={(e) => setTplSubtitle(e.target.value)}
                className="enterprise-input w-full bg-[var(--surface-bg)] px-3 py-2 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                ملاحظة تذييل الطباعة
              </label>
              <input
                type="text"
                value={tplFooter}
                onChange={(e) => setTplFooter(e.target.value)}
                className="enterprise-input w-full bg-[var(--surface-bg)] px-3 py-2 text-sm text-slate-900 dark:text-white"
              />
            </div>

            {isAdmin && (
              <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                      الأسماء وخانات الاعتماد والتوقيع في التقارير
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      أضف أي اسم جديد أو عدّل أو احذف أي اسم ليظهر فوراً في التقرير والطباعة
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setTplOfficials((prev) => [
                        ...prev,
                        { id: `off-${Date.now()}`, name: '', title: '' },
                      ])
                    }
                    className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3 py-1.5 text-xs font-bold text-[var(--accent-text)] hover:bg-[var(--accent-soft)] cursor-pointer shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>إضافة اسم</span>
                  </button>
                </div>

                {/* System Supervisor Name */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                  <div className="sm:col-span-5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    مشرف / مصمم النظام
                  </div>
                  <input
                    type="text"
                    value={tplDesignerName}
                    onChange={(e) => setTplDesignerName(e.target.value)}
                    placeholder="اتركه فارغاً لحذفه من التقارير"
                    className="enterprise-input sm:col-span-6 bg-[var(--surface-muted)] px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={() => setTplDesignerName('')}
                    aria-label="حذف اسم مشرف النظام"
                    title="حذف الاسم"
                    className="sm:col-span-1 flex h-9 items-center justify-center rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/60 dark:bg-red-950/30 text-red-600 dark:text-red-400 hover:bg-red-100 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Officials List */}
                <div className="space-y-2">
                  {tplOfficials.map((off) => (
                    <div key={off.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                      <input
                        type="text"
                        value={off.name}
                        onChange={(e) =>
                          setTplOfficials((prev) =>
                            prev.map((item) =>
                              item.id === off.id ? { ...item, name: e.target.value } : item
                            )
                          )
                        }
                        placeholder="الاسم الكامل"
                        className="enterprise-input sm:col-span-6 bg-[var(--surface-muted)] px-3 py-2 text-xs text-slate-900 dark:text-white"
                      />
                      <input
                        type="text"
                        value={off.title}
                        onChange={(e) =>
                          setTplOfficials((prev) =>
                            prev.map((item) =>
                              item.id === off.id ? { ...item, title: e.target.value } : item
                            )
                          )
                        }
                        placeholder="المنصب / الصفة"
                        className="enterprise-input sm:col-span-5 bg-[var(--surface-muted)] px-3 py-2 text-xs text-slate-900 dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setTplOfficials((prev) => prev.filter((item) => item.id !== off.id))
                        }
                        aria-label={`حذف ${off.name || 'الاسم'}`}
                        title="حذف الاسم"
                        className="sm:col-span-1 flex h-9 items-center justify-center rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/60 dark:bg-red-950/30 text-red-600 dark:text-red-400 hover:bg-red-100 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-2 pt-1">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={tplShowNotes}
                  onChange={(e) => setTplShowNotes(e.target.checked)}
                />
                <span>إظهار عمود الملاحظات في التقرير والتصدير</span>
              </label>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={tplShowSignatures}
                  onChange={(e) => setTplShowSignatures(e.target.checked)}
                />
                <span>إظهار خانات التوقيع الرسمي عند الطباعة</span>
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowTemplateModal(false)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={savingTpl}
                className="btn-accent px-5 py-2 text-xs font-bold cursor-pointer"
              >
                {savingTpl ? 'جاري الحفظ...' : 'حفظ القالب والأسماء'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Admin Edit Transaction Modal */}
      {editingTx && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleConfirmEdit}
            className="enterprise-card w-full max-w-md rounded-2xl p-6 shadow-2xl space-y-4"
          >
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              تعديل المعاملة رقم #{editingTx.registrationNumber}
            </h3>
            <p className="text-xs text-slate-500">الموظف: {editingTx.employeeName}</p>
            <div>
              <label className="block text-xs font-semibold mb-1">عدد المعاملات</label>
              <input
                type="number"
                min={1}
                required
                value={editCount}
                onChange={(e) => setEditCount(e.target.value)}
                className="enterprise-input w-full bg-[var(--surface-bg)] px-3 py-2 text-sm font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">التاريخ</label>
              <input
                type="date"
                required
                value={editDate}
                onChange={(e) => setEditDate(e.target.value)}
                className="enterprise-input w-full bg-[var(--surface-bg)] px-3 py-2 text-sm font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">الملاحظات</label>
              <textarea
                rows={3}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                className="enterprise-input w-full bg-[var(--surface-bg)] px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingTx(null)}
                className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-semibold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="btn-accent px-5 py-2 text-xs font-bold cursor-pointer"
              >
                حفظ التعديل
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Admin Delete Confirmation Modal */}
      {deletingTx && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-4">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              تأكيد حذف المعاملة
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              هل أنت متأكد من حذف المعاملة رقم قيد <strong>#{deletingTx.registrationNumber}</strong> للموظف{' '}
              <strong>{deletingTx.employeeName}</strong>؟ لا يمكن التراجع عن هذا الإجراء.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingTx(null)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                className="rounded-xl bg-red-600 px-5 py-2 text-xs font-bold text-white hover:bg-red-700"
              >
                تأكيد الحذف
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
