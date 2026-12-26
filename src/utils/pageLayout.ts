import type {
  AppUser,
  DynamicMetricKey,
  PageElementColSpan,
  PageElementConfig,
  PageElementKind,
  PageElementTone,
  PageId,
  PageLayoutConfig,
  SystemCountersState,
  TransactionRecord,
} from '../types/models.ts';
import {
  buildPerformanceSummary,
  getTodayDateString,
  sanitizeText,
} from './security.ts';

export const ALL_PAGE_IDS: ReadonlyArray<PageId> = [
  'new-transaction',
  'my-report',
  'my-stats',
  'all-report',
  'performance-report',
  'general-stats',
  'users-admin',
  'permissions-admin',
  'identity-settings',
  'audit-log',
  'archive-backup',
];

export const PAGE_LABELS: Record<PageId, string> = {
  'new-transaction': 'إدخال معاملة جديدة',
  'my-report': 'تقريري الشهري',
  'my-stats': 'إحصائيتي الشخصية',
  'all-report': 'التقرير الشامل',
  'performance-report': 'التقرير المبسط (الأداء)',
  'general-stats': 'الإحصاءات العامة',
  'users-admin': 'إدارة المستخدمين',
  'permissions-admin': 'إدارة الصلاحيات',
  'identity-settings': 'الهوية والشعار والإدارة',
  'audit-log': 'سجل الحركات التفصيلي',
  'archive-backup': 'الأرشيف والنسخ الاحتياطي',
};

export const DYNAMIC_METRIC_LABELS: Record<DynamicMetricKey, string> = {
  'today-my-count': 'إجمالي معاملاتي اليوم',
  'month-my-count': 'إجمالي معاملاتي هذا الشهر',
  'month-my-entries': 'عدد قيودي هذا الشهر',
  'month-total-count': 'إجمالي معاملات الجهة (الشهر)',
  'month-total-entries': 'إجمالي القيود المسجلة (الشهر)',
  'active-employees': 'عدد الموظفين النشطين',
  'last-reg-number': 'آخر رقم قيد مسجل',
  'my-rank': 'ترتيبي هذا الشهر',
};

const VALID_KINDS = new Set<PageElementKind>([
  'builtin',
  'kpi',
  'notice',
  'text',
  'checklist',
  'link',
  'signature',
]);

const VALID_TONES = new Set<PageElementTone>([
  'emerald',
  'indigo',
  'amber',
  'cyan',
  'slate',
  'red',
]);

const VALID_COL_SPANS = new Set<PageElementColSpan>(['full', 'half', 'third', 'quarter']);

const VALID_METRIC_KEYS = new Set<DynamicMetricKey>([
  'today-my-count',
  'month-my-count',
  'month-my-entries',
  'month-total-count',
  'month-total-entries',
  'active-employees',
  'last-reg-number',
  'my-rank',
]);

