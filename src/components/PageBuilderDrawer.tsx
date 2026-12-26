import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  LayoutGrid,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { saveIdentitySettings } from '../services/dataStore.ts';
import type {
  AppUser,
  DynamicMetricKey,
  IdentitySettings,
  PageElementColSpan,
  PageElementConfig,
  PageElementKind,
  PageElementTone,
  PageId,
  PageLayoutConfig,
} from '../types/models.ts';
import {
  ALL_PAGE_IDS,
  DYNAMIC_METRIC_LABELS,
  PAGE_LABELS,
  addPageElement,
  deletePageElement,
  getEffectivePageLayout,
  getMissingBuiltinElements,
  isSafeExternalUrl,
  movePageElement,
  resetPageLayout,
  updatePageElement,
} from '../utils/pageLayout.ts';

interface PageBuilderDrawerProps {
  open: boolean;
  user: AppUser;
  activePage: PageId;
  identity: IdentitySettings;
  onClose: () => void;
  onIdentityUpdated: (identity: IdentitySettings) => void;
}

const KIND_LABELS: Record<PageElementKind, string> = {
  builtin: 'مكوّن أساسي',
  kpi: 'مؤشر إحصائي حي',
  signature: 'بطاقة اسم وتوقيع',
  notice: 'تنبيه / تعميم',
  text: 'بطاقة نصية',
  checklist: 'قائمة خطوات',
  link: 'رابط سريع',
};

const COLSPAN_LABELS: Record<PageElementColSpan, string> = {
  full: 'عرض كامل',
  half: 'نصف عرض',
  third: 'ثلث عرض',
  quarter: 'ربع عرض',
};

const TONE_OPTIONS: Array<{ value: PageElementTone; label: string }> = [
  { value: 'emerald', label: 'زمردي (أساسي)' },
  { value: 'indigo', label: 'نيلي' },
  { value: 'amber', label: 'ذهبي / تنبيه' },
  { value: 'cyan', label: 'تركوازي' },
  { value: 'red', label: 'أحمر / عاجل' },
  { value: 'slate', label: 'محايد' },
];

export const PageBuilderDrawer: React.FC<PageBuilderDrawerProps> = ({
  open,
  user,
  activePage,
  identity,
  onClose,
  onIdentityUpdated,
}) => {
  // Hard guard: exclusively available to Admin
  if (!open || user.role !== 'admin') {
    return null;
  }

  return (
    <PageBuilderDrawerInner
      user={user}
      initialPage={activePage}
      identity={identity}
      onClose={onClose}
      onIdentityUpdated={onIdentityUpdated}
    />
  );
};

interface InnerProps {
  user: AppUser;
  initialPage: PageId;
  identity: IdentitySettings;
  onClose: () => void;
  onIdentityUpdated: (identity: IdentitySettings) => void;
}

