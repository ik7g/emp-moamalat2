import type {
  PageId,
  PerformanceSummaryRow,
  RolePermissionsConfig,
  TransactionRecord,
  UserRole,
} from '../types/models.ts';

const ARABIC_DAYS = [
  'الأحد',
  'الإثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
  'الجمعة',
  'السبت',
] as const;

export const EMPLOYEE_ALLOWED_PAGES: ReadonlyArray<PageId> = [
  'new-transaction',
  'my-report',
  'my-stats',
];

export const SUPERVISOR_FORBIDDEN_PAGES: ReadonlyArray<PageId> = [
  'users-admin',
  'permissions-admin',
  'identity-settings',
  'audit-log',
  'archive-backup',
];

/**
 * Strips HTML tags, dangerous URI schemes, inline event handlers, and control chars
 * to prevent XSS injection while preserving Arabic/English prose and numbers.
 */
export function sanitizeText(input: unknown, maxLength = 500): string {
  if (typeof input !== 'string') return '';
  let cleaned = input
    // Remove script/style blocks completely
    .replace(/<\s*(script|style|iframe|object|embed)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    // Strip all remaining HTML tags
    .replace(/<[^>]*>/g, '')
    // Neutralize javascript:/vbscript:/data: URIs
    .replace(/\b(?:javascript|vbscript|data)\s*:/gi, '')
    // Remove inline event attributes like onclick=
    .replace(/\bon[a-z]+\s*=/gi, '')
    // Remove control chars except newlines/tabs
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();

  if (cleaned.length > maxLength) {
    cleaned = cleaned.slice(0, maxLength).trim();
  }
  return cleaned;
}

export function validateDualName(input: unknown): {
  valid: boolean;
  sanitized: string;
  error?: string;
} {
  if (typeof input !== 'string') {
    return { valid: false, sanitized: '', error: 'يرجى إدخال الاسم الثنائي بشكل صحيح.' };
  }
  if (/<[^>]+>|javascript:/i.test(input)) {
    return { valid: false, sanitized: '', error: 'الاسم يحتوي على رموز غير مسموح بها.' };
  }
  const normalized = sanitizeText(input, 100).replace(/\s+/g, ' ').trim();
  if (normalized.length < 3) {
    return { valid: false, sanitized: normalized, error: 'الاسم الثنائي قصير جداً.' };
  }
  const words = normalized.split(' ').filter((w) => w.length >= 2);
  if (words.length < 2) {
    return {
      valid: false,
      sanitized: normalized,
      error: 'يجب إدخال الاسم الثنائي (الاسم الأول واسم الأب أو العائلة - كلمتين على الأقل).',
    };
  }
  if (!/^[\p{L}\s'\-\.]+$/u.test(normalized)) {
    return {
      valid: false,
      sanitized: normalized,
      error: 'يجب أن يحتوي الاسم الثنائي على حروف فقط بدون أرقام أو رموز.',
    };
  }
  return { valid: true, sanitized: normalized };
}

export function validatePassword(password: unknown): { valid: boolean; error?: string } {
  if (typeof password !== 'string') {
    return { valid: false, error: 'يرجى إدخال كلمة المرور.' };
  }
  if (password.length < 8) {
    return { valid: false, error: 'كلمة المرور يجب أن تتكون من 8 أحرف على الأقل.' };
  }
  const hasLetter = /[\p{L}]/u.test(password);
  const hasDigit = /[0-9]/.test(password);
  if (!hasLetter || !hasDigit) {
    return {
      valid: false,
      error: 'كلمة المرور يجب أن تشمل حروفاً وأرقاماً معاً لتعزيز الأمان.',
    };
  }
  return { valid: true };
}

export function validateEmail(email: unknown): { valid: boolean; sanitized: string; error?: string } {
  if (typeof email !== 'string') {
    return { valid: false, sanitized: '', error: 'البريد الإلكتروني غير صالح.' };
  }
  const trimmed = email.trim().toLowerCase();
  const isValid = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed) && trimmed.length <= 160;
  if (!isValid) {
    return { valid: false, sanitized: trimmed, error: 'يرجى إدخال بريد إلكتروني صحيح.' };
  }
  return { valid: true, sanitized: trimmed };
}

export function isValidDateString(dateStr: unknown): dateStr is string {
  if (typeof dateStr !== 'string') return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function getArabicDayName(dateStr: string): string {
  if (!isValidDateString(dateStr)) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return ARABIC_DAYS[dt.getUTCDay()] ?? '';
}

export function getTodayDateString(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getCurrentMonthKey(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function validateTransactionInput(input: {
  count: unknown;
  date: unknown;
  notes: unknown;
}): {
  valid: boolean;
  count?: number;
  date?: string;
  monthKey?: string;
  dayName?: string;
  notes?: string;
  error?: string;
} {
  const parsedCount = Number(input.count);
  if (!Number.isInteger(parsedCount) || parsedCount < 1 || parsedCount > 100000) {
    return {
      valid: false,
      error: 'عدد المعاملات يجب أن يكون رقماً صحيحاً بين 1 و 100,000.',
    };
  }
  if (!isValidDateString(input.date)) {
    return {
      valid: false,
      error: 'تاريخ المعاملة غير صالح.',
    };
  }
  const dayName = getArabicDayName(input.date);
  const monthKey = input.date.slice(0, 7);
  const notes = sanitizeText(typeof input.notes === 'string' ? input.notes : '', 1000);
  return {
    valid: true,
    count: parsedCount,
    date: input.date,
    monthKey,
    dayName,
    notes,
  };
}

export function canAccessPage(
  role: UserRole,
  page: PageId,
  permissions: RolePermissionsConfig
): boolean {
  if (role === 'admin') return true;
  if (role === 'employee') {
    // Hard RBAC floor: employee can NEVER access supervisor/admin screens
    if (!EMPLOYEE_ALLOWED_PAGES.includes(page)) return false;
    return permissions.employeePages.includes(page);
  }
  if (role === 'supervisor') {
    if (SUPERVISOR_FORBIDDEN_PAGES.includes(page)) return false;
    if (
      !permissions.supervisorCanViewAll &&
      (page === 'all-report' || page === 'performance-report' || page === 'general-stats')
    ) {
      return false;
    }
    return permissions.supervisorPages.includes(page);
  }
  return false;
}

export function filterTransactionsForUser(
  transactions: TransactionRecord[],
  uid: string,
  role: UserRole,
  permissions: RolePermissionsConfig
): TransactionRecord[] {
  if (role === 'admin') return transactions;
  if (role === 'supervisor' && permissions.supervisorCanViewAll) return transactions;
  return transactions.filter((t) => t.userId === uid);
}

export function buildPerformanceSummary(
  transactions: TransactionRecord[]
): PerformanceSummaryRow[] {
  const map = new Map<
    string,
    { userId: string; employeeName: string; totalTransactions: number; submissionCount: number }
  >();

  for (const tx of transactions) {
    const existing = map.get(tx.userId);
    if (existing) {
      existing.totalTransactions += tx.count;
      existing.submissionCount += 1;
      existing.employeeName = tx.employeeName;
    } else {
      map.set(tx.userId, {
        userId: tx.userId,
        employeeName: tx.employeeName,
        totalTransactions: tx.count,
        submissionCount: 1,
      });
    }
  }

  const sorted = Array.from(map.values()).sort((a, b) => {
    if (b.totalTransactions !== a.totalTransactions) {
      return b.totalTransactions - a.totalTransactions;
    }
    return b.submissionCount - a.submissionCount;
  });

  const maxTotal = sorted.length > 0 ? sorted[0].totalTransactions : 0;

  return sorted.map((row, idx) => ({
    rank: idx + 1,
    userId: row.userId,
    employeeName: row.employeeName,
    totalTransactions: row.totalTransactions,
    submissionCount: row.submissionCount,
    isTopPerformer: maxTotal > 0 && row.totalTransactions === maxTotal,
  }));
}

/**
 * Neutralizes CSV/Excel formula injection (=, +, -, @) and wraps in UTF-8 BOM
 */
export function buildSafeCsvContent(
  headers: string[],
  rows: Array<Array<string | number>>
): string {
  const escapeCell = (value: string | number): string => {
    let str = String(value ?? '');
    if (/^[=+\-@\t\r]/.test(str)) {
      str = `'${str}`;
    }
    const escaped = str.replace(/"/g, '""');
    return `"${escaped}"`;
  };

  const lines = [
    headers.map(escapeCell).join(','),
    ...rows.map((row) => row.map(escapeCell).join(',')),
  ];
  return '\uFEFF' + lines.join('\r\n');
}

export function formatArabicMonthLabel(monthKey: string): string {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) return monthKey;
  const [y, m] = monthKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, 1));
  try {
    return new Intl.DateTimeFormat('ar-EG', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(dt);
  } catch {
    return monthKey;
  }
}

export const INACTIVITY_TIMEOUT_MS = 10 * 60 * 1000;

export function isSessionInactive(
  lastActivityMs: number,
  nowMs: number,
  timeoutMs: number = INACTIVITY_TIMEOUT_MS
): boolean {
  if (!Number.isFinite(lastActivityMs) || !Number.isFinite(nowMs)) return false;
  return nowMs - lastActivityMs >= timeoutMs;
}

export function isSessionRevokedByOtherDevice(
  serverSessionEpochIso: string | undefined,
  localSessionEpochMs: number | null
): boolean {
  if (!serverSessionEpochIso || localSessionEpochMs === null || !Number.isFinite(localSessionEpochMs)) {
    return false;
  }
  const serverMs = Date.parse(serverSessionEpochIso);
  if (!Number.isFinite(serverMs)) return false;
  // Allow 1.5s tolerance for clock/Firestore round-trip precision
  return serverMs > localSessionEpochMs + 1500;
}

export type RecentTxPeriodFilter = 'all' | 'today' | 'last7days' | 'month';
export type RecentTxSortField = 'registrationNumber' | 'date' | 'count';
export type SortDirection = 'asc' | 'desc';

function shiftDateDays(dateStr: string, deltaDays: number): string {
  if (!isValidDateString(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yr = dt.getUTCFullYear();
  const mo = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dy = String(dt.getUTCDate()).padStart(2, '0');
  return `${yr}-${mo}-${dy}`;
}

export function filterAndSortTransactions(
  transactions: TransactionRecord[],
  options: {
    search?: string;
    period?: RecentTxPeriodFilter;
    sortBy?: RecentTxSortField;
    sortDir?: SortDirection;
    todayStr?: string;
    monthKey?: string;
  } = {}
): TransactionRecord[] {
  const {
    search = '',
    period = 'all',
    sortBy = 'registrationNumber',
    sortDir = 'desc',
    todayStr = getTodayDateString(),
    monthKey = getCurrentMonthKey(),
  } = options;

  const query = search.trim().toLowerCase();
  const sevenDaysAgoStr = shiftDateDays(todayStr, -6);

  const filtered = transactions.filter((tx) => {
    if (period === 'today' && tx.date !== todayStr) return false;
    if (period === 'last7days' && (tx.date < sevenDaysAgoStr || tx.date > todayStr)) return false;
    if (period === 'month' && tx.monthKey !== monthKey) return false;

    if (!query) return true;
    const regStr = String(tx.registrationNumber);
    const hashRegStr = `#${regStr}`;
    const countStr = String(tx.count);
    const dayStr = (tx.dayName || '').toLowerCase();
    const dateStr = (tx.date || '').toLowerCase();
    const notesStr = (tx.notes || '').toLowerCase();

    return (
      regStr.includes(query) ||
      hashRegStr.includes(query) ||
      countStr.includes(query) ||
      dayStr.includes(query) ||
      dateStr.includes(query) ||
      notesStr.includes(query)
    );
  });

  const multiplier = sortDir === 'asc' ? 1 : -1;

  return [...filtered].sort((a, b) => {
    let cmp = 0;
    if (sortBy === 'count') {
      cmp = a.count - b.count;
    } else if (sortBy === 'date') {
      cmp = a.date.localeCompare(b.date);
    } else {
      cmp = a.registrationNumber - b.registrationNumber;
    }
    if (cmp === 0) {
      cmp = a.registrationNumber - b.registrationNumber;
    }
    return cmp * multiplier;
  });
}

