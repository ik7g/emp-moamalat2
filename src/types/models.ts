export type UserRole = 'admin' | 'supervisor' | 'employee';

export type ThemeMode = 'emerald';

export type PageId =
  | 'new-transaction'
  | 'my-report'
  | 'my-stats'
  | 'all-report'
  | 'performance-report'
  | 'general-stats'
  | 'users-admin'
  | 'permissions-admin'
  | 'identity-settings'
  | 'audit-log'
  | 'archive-backup';

export interface AppUser {
  uid: string;
  email: string;
  dualName: string;
  role: UserRole;
  isBanned: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
}

export interface TransactionRecord {
  id: string;
  registrationNumber: number;
  userId: string;
  employeeName: string;
  count: number;
  date: string; // YYYY-MM-DD
  monthKey: string; // YYYY-MM
  dayName: string; // الأحد، الإثنين...
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface LeadershipOfficial {
  id: string;
  name: string;
  title: string;
}

export interface ReportTemplateConfig {
  comprehensiveTitle: string;
  comprehensiveSubtitle: string;
  performanceTitle: string;
  performanceSubtitle: string;
  footerNote: string;
  showNotesInComprehensive: boolean;
  showSignatureBlock: boolean;
}

export type PageElementKind =
  | 'builtin'
  | 'kpi'
  | 'notice'
  | 'text'
  | 'checklist'
  | 'link'
  | 'signature';

export type PageElementTone = 'emerald' | 'indigo' | 'amber' | 'cyan' | 'slate' | 'red';

export type PageElementColSpan = 'full' | 'half' | 'third' | 'quarter';

export type DynamicMetricKey =
  | 'today-my-count'
  | 'month-my-count'
  | 'month-my-entries'
  | 'month-total-count'
  | 'month-total-entries'
  | 'active-employees'
  | 'last-reg-number'
  | 'my-rank';

export interface PageElementConfig {
  id: string;
  kind: PageElementKind;
  builtinKey?: string;
  title: string;
  subtitle?: string;
  content?: string;
  visible: boolean;
  colSpan: PageElementColSpan;
  tone?: PageElementTone;
  metricKey?: DynamicMetricKey;
  url?: string;
}

export interface PageLayoutConfig {
  pageId: PageId;
  elements: PageElementConfig[];
  updatedAt?: string;
}

export interface IdentitySettings {
  entityName: string;
  systemTitle: string;
  designerOrSupervisorName: string;
  logoDataUrl: string;
  officials: LeadershipOfficial[];
  trackNavigationAudit: boolean;
  reportTemplate: ReportTemplateConfig;
  pageLayouts?: Partial<Record<PageId, PageLayoutConfig>>;
  updatedAt: string;
}

export interface RolePermissionsConfig {
  supervisorPages: PageId[];
  supervisorCanViewAll: boolean;
  employeePages: PageId[];
  updatedAt: string;
}

export type AuditActionType =
  | 'تسجيل دخول'
  | 'إنشاء حساب'
  | 'إضافة معاملة'
  | 'تعديل معاملة'
  | 'حذف معاملة'
  | 'تعديل مستخدم'
  | 'تعديل صلاحيات'
  | 'تحديث الهوية'
  | 'نسخ احتياطي'
  | 'استعادة بيانات'
  | 'تنقل وبحث';

export interface AuditLogEntry {
  id: string;
  userId: string;
  employeeName: string;
  userRole?: UserRole;
  actionType: AuditActionType;
  actionTitle?: string;
  description: string;
  timestamp: string;
  deviceBrowser: string;
  deviceId?: string;
  ipv4: string;
  ipv6: string;
  location: string;
  metadata?: Record<string, string>;
}

export interface SystemConfigState {
  hasAdmin: boolean;
  firstAdminUid?: string;
  updatedAt: string;
}

export interface SystemCountersState {
  lastRegistrationNumber: number;
  updatedAt: string;
}

export interface PerformanceSummaryRow {
  rank: number;
  userId: string;
  employeeName: string;
  totalTransactions: number;
  submissionCount: number;
  isTopPerformer: boolean;
}

export interface ClientNetworkInfo {
  deviceBrowser: string;
  deviceId?: string;
  ipv4: string;
  ipv6: string;
  location: string;
}

export interface SystemBackupPayload {
  version: string;
  exportedAt: string;
  exportedBy: string;
  config: SystemConfigState;
  counters: SystemCountersState;
  identity: IdentitySettings;
  permissions: RolePermissionsConfig;
  users: AppUser[];
  transactions: TransactionRecord[];
  auditLogs: AuditLogEntry[];
}

export const DEFAULT_IDENTITY_SETTINGS: IdentitySettings = {
  entityName: 'الإدارة العامة للمعاملات والخدمات',
  systemTitle: 'نظام تسجيل ومتابعة معاملات الموظفين',
  designerOrSupervisorName: 'إدارة تقنية المعلومات والتحول الرقمي',
  logoDataUrl: '',
  officials: [
    { id: 'off-1', name: 'مدير الإدارة المختص', title: 'مدير عام الإدارة' },
    { id: 'off-2', name: 'مشرف المتابعة والتدقيق', title: 'رئيس قسم المتابعة' },
  ],
  trackNavigationAudit: false,
  reportTemplate: {
    comprehensiveTitle: 'التقرير الشامل لمعاملات الموظفين',
    comprehensiveSubtitle: 'بيان تفصيلي للمعاملات المسجلة خلال الفترة المحددة',
    performanceTitle: 'التقرير المبسط ومؤشر أداء الموظفين',
    performanceSubtitle: 'ملخص إجمالي المعاملات وعدد مرات التسجيل لكل موظف',
    footerNote: 'صدر هذا التقرير آلياً من نظام تسجيل ومتابعة معاملات الموظفين',
    showNotesInComprehensive: true,
    showSignatureBlock: true,
  },
  pageLayouts: {},
  updatedAt: new Date(0).toISOString(),
};

export const DEFAULT_ROLE_PERMISSIONS: RolePermissionsConfig = {
  supervisorPages: [
    'new-transaction',
    'my-report',
    'my-stats',
    'all-report',
    'performance-report',
    'general-stats',
  ],
  supervisorCanViewAll: true,
  employeePages: ['new-transaction', 'my-report', 'my-stats'],
  updatedAt: new Date(0).toISOString(),
};