const PageBuilderDrawerInner: React.FC<InnerProps> = ({
  user,
  initialPage,
  identity,
  onClose,
  onIdentityUpdated,
}) => {
  const [selectedPage, setSelectedPage] = useState<PageId>(initialPage);
  const [draftLayouts, setDraftLayouts] = useState<Partial<Record<PageId, PageLayoutConfig>>>(
    () => identity.pageLayouts ?? {}
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);

  // New element form state
  const [newKind, setNewKind] = useState<Exclude<PageElementKind, 'builtin'>>('notice');
  const [newTitle, setNewTitle] = useState('');
  const [newSubtitle, setNewSubtitle] = useState('');
  const [newContent, setNewContent] = useState('');
  const [newColSpan, setNewColSpan] = useState<PageElementColSpan>('full');
  const [newTone, setNewTone] = useState<PageElementTone>('emerald');
  const [newMetricKey, setNewMetricKey] = useState<DynamicMetricKey>('month-total-count');
  const [newUrl, setNewUrl] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  useEffect(() => {
    setSelectedPage(initialPage);
  }, [initialPage]);

  const currentLayout = useMemo(
    () => getEffectivePageLayout(selectedPage, draftLayouts),
    [selectedPage, draftLayouts]
  );

  const missingBuiltins = useMemo(
    () => getMissingBuiltinElements(selectedPage, currentLayout.elements),
    [selectedPage, currentLayout.elements]
  );

  const setCurrentLayout = (next: PageLayoutConfig) => {
    setDraftLayouts((prev) => ({
      ...prev,
      [selectedPage]: next,
    }));
    setNoticeMsg(null);
  };

  const handleAddCustomElement = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!newTitle.trim()) {
      setError('يرجى إدخال عنوان للعنصر الجديد.');
      return;
    }
    if (newKind === 'link' && !isSafeExternalUrl(newUrl)) {
      setError('يرجى إدخال رابط صحيح يبدأ بـ https:// أو http://');
      return;
    }

    const updated = addPageElement(currentLayout, {
      kind: newKind,
      title: newTitle.trim(),
      subtitle: newSubtitle.trim() || undefined,
      content: newContent.trim() || undefined,
      visible: true,
      colSpan: newColSpan,
      tone: newTone,
      metricKey: newKind === 'kpi' ? newMetricKey : undefined,
      url: newKind === 'link' ? newUrl.trim() : undefined,
    });

    setCurrentLayout(updated);
    setNewTitle('');
    setNewSubtitle('');
    setNewContent('');
    setNewUrl('');
    setShowAddForm(false);
  };

  const handleRestoreBuiltin = (builtinEl: PageElementConfig) => {
    const updated = addPageElement(currentLayout, {
      ...builtinEl,
      id: builtinEl.id,
      visible: true,
    });
    setCurrentLayout(updated);
  };

  const handleResetPage = () => {
    setEditingId(null);
    setError(null);
    setCurrentLayout(resetPageLayout(selectedPage));
  };

  const handleSaveAll = async () => {
    setError(null);
    setNoticeMsg(null);
    setSaving(true);
    try {
      const saved = await saveIdentitySettings(user, {
        ...identity,
        pageLayouts: draftLayouts,
      });
      onIdentityUpdated(saved);
      setNoticeMsg('تم حفظ وتعميم هيكل الصفحات بنجاح لجميع المستخدمين.');
    } catch (err) {
      setError((err as Error).message || 'تعذر حفظ هيكل الصفحات.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex justify-end bg-slate-950/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="محرر هيكل الصفحات"
    >
      <div className="fixed inset-0" onClick={onClose} />

      <div className="relative z-10 flex h-full w-full max-w-2xl flex-col bg-[var(--surface-bg)] border-r border-[var(--border-subtle)] shadow-2xl">
        {/* Drawer Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)]">
              <LayoutGrid className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-extrabold text-slate-900 dark:text-white truncate">
                التحكم في عناصر الصفحات (للمدير فقط)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                اختر أي صفحة بشكل منفصل وتحكم في إضافة وتعديل وترتيب وحذف كل عنصر فيها بحرية تامة
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق التحكم بالعناصر"
            className="rounded-xl p-2 text-slate-500 hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Visual Per-Page Picker + Action Toolbar */}
        <div className="border-b border-[var(--border-subtle)] bg-[var(--surface-muted)]/60 px-5 py-3.5 space-y-3">
          <div>
            <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-2">
              اختر الصفحة المطلوب التحكم في عناصرها:
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5" role="tablist" aria-label="صفحات النظام">
              {ALL_PAGE_IDS.map((pid) => {
                const isSelected = selectedPage === pid;
                const count = getEffectivePageLayout(pid, draftLayouts).elements.length;
                return (
                  <button
                    key={pid}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => {
                      setSelectedPage(pid);
                      setEditingId(null);
                      setShowAddForm(false);
                      setError(null);
                    }}
                    className={`flex items-center justify-between gap-1.5 rounded-xl px-2.5 py-2 text-[11px] font-bold transition-all cursor-pointer text-right border ${
                      isSelected
                        ? 'bg-[var(--accent-primary)] text-white border-[var(--accent-primary)] shadow-xs'
                        : 'bg-[var(--surface-bg)] text-slate-700 dark:text-slate-200 border-[var(--border-subtle)] hover:bg-[var(--surface-hover)]'
                    }`}
                  >
                    <span className="truncate">{PAGE_LABELS[pid]}</span>
                    <span
                      className={`shrink-0 rounded-lg px-1.5 py-0.5 text-[10px] tabular-nums ${
                        isSelected
                          ? 'bg-white/20 text-white'
                          : 'bg-[var(--surface-muted)] text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {count.toLocaleString('ar-EG')}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[var(--border-subtle)]">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
              عناصر «{PAGE_LABELS[selectedPage]}» ({currentLayout.elements.length.toLocaleString('ar-EG')})
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowAddForm((prev) => !prev);
                  setEditingId(null);
                }}
                className="btn-accent inline-flex h-9 items-center gap-1.5 px-3.5 text-xs font-bold cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>إضافة عنصر جديد</span>
              </button>

              <button
                type="button"
                onClick={handleResetPage}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>استعادة افتراضي الصفحة</span>
              </button>
            </div>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-3 text-xs font-medium text-red-800 dark:text-red-200"
            >
              {error}
            </div>
          )}

          {noticeMsg && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-xs font-medium text-emerald-800 dark:text-emerald-200"
            >
              <Check className="h-4 w-4 shrink-0" />
              <span>{noticeMsg}</span>
            </div>
          )}

          {/* Restore Deleted Builtin Elements */}
          {missingBuiltins.length > 0 && (
            <div className="rounded-2xl border border-amber-300/70 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/25 p-3.5 space-y-2">
              <p className="text-xs font-bold text-amber-900 dark:text-amber-200">
                عناصر افتراضية محذوفة من هذه الصفحة (اضغط للاستعادة):
              </p>
              <div className="flex flex-wrap gap-2">
                {missingBuiltins.map((mb) => (
                  <button
                    key={mb.id}
                    type="button"
                    onClick={() => handleRestoreBuiltin(mb)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-[var(--surface-bg)] px-3 py-1.5 text-xs font-semibold text-amber-900 dark:text-amber-200 hover:bg-amber-100/60 dark:hover:bg-amber-900/40 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{mb.title}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Add New Element Form */}
          {showAddForm && (
            <form
              onSubmit={handleAddCustomElement}
              className="rounded-2xl border border-[var(--accent-primary)]/40 bg-[var(--surface-muted)]/60 p-4 space-y-3.5"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  إضافة عنصر جديد إلى «{PAGE_LABELS[selectedPage]}»
                </h3>
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  إغلاق
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="new-el-kind" className="block text-xs font-semibold mb-1">
                    نوع العنصر
                  </label>
                  <select
                    id="new-el-kind"
                    value={newKind}
                    onChange={(e) => setNewKind(e.target.value as Exclude<PageElementKind, 'builtin'>)}
                    className="enterprise-input h-10 w-full bg-[var(--surface-bg)] px-3 text-xs font-semibold"
                  >
                    <option value="notice">لوحة تنبيه / تعميم إداري</option>
                    <option value="kpi">بطاقة مؤشر إحصائي حي (KPI)</option>
                    <option value="signature">بطاقة اسم / توقيع واعتماد</option>
                    <option value="text">بطاقة محتوى نصي</option>
                    <option value="checklist">قائمة خطوات / ضوابط عمل</option>
                    <option value="link">بطاقة رابط سريع</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="new-el-span" className="block text-xs font-semibold mb-1">
                    عرض العنصر في الشبكة
                  </label>
                  <select
                    id="new-el-span"
                    value={newColSpan}
                    onChange={(e) => setNewColSpan(e.target.value as PageElementColSpan)}
                    className="enterprise-input h-10 w-full bg-[var(--surface-bg)] px-3 text-xs font-semibold"
                  >
                    <option value="full">عرض كامل الصفحة</option>
                    <option value="half">نصف عرض الصفحة (بطاقتان بالصف)</option>
                    <option value="third">ثلث عرض الصفحة (3 بطاقات بالصف)</option>
                    <option value="quarter">ربع عرض الصفحة (4 بطاقات بالصف)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="new-el-title" className="block text-xs font-semibold mb-1">
                    {newKind === 'signature' ? 'الاسم الكامل' : 'عنوان العنصر'}
                  </label>
                  <input
                    id="new-el-title"
                    type="text"
                    required
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder={
                      newKind === 'signature'
                        ? 'مثال: أ. محمد عبدالله'
                        : 'مثال: تعليمات التسجيل اليومي'
                    }
                    className="enterprise-input h-10 w-full bg-[var(--surface-bg)] px-3 text-xs sm:text-sm"
                  />
                </div>

                <div>
                  <label htmlFor="new-el-tone" className="block text-xs font-semibold mb-1">
                    اللون المميز
                  </label>
                  <select
                    id="new-el-tone"
                    value={newTone}
                    onChange={(e) => setNewTone(e.target.value as PageElementTone)}
                    className="enterprise-input h-10 w-full bg-[var(--surface-bg)] px-3 text-xs font-semibold"
                  >
                    {TONE_OPTIONS.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {newKind === 'kpi' && (
                <div>
                  <label htmlFor="new-el-metric" className="block text-xs font-semibold mb-1">
                    مصدر البيانات الحية للمؤشر
                  </label>
                  <select
                    id="new-el-metric"
                    value={newMetricKey}
                    onChange={(e) => setNewMetricKey(e.target.value as DynamicMetricKey)}
                    className="enterprise-input h-10 w-full bg-[var(--surface-bg)] px-3 text-xs font-semibold"
                  >
                    {(Object.keys(DYNAMIC_METRIC_LABELS) as DynamicMetricKey[]).map((mk) => (
                      <option key={mk} value={mk}>
                        {DYNAMIC_METRIC_LABELS[mk]}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {newKind === 'link' && (
                <div>
                  <label htmlFor="new-el-url" className="block text-xs font-semibold mb-1">
                    الرابط المستهدف (https://)
                  </label>
                  <input
                    id="new-el-url"
                    type="url"
                    required
                    dir="ltr"
                    value={newUrl}
                    onChange={(e) => setNewUrl(e.target.value)}
                    placeholder="https://example.gov.sa/guide"
                    className="enterprise-input h-10 w-full bg-[var(--surface-bg)] px-3 text-xs font-mono-tabular"
                  />
                </div>
              )}

              <div>
                <label htmlFor="new-el-subtitle" className="block text-xs font-semibold mb-1">
                  {newKind === 'signature' ? 'المنصب أو الصفة الإدارية' : 'وصف مختصر (اختياري)'}
                </label>
                <input
                  id="new-el-subtitle"
                  type="text"
                  value={newSubtitle}
                  onChange={(e) => setNewSubtitle(e.target.value)}
                  placeholder={
                    newKind === 'signature'
                      ? 'مثال: مدير الإدارة / رئيس القسم'
                      : 'وصف توضيحي يظهر أسفل العنوان'
                  }
                  className="enterprise-input h-10 w-full bg-[var(--surface-bg)] px-3 text-xs"
                />
              </div>

              {(newKind === 'notice' ||
                newKind === 'text' ||
                newKind === 'checklist' ||
                newKind === 'signature') && (
                <div>
                  <label htmlFor="new-el-content" className="block text-xs font-semibold mb-1">
                    {newKind === 'checklist'
                      ? 'بنود القائمة (بند في كل سطر)'
                      : newKind === 'signature'
                      ? 'ملاحظة اعتماد اختيارية'
                      : 'المحتوى النصي'}
                  </label>
                  <textarea
                    id="new-el-content"
                    rows={newKind === 'signature' ? 2 : 3}
                    value={newContent}
                    onChange={(e) => setNewContent(e.target.value)}
                    placeholder={
                      newKind === 'checklist'
                        ? 'مراجعة رقم القيد\nالتحقق من التاريخ\nاعتماد المعاملة'
                        : newKind === 'signature'
                        ? 'مثال: يعتمد للمتابعة والأرشفة'
                        : 'اكتب نص التعميم أو الملاحظات هنا...'
                    }
                    className="enterprise-input w-full bg-[var(--surface-bg)] p-3 text-xs sm:text-sm"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="rounded-xl border border-[var(--border-subtle)] px-3.5 py-2 text-xs font-semibold"
                >
                  إلغاء
                </button>
                <button type="submit" className="btn-accent px-4 py-2 text-xs font-bold cursor-pointer">
                  إدراج العنصر
                </button>
              </div>
            </form>
          )}

          {/* Ordered List of Current Elements */}
          <div className="space-y-2.5">
            {currentLayout.elements.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] p-8 text-center text-xs text-slate-500">
                لا توجد عناصر في هذه الصفحة حالياً. يمكنك إضافة عنصر جديد أو استعادة الهيكل الافتراضي.
              </div>
            ) : (
              currentLayout.elements.map((el, idx) => {
                const isEditing = editingId === el.id;
                return (
                  <div
                    key={el.id}
                    className={`rounded-2xl border p-3.5 transition-colors ${
                      el.visible
                        ? 'border-[var(--border-subtle)] bg-[var(--surface-bg)]'
                        : 'border-dashed border-[var(--border-subtle)] bg-[var(--surface-muted)]/60 opacity-75'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 text-[11px] font-bold text-slate-400 dark:text-slate-500">
                          <span>{KIND_LABELS[el.kind]}</span>
                          <span>·</span>
                          <span>{COLSPAN_LABELS[el.colSpan]}</span>
                          {!el.visible && (
                            <>
                              <span>·</span>
                              <span className="text-amber-600 dark:text-amber-400">مخفي</span>
                            </>
                          )}
                        </div>
                        <p className="font-display text-sm font-bold text-slate-900 dark:text-white truncate mt-0.5">
                          {el.title}
                        </p>
                        {el.subtitle && (
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {el.subtitle}
                          </p>
                        )}
                      </div>

                      {/* Element Actions */}
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => setCurrentLayout(movePageElement(currentLayout, el.id, 'up'))}
                          aria-label={`تحريك ${el.title} للأعلى`}
                          title="تحريك للأعلى"
                          className="rounded-lg p-1.5 text-slate-600 hover:bg-[var(--surface-hover)] disabled:opacity-30 cursor-pointer"
                        >
                          <ChevronUp className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === currentLayout.elements.length - 1}
                          onClick={() => setCurrentLayout(movePageElement(currentLayout, el.id, 'down'))}
                          aria-label={`تحريك ${el.title} للأسفل`}
                          title="تحريك للأسفل"
                          className="rounded-lg p-1.5 text-slate-600 hover:bg-[var(--surface-hover)] disabled:opacity-30 cursor-pointer"
                        >
                          <ChevronDown className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setCurrentLayout(
                              updatePageElement(currentLayout, el.id, { visible: !el.visible })
                            )
                          }
                          aria-label={el.visible ? `إخفاء ${el.title}` : `إظهار ${el.title}`}
                          title={el.visible ? 'إخفاء العنصر' : 'إظهار العنصر'}
                          className="rounded-lg p-1.5 text-slate-600 hover:bg-[var(--surface-hover)] cursor-pointer"
                        >
                          {el.visible ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(isEditing ? null : el.id)}
                          aria-label={`تعديل ${el.title}`}
                          title="تعديل العنصر"
                          className="rounded-lg p-1.5 text-[var(--accent-text)] hover:bg-[var(--accent-soft)] cursor-pointer"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (isEditing) setEditingId(null);
                            setCurrentLayout(deletePageElement(currentLayout, el.id));
                          }}
                          aria-label={`حذف ${el.title}`}
                          title="حذف العنصر"
                          className="rounded-lg p-1.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {/* Inline Element Editor */}
                    {isEditing && (
                      <div className="mt-3 pt-3 border-t border-[var(--border-subtle)] space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-bold mb-1">العنوان</label>
                            <input
                              type="text"
                              value={el.title}
                              onChange={(e) =>
                                setCurrentLayout(
                                  updatePageElement(currentLayout, el.id, { title: e.target.value })
                                )
                              }
                              className="enterprise-input h-9 w-full bg-[var(--surface-muted)] px-3 text-xs font-semibold"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold mb-1">العرض في الصفحة</label>
                            <select
                              value={el.colSpan}
                              onChange={(e) =>
                                setCurrentLayout(
                                  updatePageElement(currentLayout, el.id, {
                                    colSpan: e.target.value as PageElementColSpan,
                                  })
                                )
                              }
                              className="enterprise-input h-9 w-full bg-[var(--surface-muted)] px-3 text-xs font-semibold"
                            >
                              <option value="full">عرض كامل</option>
                              <option value="half">نصف عرض</option>
                              <option value="third">ثلث عرض</option>
                              <option value="quarter">ربع عرض</option>
                            </select>
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold mb-1">الوصف الفرعي</label>
                          <input
                            type="text"
                            value={el.subtitle ?? ''}
                            onChange={(e) =>
                              setCurrentLayout(
                                updatePageElement(currentLayout, el.id, {
                                  subtitle: e.target.value,
                                })
                              )
                            }
                            className="enterprise-input h-9 w-full bg-[var(--surface-muted)] px-3 text-xs"
                          />
                        </div>

                        {el.kind !== 'builtin' && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div>
                              <label className="block text-[11px] font-bold mb-1">اللون المميز</label>
                              <select
                                value={el.tone ?? 'emerald'}
                                onChange={(e) =>
                                  setCurrentLayout(
                                    updatePageElement(currentLayout, el.id, {
                                      tone: e.target.value as PageElementTone,
                                    })
                                  )
                                }
                                className="enterprise-input h-9 w-full bg-[var(--surface-muted)] px-3 text-xs font-semibold"
                              >
                                {TONE_OPTIONS.map((t) => (
                                  <option key={t.value} value={t.value}>
                                    {t.label}
                                  </option>
                                ))}
                              </select>
                            </div>

                            {el.kind === 'kpi' && (
                              <div>
                                <label className="block text-[11px] font-bold mb-1">المؤشر الحي</label>
                                <select
                                  value={el.metricKey ?? 'month-total-count'}
                                  onChange={(e) =>
                                    setCurrentLayout(
                                      updatePageElement(currentLayout, el.id, {
                                        metricKey: e.target.value as DynamicMetricKey,
                                      })
                                    )
                                  }
                                  className="enterprise-input h-9 w-full bg-[var(--surface-muted)] px-3 text-xs font-semibold"
                                >
                                  {(Object.keys(DYNAMIC_METRIC_LABELS) as DynamicMetricKey[]).map(
                                    (mk) => (
                                      <option key={mk} value={mk}>
                                        {DYNAMIC_METRIC_LABELS[mk]}
                                      </option>
                                    )
                                  )}
                                </select>
                              </div>
                            )}

                            {el.kind === 'link' && (
                              <div>
                                <label className="block text-[11px] font-bold mb-1">الرابط</label>
                                <input
                                  type="url"
                                  dir="ltr"
                                  value={el.url ?? ''}
                                  onChange={(e) =>
                                    setCurrentLayout(
                                      updatePageElement(currentLayout, el.id, {
                                        url: e.target.value,
                                      })
                                    )
                                  }
                                  className="enterprise-input h-9 w-full bg-[var(--surface-muted)] px-3 text-xs font-mono-tabular"
                                />
                              </div>
                            )}
                          </div>
                        )}

                        {(el.kind === 'notice' ||
                          el.kind === 'text' ||
                          el.kind === 'checklist' ||
                          el.kind === 'signature') && (
                          <div>
                            <label className="block text-[11px] font-bold mb-1">
                              {el.kind === 'signature' ? 'ملاحظة اعتماد اختيارية' : 'المحتوى'}
                            </label>
                            <textarea
                              rows={el.kind === 'signature' ? 2 : 3}
                              value={el.content ?? ''}
                              onChange={(e) =>
                                setCurrentLayout(
                                  updatePageElement(currentLayout, el.id, {
                                    content: e.target.value,
                                  })
                                )
                              }
                              className="enterprise-input w-full bg-[var(--surface-muted)] p-2.5 text-xs"
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Drawer Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-[var(--border-subtle)] bg-[var(--surface-muted)]/60 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] px-4 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-[var(--surface-hover)] cursor-pointer"
          >
            إغلاق
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveAll()}
            className="btn-accent inline-flex items-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-bold disabled:opacity-50 cursor-pointer"
          >
            <Save className="h-4 w-4" />
            <span>{saving ? 'جاري الحفظ...' : 'حفظ هيكل الصفحات للجميع'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