export const DEFAULT_PAGE_BLUEPRINTS: Record<PageId, PageElementConfig[]> = {
  'new-transaction': [
    {
      id: 'builtin:header',
      kind: 'builtin',
      builtinKey: 'header',
      title: 'تسجيل معاملة جديدة',
      subtitle: 'توثيق فوري للمعاملات برقم قيد تسلسلي محمي',
      visible: true,
      colSpan: 'full',
    },
    {
      id: 'builtin:kpi-today',
      kind: 'builtin',
      builtinKey: 'kpi-today',
      title: 'إجمالي معاملات اليوم',
      subtitle: 'القيود المسجلة خلال هذا اليوم',
      visible: true,
      colSpan: 'quarter',
    },
    {
      id: 'builtin:kpi-month',
      kind: 'builtin',
      builtinKey: 'kpi-month',
      title: 'إجمالي معاملات الشهر',
      subtitle: 'إجمالي إنجاز الشهر الحالي',
      visible: true,
      colSpan: 'quarter',
    },
    {
      id: 'builtin:kpi-last-reg',
      kind: 'builtin',
      builtinKey: 'kpi-last-reg',
      title: 'آخر رقم قيد مسجل',
      subtitle: 'الترقيم التسلسلي المعتمد',
      visible: true,
      colSpan: 'quarter',
    },
    {
      id: 'builtin:kpi-rank',
      kind: 'builtin',
      builtinKey: 'kpi-rank',
      title: 'ترتيب الموظف',
      subtitle: 'المركز في الشهر الحالي',
      visible: true,
      colSpan: 'quarter',
    },
    {
      id: 'builtin:entry-form',
      kind: 'builtin',
      builtinKey: 'entry-form',
      title: 'نموذج قيد المعاملة',
      subtitle: 'تُغلق المعاملة تلقائياً بعد الاعتماد لضمان سلامة التدقيق',
      visible: true,
      colSpan: 'half',
    },
    {
      id: 'builtin:quick-daily-stats',
      kind: 'builtin',
      builtinKey: 'quick-daily-stats',
      title: 'إحصائية اليوم السريعة',
      subtitle: 'ملخص فوري لإنجاز اليوم وإجمالي المعاملات المسجلة',
      visible: true,
      colSpan: 'half',
    },
    {
      id: 'builtin:recent-table',
      kind: 'builtin',
      builtinKey: 'recent-table',
      title: 'آخر المعاملات المسجلة',
      subtitle: 'عرض لحظي مع إمكانية البحث والفرز لآخر قيودك المعتمدة',
      visible: true,
      colSpan: 'full',
    },
  ],
  'my-report': [
    {
      id: 'builtin:header',
      kind: 'builtin',
      builtinKey: 'header',
      title: 'التقرير الشهري للموظف',
      subtitle: 'سجل معاملات الشهر وتصفيتها والبحث فيها',
      visible: true,
      colSpan: 'full',
    },
    {
      id: 'builtin:kpi-my-total',
      kind: 'builtin',
      builtinKey: 'kpi-my-total',
      title: 'إجمالي المعاملات المسجلة',
      subtitle: 'مجموع المعاملات خلال الشهر المحدد',
      visible: true,
      colSpan: 'third',
    },
    {
      id: 'builtin:kpi-my-entries',
      kind: 'builtin',
      builtinKey: 'kpi-my-entries',
      title: 'عدد مرات التسجيل',
      subtitle: 'عدد القيود المرسلة',
      visible: true,
      colSpan: 'third',
    },
    {
      id: 'builtin:kpi-readonly-status',
      kind: 'builtin',
      builtinKey: 'kpi-readonly-status',
      title: 'حالة التعديل والحذف',
      subtitle: 'حماية سلامة السجلات بعد الإرسال',
      visible: true,
      colSpan: 'third',
    },
    {
      id: 'builtin:records-table',
      kind: 'builtin',
      builtinKey: 'records-table',
      title: 'جدول السجلات الشهرية',
      subtitle: 'قائمة المعاملات المسجلة مرتبة برقم القيد',
      visible: true,
      colSpan: 'full',
    },
  ],
  'my-stats': [
    {
      id: 'builtin:header',
      kind: 'builtin',
      builtinKey: 'header',
      title: 'إحصائيتي الشخصية',
      subtitle: 'مؤشرات الأداء الخاصة بالموظف للشهر الحالي',
      visible: true,
      colSpan: 'full',
    },
    {
      id: 'builtin:kpi-my-total',
      kind: 'builtin',
      builtinKey: 'kpi-my-total',
      title: 'إجمالي المعاملات',
      subtitle: 'مجموع الشهر الحالي',
      visible: true,
      colSpan: 'quarter',
    },
    {
      id: 'builtin:kpi-my-entries',
      kind: 'builtin',
      builtinKey: 'kpi-my-entries',
      title: 'مرات التسجيل',
      subtitle: 'عدد القيود المعتمدة',
      visible: true,
      colSpan: 'quarter',
    },
    {
      id: 'builtin:kpi-my-avg',
      kind: 'builtin',
      builtinKey: 'kpi-my-avg',
      title: 'متوسط السجل',
      subtitle: 'متوسط المعاملات لكل قيد',
      visible: true,
      colSpan: 'quarter',
    },
    {
      id: 'builtin:kpi-my-peak',
      kind: 'builtin',
      builtinKey: 'kpi-my-peak',
      title: 'أعلى دفعة مسجلة',
      subtitle: 'أكبر عدد في قيد واحد',
      visible: true,
      colSpan: 'quarter',
    },
    {
      id: 'builtin:chart-daily',
      kind: 'builtin',
      builtinKey: 'chart-daily',
      title: 'توزيع معاملاتي اليومي',
      subtitle: 'آخر 14 يوماً مسجلة في الشهر الحالي',
      visible: true,
      colSpan: 'half',
    },
    {
      id: 'builtin:chart-weekday',
      kind: 'builtin',
      builtinKey: 'chart-weekday',
      title: 'توزيع الإنجاز حسب أيام الأسبوع',
      subtitle: 'إجمالي المعاملات وعدد السجلات لكل يوم',
      visible: true,
      colSpan: 'half',
    },
  ],
  'all-report': [
    {
      id: 'builtin:header',
      kind: 'builtin',
      builtinKey: 'header',
      title: 'التقرير الشامل لمعاملات الموظفين',
      subtitle: 'أدوات التصفية، التصدير، والطباعة الرسمية',
      visible: true,
      colSpan: 'full',
    },
    {
      id: 'builtin:kpi-total',
      kind: 'builtin',
      builtinKey: 'kpi-total',
      title: 'إجمالي عدد المعاملات',
      subtitle: 'حسب الفلترة الحالية',
      visible: true,
      colSpan: 'third',
    },
    {
      id: 'builtin:kpi-entries',
      kind: 'builtin',
      builtinKey: 'kpi-entries',
      title: 'عدد مرات تسجيل المعاملات',
      subtitle: 'إجمالي السجلات الظاهرة',
      visible: true,
      colSpan: 'third',
    },
    {
      id: 'builtin:kpi-period',
      kind: 'builtin',
      builtinKey: 'kpi-period',
      title: 'الفترة المعروضة',
      subtitle: 'الشهر المحدد للتقرير',
      visible: true,
      colSpan: 'third',
    },
    {
      id: 'builtin:records-table',
      kind: 'builtin',
      builtinKey: 'records-table',
      title: 'جدول جميع المعاملات',
      subtitle: 'السجلات الكاملة مع خيارات التعديل والحذف للمدير',
      visible: true,
      colSpan: 'full',
    },
    {
      id: 'builtin:signatures',
      kind: 'builtin',
      builtinKey: 'signatures',
      title: 'خانات الأسماء والتوقيعات الرسمية',
      subtitle: 'إدارة الأسماء والمناصب الظاهرة في التقرير والطباعة',
      visible: true,
      colSpan: 'full',
    },
  ],
  'performance-report': [
    {
      id: 'builtin:header',
      kind: 'builtin',
      builtinKey: 'header',
      title: 'التقرير المبسط ومؤشر أداء الموظفين',
      subtitle: 'أدوات الفترة، التصدير، والطباعة',
      visible: true,
      colSpan: 'full',
    },
    {
      id: 'builtin:summary-table',
      kind: 'builtin',
      builtinKey: 'summary-table',
      title: 'جدول ترتيب وأداء الموظفين',
      subtitle: 'الترتيب حسب إجمالي المعاملات ومرات التسجيل',
      visible: true,
      colSpan: 'full',
    },
    {
      id: 'builtin:signatures',
      kind: 'builtin',
      builtinKey: 'signatures',
      title: 'خانات الأسماء والتوقيعات الرسمية',
      subtitle: 'إدارة الأسماء والمناصب الظاهرة في التقرير والطباعة',
      visible: true,
      colSpan: 'full',
    },
  ],
  'general-stats': [
    {
      id: 'builtin:header',
      kind: 'builtin',
      builtinKey: 'header',
      title: 'الإحصاءات العامة ومقارنة الأداء',
      subtitle: 'مؤشرات فورية شاملة لجميع الموظفين خلال الشهر الحالي',
      visible: true,
      colSpan: 'full',
    },
    {
      id: 'builtin:kpi-month-total',
      kind: 'builtin',
      builtinKey: 'kpi-month-total',
      title: 'إجمالي معاملات الشهر',
      subtitle: 'المجموع الكلي للجهة',
      visible: true,
      colSpan: 'quarter',
    },
    {
      id: 'builtin:kpi-month-entries',
      kind: 'builtin',
      builtinKey: 'kpi-month-entries',
      title: 'عدد السجلات المرسلة',
      subtitle: 'إجمالي قيود الشهر',
      visible: true,
      colSpan: 'quarter',
    },
    {
      id: 'builtin:kpi-active-employees',
      kind: 'builtin',
      builtinKey: 'kpi-active-employees',
      title: 'الموظفون النشطون',
      subtitle: 'المسجلون خلال الشهر',
      visible: true,
      colSpan: 'quarter',
    },
    {
      id: 'builtin:kpi-top-employee',
      kind: 'builtin',
      builtinKey: 'kpi-top-employee',
      title: 'الموظف الأكثر تقديماً',
      subtitle: 'صاحب أعلى إنجاز شهري',
      visible: true,
      colSpan: 'quarter',
    },
    {
      id: 'builtin:chart-ranking',
      kind: 'builtin',
      builtinKey: 'chart-ranking',
      title: 'مقارنة أداء الموظفين',
      subtitle: 'ترتيب الموظفين حسب إجمالي المعاملات المسجلة',
      visible: true,
      colSpan: 'half',
    },
    {
      id: 'builtin:chart-daily',
      kind: 'builtin',
      builtinKey: 'chart-daily',
      title: 'حركة المعاملات اليومية (إجمالي الجهة)',
      subtitle: 'آخر 14 يوماً في الشهر الحالي',
      visible: true,
      colSpan: 'half',
    },
  ],
  'users-admin': [
    {
      id: 'builtin:header',
      kind: 'builtin',
      builtinKey: 'header',
      title: 'إدارة المستخدمين والصلاحيات الحسابية',
      subtitle: 'تعديل الاسم الثنائي، ترقية الأدوار الوظيفية، إعادة تعيين كلمة المرور، أو حظر الحسابات.',
      visible: true,
      colSpan: 'full',
    },
    {
      id: 'builtin:main-content',
      kind: 'builtin',
      builtinKey: 'main-content',
      title: 'جدول وإدارة حسابات المستخدمين',
      subtitle: 'القائمة التفاعلية الكاملة لحسابات الموظفين والمشرفين',
      visible: true,
      colSpan: 'full',
    },
  ],
  'permissions-admin': [
    {
      id: 'builtin:header',
      kind: 'builtin',
      builtinKey: 'header',
      title: 'إدارة الصلاحيات الديناميكية',
      subtitle: 'تحديد الصفحات المرئية لكل دور وظيفي وصلاحية الاطلاع على سجلات جميع الموظفين.',
      visible: true,
      colSpan: 'full',
    },
    {
      id: 'builtin:main-content',
      kind: 'builtin',
      builtinKey: 'main-content',
      title: 'مصفوفة صلاحيات المشرفين والموظفين',
      subtitle: 'ضبط الوصول لكل صفحة ولكل دور وظيفي',
      visible: true,
      colSpan: 'full',
    },
  ],
  'identity-settings': [
    {
      id: 'builtin:header',
      kind: 'builtin',
      builtinKey: 'header',
      title: 'إعدادات الهوية والشعار وأسماء الإدارة',
      subtitle: 'تُطبق إعدادات الشعار واسم الجهة فوراً في النظام، بينما تظهر أسماء المسؤولين ومشرف النظام داخل صفحات وترويسات التقارير فقط.',
      visible: true,
      colSpan: 'full',
    },
    {
      id: 'builtin:main-content',
      kind: 'builtin',
      builtinKey: 'main-content',
      title: 'نموذج إعدادات الهوية والشعار',
      subtitle: 'الشعار، اسم الجهة، المسؤولون، وخيارات تدقيق التنقل',
      visible: true,
      colSpan: 'full',
    },
  ],
  'audit-log': [
    {
      id: 'builtin:header',
      kind: 'builtin',
      builtinKey: 'header',
      title: 'سجل الحركات التفصيلي (Audit Log)',
      subtitle: 'توثيق فوري للعمليات الحساسة وحركات النظام',
      visible: true,
      colSpan: 'full',
    },
    {
      id: 'builtin:main-content',
      kind: 'builtin',
      builtinKey: 'main-content',
      title: 'جدول وتصفية سجل الحركات',
      subtitle: 'عرض وتصفية السجلات الأمنية وحركات المستخدمين',
      visible: true,
      colSpan: 'full',
    },
  ],
  'archive-backup': [
    {
      id: 'builtin:header',
      kind: 'builtin',
      builtinKey: 'header',
      title: 'الأرشيف والنسخ الاحتياطي',
      subtitle: 'تصفح الأرشيف الشهري والنسخ الاحتياطي المحلي والسحابي عبر Google Drive',
      visible: true,
      colSpan: 'full',
    },
    {
      id: 'builtin:main-content',
      kind: 'builtin',
      builtinKey: 'main-content',
      title: 'أدوات النسخ الاحتياطي والأرشيف',
      subtitle: 'التصدير والاستعادة وتصفح السجلات المؤرشفة',
      visible: true,
      colSpan: 'full',
    },
  ],
};

function cloneElement(el: PageElementConfig): PageElementConfig {
  return { ...el };
}

export function getDefaultPageLayout(pageId: PageId): PageLayoutConfig {
  return {
    pageId,
    elements: DEFAULT_PAGE_BLUEPRINTS[pageId].map(cloneElement),
  };
}

export function getEffectivePageLayout(
  pageId: PageId,
  pageLayouts?: Partial<Record<PageId, PageLayoutConfig>>
): PageLayoutConfig {
  const saved = pageLayouts?.[pageId];
  if (!saved || !Array.isArray(saved.elements)) {
    return getDefaultPageLayout(pageId);
  }
  return {
    pageId,
    elements: saved.elements.map(cloneElement),
    updatedAt: saved.updatedAt,
  };
}

export function getMissingBuiltinElements(
  pageId: PageId,
  elements: PageElementConfig[]
): PageElementConfig[] {
  const presentKeys = new Set(
    elements
      .filter((e) => e.kind === 'builtin' && e.builtinKey)
      .map((e) => e.builtinKey as string)
  );
  return DEFAULT_PAGE_BLUEPRINTS[pageId]
    .filter((bp) => bp.builtinKey && !presentKeys.has(bp.builtinKey))
    .map(cloneElement);
}

export function addPageElement(
  layout: PageLayoutConfig,
  newElement: Omit<PageElementConfig, 'id'> & { id?: string }
): PageLayoutConfig {
  const id =
    newElement.id && newElement.id.trim()
      ? sanitizeText(newElement.id, 80)
      : `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  const element: PageElementConfig = {
    id,
    kind: VALID_KINDS.has(newElement.kind) ? newElement.kind : 'text',
    builtinKey: newElement.builtinKey ? sanitizeText(newElement.builtinKey, 60) : undefined,
    title: sanitizeText(newElement.title, 140) || 'عنصر جديد',
    subtitle: newElement.subtitle ? sanitizeText(newElement.subtitle, 220) : undefined,
    content: newElement.content ? sanitizeText(newElement.content, 2000) : undefined,
    visible: Boolean(newElement.visible),
    colSpan: VALID_COL_SPANS.has(newElement.colSpan) ? newElement.colSpan : 'full',
    tone: newElement.tone && VALID_TONES.has(newElement.tone) ? newElement.tone : 'emerald',
    metricKey:
      newElement.metricKey && VALID_METRIC_KEYS.has(newElement.metricKey)
        ? newElement.metricKey
        : undefined,
    url: newElement.url && isSafeExternalUrl(newElement.url) ? newElement.url.trim() : undefined,
  };

  return {
    ...layout,
    elements: [...layout.elements, element],
    updatedAt: new Date().toISOString(),
  };
}

export function updatePageElement(
  layout: PageLayoutConfig,
  elementId: string,
  patch: Partial<PageElementConfig>
): PageLayoutConfig {
  return {
    ...layout,
    elements: layout.elements.map((el) => {
      if (el.id !== elementId) return el;
      const nextUrl =
        patch.url !== undefined
          ? isSafeExternalUrl(patch.url)
            ? patch.url.trim()
            : undefined
          : el.url;
      return {
        ...el,
        title:
          patch.title !== undefined
            ? sanitizeText(patch.title, 140) || el.title
            : el.title,
        subtitle:
          patch.subtitle !== undefined
            ? sanitizeText(patch.subtitle, 220)
            : el.subtitle,
        content:
          patch.content !== undefined
            ? sanitizeText(patch.content, 2000)
            : el.content,
        visible: patch.visible !== undefined ? Boolean(patch.visible) : el.visible,
        colSpan:
          patch.colSpan && VALID_COL_SPANS.has(patch.colSpan)
            ? patch.colSpan
            : el.colSpan,
        tone:
          patch.tone && VALID_TONES.has(patch.tone)
            ? patch.tone
            : el.tone,
        metricKey:
          patch.metricKey && VALID_METRIC_KEYS.has(patch.metricKey)
            ? patch.metricKey
            : el.metricKey,
        url: nextUrl,
      };
    }),
    updatedAt: new Date().toISOString(),
  };
}

export function deletePageElement(
  layout: PageLayoutConfig,
  elementId: string
): PageLayoutConfig {
  return {
    ...layout,
    elements: layout.elements.filter((el) => el.id !== elementId),
    updatedAt: new Date().toISOString(),
  };
}

export function movePageElement(
  layout: PageLayoutConfig,
  elementId: string,
  direction: 'up' | 'down'
): PageLayoutConfig {
  const index = layout.elements.findIndex((el) => el.id === elementId);
  if (index === -1) return layout;
  const targetIndex = direction === 'up' ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= layout.elements.length) return layout;

  const next = layout.elements.map(cloneElement);
  const [moved] = next.splice(index, 1);
  next.splice(targetIndex, 0, moved);
  return {
    ...layout,
    elements: next,
    updatedAt: new Date().toISOString(),
  };
}

export function resetPageLayout(pageId: PageId): PageLayoutConfig {
  return {
    ...getDefaultPageLayout(pageId),
    updatedAt: new Date().toISOString(),
  };
}

export function isSafeExternalUrl(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function sanitizePageLayouts(
  rawLayouts: unknown
): Partial<Record<PageId, PageLayoutConfig>> {
  if (!rawLayouts || typeof rawLayouts !== 'object' || Array.isArray(rawLayouts)) {
    return {};
  }

  const out: Partial<Record<PageId, PageLayoutConfig>> = {};
  const allowedPages = new Set<PageId>(ALL_PAGE_IDS);

  for (const [key, val] of Object.entries(rawLayouts as Record<string, unknown>)) {
    const pageId = key as PageId;
    if (!allowedPages.has(pageId)) continue;
    if (!val || typeof val !== 'object') continue;
    const rawCfg = val as { elements?: unknown; updatedAt?: unknown };
    if (!Array.isArray(rawCfg.elements)) continue;

    const validBuiltinKeys = new Set(
      DEFAULT_PAGE_BLUEPRINTS[pageId]
        .map((b) => b.builtinKey)
        .filter((k): k is string => Boolean(k))
    );

    const seenIds = new Set<string>();
    const cleanElements: PageElementConfig[] = [];

    for (const item of rawCfg.elements.slice(0, 40)) {
      if (!item || typeof item !== 'object') continue;
      const rawEl = item as Partial<PageElementConfig>;
      const kind: PageElementKind =
        rawEl.kind && VALID_KINDS.has(rawEl.kind) ? rawEl.kind : 'text';

      const id = sanitizeText(rawEl.id || '', 80);
      if (!id || seenIds.has(id)) continue;

      let builtinKey: string | undefined;
      if (kind === 'builtin') {
        const bk = sanitizeText(rawEl.builtinKey || '', 60);
        if (!validBuiltinKeys.has(bk)) continue;
        builtinKey = bk;
      }

      const title = sanitizeText(rawEl.title || '', 140);
      if (!title) continue;

      const el: PageElementConfig = {
        id,
        kind,
        title,
        visible: typeof rawEl.visible === 'boolean' ? rawEl.visible : true,
        colSpan:
          rawEl.colSpan && VALID_COL_SPANS.has(rawEl.colSpan)
            ? rawEl.colSpan
            : 'full',
      };

      if (builtinKey) el.builtinKey = builtinKey;
      if (rawEl.subtitle) {
        const sub = sanitizeText(rawEl.subtitle, 220);
        if (sub) el.subtitle = sub;
      }
      if (rawEl.content) {
        const cnt = sanitizeText(rawEl.content, 2000);
        if (cnt) el.content = cnt;
      }
      if (rawEl.tone && VALID_TONES.has(rawEl.tone)) {
        el.tone = rawEl.tone;
      }
      if (rawEl.metricKey && VALID_METRIC_KEYS.has(rawEl.metricKey)) {
        el.metricKey = rawEl.metricKey;
      }
      if (kind === 'link' && rawEl.url && isSafeExternalUrl(rawEl.url)) {
        el.url = rawEl.url.trim();
      }

      seenIds.add(id);
      cleanElements.push(el);
    }

    out[pageId] = {
      pageId,
      elements: cleanElements,
      updatedAt:
        typeof rawCfg.updatedAt === 'string'
          ? sanitizeText(rawCfg.updatedAt, 40)
          : new Date().toISOString(),
    };
  }

  return out;
}

export function computeDynamicMetric(params: {
  metricKey?: DynamicMetricKey;
  transactions: TransactionRecord[];
  counters?: SystemCountersState;
  user?: AppUser;
}): { value: string; hint: string } {
  const todayStr = getTodayDateString();
  const { metricKey = 'month-total-count', transactions, counters, user } = params;
  const myRows = user ? transactions.filter((t) => t.userId === user.uid) : transactions;

  switch (metricKey) {
    case 'today-my-count': {
      const todayRows = myRows.filter((t) => t.date === todayStr);
      const sum = todayRows.reduce((acc, t) => acc + t.count, 0);
      return {
        value: sum.toLocaleString('ar-EG'),
        hint: `${todayRows.length.toLocaleString('ar-EG')} قيد اليوم`,
      };
    }
    case 'month-my-count': {
      const sum = myRows.reduce((acc, t) => acc + t.count, 0);
      return {
        value: sum.toLocaleString('ar-EG'),
        hint: `${myRows.length.toLocaleString('ar-EG')} عملية إدخال`,
      };
    }
    case 'month-my-entries': {
      return {
        value: myRows.length.toLocaleString('ar-EG'),
        hint: 'إجمالي السجلات الشخصية هذا الشهر',
      };
    }
    case 'month-total-count': {
      const sum = transactions.reduce((acc, t) => acc + t.count, 0);
      return {
        value: sum.toLocaleString('ar-EG'),
        hint: `من خلال ${transactions.length.toLocaleString('ar-EG')} سجل`,
      };
    }
    case 'month-total-entries': {
      return {
        value: transactions.length.toLocaleString('ar-EG'),
        hint: 'مجموع عمليات التسجيل المرئية',
      };
    }
    case 'active-employees': {
      const summary = buildPerformanceSummary(transactions);
      return {
        value: summary.length.toLocaleString('ar-EG'),
        hint: 'موظف نشط خلال الشهر',
      };
    }
    case 'last-reg-number': {
      const reg = counters?.lastRegistrationNumber ?? 0;
      return {
        value: `#${reg.toLocaleString('en-US')}`,
        hint: `القيد التالي: #${reg + 1}`,
      };
    }
    case 'my-rank': {
      if (!user) return { value: '—', hint: 'غير متاح' };
      const summary = buildPerformanceSummary(transactions);
      const found = summary.find((s) => s.userId === user.uid);
      return {
        value: found ? `#${found.rank.toLocaleString('ar-EG')}` : '—',
        hint: found
          ? `من أصل ${summary.length.toLocaleString('ar-EG')} موظفين`
          : 'لم يتم تسجيل معاملات بعد',
      };
    }
    default:
      return { value: '0', hint: '' };
  }
}

export function getGridSpanClass(el: PageElementConfig): string {
  if (el.colSpan === 'full') return 'col-span-12';
  if (el.colSpan === 'third') return 'col-span-12 sm:col-span-4';
  if (el.colSpan === 'quarter') return 'col-span-12 sm:col-span-6 xl:col-span-3';
  if (el.kind === 'builtin' && el.builtinKey === 'entry-form') {
    return 'col-span-12 xl:col-span-8';
  }
  if (el.kind === 'builtin' && el.builtinKey === 'quick-daily-stats') {
    return 'col-span-12 xl:col-span-4';
  }
  if (el.kind === 'builtin' && el.builtinKey === 'recent-table') {
    return 'col-span-12 xl:col-span-6';
  }
  return 'col-span-12 lg:col-span-6';
}
