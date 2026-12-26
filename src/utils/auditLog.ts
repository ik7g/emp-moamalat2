import type { AuditActionType, AuditLogEntry, UserRole } from '../types/models.ts';

const DEVICE_ID_STORAGE_KEY = 'emp_moamalat_device_id_v1';

export type AuditBadgeTone = 'cyan' | 'emerald' | 'amber' | 'red' | 'indigo';

export interface AuditMetadataChip {
  key: string;
  value: string;
}

export interface ParsedAuditLogDisplay {
  formattedTimestamp: string;
  avatarInitial: string;
  roleLabel: string;
  primaryIp: string;
  ipVersionLabel: 'IPv4' | 'IPv6';
  secondaryIpv6: string | null;
  browserOsLabel: string;
  deviceId: string | null;
  deviceIdShort: string | null;
  deviceIdTag: string | null;
  isMobileDevice: boolean;
  locationLabel: string;
  actionBadgeLabel: string;
  actionTone: AuditBadgeTone;
  actionTitle: string;
  narrative: string;
  chips: AuditMetadataChip[];
}

const ARABIC_INDIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

export function toArabicIndicDigits(value: string | number): string {
  return String(value).replace(/\d/g, (d) => ARABIC_INDIC_DIGITS[Number(d)] ?? d);
}

export function formatAuditTimestampArabic(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    return isoTimestamp;
  }
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const rawHours = date.getHours();
  const period = rawHours >= 12 ? 'م' : 'ص';
  const hour12 = rawHours % 12 === 0 ? 12 : rawHours % 12;
  const hours = String(hour12).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const seconds = String(date.getSeconds()).padStart(2, '0');

  return toArabicIndicDigits(`${year}/${month}/${day} ${hours}:${minutes}:${seconds}`) + ` ${period}`;
}

export function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
    return 'dev_server_session';
  }
  try {
    const existing = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && /^dev_[a-z0-9_]{6,40}$/i.test(existing)) {
      return existing;
    }
    const part1 = Math.random().toString(36).slice(2, 10);
    const part2 = Date.now().toString(36);
    const created = `dev_${part1}_${part2}`;
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, created);
    return created;
  } catch {
    return `dev_${Date.now().toString(36)}`;
  }
}

export function parseUserAgentSummary(ua: string): string {
  if (!ua) return 'متصفح ويب';

  let browser = 'متصفح ويب';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\//i.test(ua) || /Opera/i.test(ua)) browser = 'Opera';
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome/i.test(ua)) browser = 'Safari';

  let os = 'نظام غير محدد';
  if (/iPhone/i.test(ua)) os = 'iPhone iOS';
  else if (/iPad/i.test(ua)) os = 'iPadOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Windows NT 10\.0/i.test(ua) || /Windows/i.test(ua)) os = 'Windows 10/11';
  else if (/Mac OS X/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  return `${browser} (${os})`;
}

export function getUserRoleLabel(role?: UserRole): string {
  if (role === 'admin') return 'مدير';
  if (role === 'supervisor') return 'مشرف';
  return 'موظف';
}

function getActionBadgeMeta(actionType: AuditActionType): {
  label: string;
  tone: AuditBadgeTone;
} {
  switch (actionType) {
    case 'تنقل وبحث':
      return { label: 'تنقل وتصفح', tone: 'cyan' };
    case 'تسجيل دخول':
      return { label: 'تسجيل دخول', tone: 'emerald' };
    case 'إنشاء حساب':
      return { label: 'إنشاء حساب', tone: 'emerald' };
    case 'إضافة معاملة':
      return { label: 'إضافة معاملة', tone: 'emerald' };
    case 'تعديل معاملة':
      return { label: 'تعديل معاملة', tone: 'amber' };
    case 'حذف معاملة':
      return { label: 'حذف معاملة', tone: 'red' };
    case 'تعديل مستخدم':
      return { label: 'تعديل مستخدم', tone: 'amber' };
    case 'تعديل صلاحيات':
      return { label: 'تعديل صلاحيات', tone: 'amber' };
    case 'تحديث الهوية':
      return { label: 'تحديث الهوية', tone: 'indigo' };
    case 'نسخ احتياطي':
      return { label: 'نسخ احتياطي', tone: 'indigo' };
    case 'استعادة بيانات':
      return { label: 'استعادة بيانات', tone: 'indigo' };
    default:
      return { label: String(actionType || 'حركة نظام'), tone: 'cyan' };
  }
}

function normalizeBrowserOs(raw: string): string {
  const cleaned = raw.trim();
  if (!cleaned) return 'متصفح ويب';
  if (cleaned.includes('·')) {
    const [rawBrowser, rawOs] = cleaned.split('·').map((s) => s.trim());
    const browser = rawBrowser
      .replace(/^Google\s+/i, '')
      .replace(/^Microsoft\s+/i, '')
      .replace(/^Mozilla\s+/i, '');
    const os = rawOs === 'Windows' ? 'Windows 10/11' : rawOs;
    return `${browser} (${os})`;
  }
  if (/Mozilla\/5\.0/i.test(cleaned)) {
    return parseUserAgentSummary(cleaned);
  }
  return cleaned;
}

function inferRoleFromDescription(description: string): UserRole | undefined {
  if (/المدير|مدير عام/.test(description)) return 'admin';
  if (/المشرف/.test(description)) return 'supervisor';
  if (/الموظف/.test(description)) return 'employee';
  return undefined;
}

const PAGE_ID_TO_EN_SHORT: Record<string, string> = {
  'new-transaction': 'new-transaction',
  'my-report': 'my-report',
  'my-stats': 'my-stats',
  'all-report': 'all-report',
  'performance-report': 'performance-report',
  'general-stats': 'general-stats',
  'users-admin': 'users-admin',
  'permissions-admin': 'permissions-admin',
  'identity-settings': 'identity-settings',
  'audit-log': 'logs',
  'archive-backup': 'archive-backup',
};

const PAGE_TITLE_TO_ID: Array<{ match: RegExp; pageId: string; displayTitle: string }> = [
  { match: /سجل الحركات/i, pageId: 'logs', displayTitle: 'سجل الحركات (Logs)' },
  { match: /إدخال معاملة/i, pageId: 'new-transaction', displayTitle: 'إدخال معاملة جديدة' },
  { match: /تقريري الشهري/i, pageId: 'my-report', displayTitle: 'تقريري الشهري' },
  { match: /إحصائيتي|إحصاءاتي/i, pageId: 'my-stats', displayTitle: 'إحصائيتي الشخصية' },
  { match: /التقرير الشامل/i, pageId: 'all-report', displayTitle: 'التقرير الشامل' },
  { match: /التقرير المبسط|مؤشر الأداء/i, pageId: 'performance-report', displayTitle: 'التقرير المبسط (الأداء)' },
  { match: /الإحصاءات العامة/i, pageId: 'general-stats', displayTitle: 'الإحصاءات العامة' },
  { match: /إدارة المستخدمين/i, pageId: 'users-admin', displayTitle: 'إدارة المستخدمين' },
  { match: /إدارة الصلاحيات/i, pageId: 'permissions-admin', displayTitle: 'إدارة الصلاحيات' },
  { match: /الهوية والشعار/i, pageId: 'identity-settings', displayTitle: 'الهوية والشعار والإدارة' },
  { match: /الأرشيف والنسخ/i, pageId: 'archive-backup', displayTitle: 'الأرشيف والنسخ الاحتياطي' },
];

export function parseAuditLogDisplay(
  log: AuditLogEntry,
  roleByUserId?: Record<string, UserRole>
): ParsedAuditLogDisplay {
  const formattedTimestamp = formatAuditTimestampArabic(log.timestamp);
  const nameTrimmed = (log.employeeName || 'مستخدم').trim();
  const avatarInitial = nameTrimmed.charAt(0) || 'م';

  const resolvedRole =
    log.userRole ??
    (roleByUserId ? roleByUserId[log.userId] : undefined) ??
    inferRoleFromDescription(log.description);
  const roleLabel = getUserRoleLabel(resolvedRole);

  // Device & browser parsing
  let browserOsPart = log.deviceBrowser || '';
  let parsedDeviceId = log.deviceId?.trim() || null;

  const devMarkerIdx = browserOsPart.indexOf('| معرف الجهاز:');
  if (devMarkerIdx !== -1) {
    const idTail = browserOsPart.slice(devMarkerIdx + '| معرف الجهاز:'.length).trim();
    if (!parsedDeviceId && idTail) {
      parsedDeviceId = idTail;
    }
    browserOsPart = browserOsPart.slice(0, devMarkerIdx).trim();
  }

  const browserOsLabel = normalizeBrowserOs(browserOsPart);
  const isMobileDevice = /iPhone|iPad|Android/i.test(browserOsLabel);

  const deviceIdShort = parsedDeviceId
    ? parsedDeviceId.length > 10
      ? `${parsedDeviceId.slice(0, 8)}...`
      : parsedDeviceId
    : null;
  const deviceIdTag = parsedDeviceId
    ? parsedDeviceId.includes('_')
      ? parsedDeviceId.split('_').slice(0, 2).join('_')
      : parsedDeviceId.slice(0, 12)
    : null;

  // IP formatting
  const cleanIpv4 = (log.ipv4 || '').trim();
  const cleanIpv6 = (log.ipv6 || '').trim();
  const hasIpv4 = Boolean(cleanIpv4 && cleanIpv4 !== 'غير متوفر');
  const hasIpv6 = Boolean(cleanIpv6 && cleanIpv6 !== 'غير متوفر');
  const primaryIp = hasIpv4 ? cleanIpv4 : hasIpv6 ? cleanIpv6 : 'غير متوفر';
  const ipVersionLabel: 'IPv4' | 'IPv6' = hasIpv4 || !hasIpv6 ? 'IPv4' : 'IPv6';
  const secondaryIpv6 = hasIpv4 && hasIpv6 && cleanIpv6 !== '::1' ? cleanIpv6 : null;

  // Location formatting
  const rawLocation = (log.location || '').trim();
  const locationLabel =
    !rawLocation || rawLocation === 'شبكة محلية / غير محدد' ? 'غير محدد' : rawLocation;

  // Action badge
  const badge = getActionBadgeMeta(log.actionType);

  // Action title, narrative & chips
  let actionTitle = (log.actionTitle || '').trim();
  let narrative = (log.description || '').trim();
  const chips: AuditMetadataChip[] = [];

  if (log.metadata) {
    for (const [k, v] of Object.entries(log.metadata)) {
      if (v) chips.push({ key: k, value: v });
    }
  }

  if (!actionTitle || chips.length === 0) {
    if (log.actionType === 'تنقل وبحث') {
      const explicitParen = narrative.match(/\(([a-z-]+)\)\s*$/);
      const explicitQuote = narrative.match(/صفحة\s+"([^"]+)"/);
      const matchedPage = PAGE_TITLE_TO_ID.find((p) => p.match.test(narrative));

      const rawPageId = explicitParen?.[1] || '';
      const targetPage =
        (rawPageId ? PAGE_ID_TO_EN_SHORT[rawPageId] || rawPageId : '') ||
        matchedPage?.pageId ||
        'workspace';
      const pageTitle =
        matchedPage?.displayTitle || explicitQuote?.[1] || 'صفحة النظام';

      if (!actionTitle) {
        actionTitle = `الانتقال إلى صفحة ${pageTitle}`;
      }
      if (!narrative.startsWith('قام المستخدم')) {
        narrative = `قام المستخدم (${nameTrimmed}) بالانتقال إلى صفحة ${pageTitle}`;
      }
      if (chips.length === 0) {
        chips.push({ key: 'targetPage', value: targetPage });
        chips.push({ key: 'pageTitle', value: pageTitle });
      }
    } else if (log.actionType === 'إضافة معاملة') {
      const regMatch = narrative.match(/رقم قيد\s+(\d+)/);
      const countMatch = narrative.match(/بعدد\s+(\d+)/);
      if (!actionTitle) {
        actionTitle = regMatch
          ? `إضافة معاملة جديدة #${regMatch[1]}`
          : 'إضافة معاملة جديدة';
      }
      if (chips.length === 0) {
        if (regMatch) chips.push({ key: 'regNumber', value: `#${regMatch[1]}` });
        if (countMatch) chips.push({ key: 'count', value: countMatch[1] });
      }
    } else if (log.actionType === 'تعديل معاملة') {
      const regMatch = narrative.match(/رقم قيد\s+(\d+)/);
      if (!actionTitle) {
        actionTitle = regMatch
          ? `تعديل المعاملة رقم #${regMatch[1]}`
          : 'تعديل معاملة';
      }
      if (chips.length === 0 && regMatch) {
        chips.push({ key: 'regNumber', value: `#${regMatch[1]}` });
      }
    } else if (log.actionType === 'حذف معاملة') {
      const regMatch = narrative.match(/رقم قيد\s+(\d+)/);
      if (!actionTitle) {
        actionTitle = regMatch
          ? `حذف المعاملة رقم #${regMatch[1]}`
          : 'حذف معاملة';
      }
      if (chips.length === 0 && regMatch) {
        chips.push({ key: 'regNumber', value: `#${regMatch[1]}` });
      }
    } else if (log.actionType === 'تسجيل دخول') {
      const isRevokeOther = /الأجهزة الأخرى/.test(narrative);
      const isGoogle = /Google/i.test(narrative);
      if (!actionTitle) {
        actionTitle = isRevokeOther
          ? 'إنهاء الجلسات على الأجهزة الأخرى'
          : isGoogle
            ? 'تسجيل الدخول عبر Google'
            : 'تسجيل الدخول إلى النظام';
      }
      if (chips.length === 0) {
        chips.push({
          key: 'authMethod',
          value: isRevokeOther ? 'revoke-other-sessions' : isGoogle ? 'google-oauth' : 'email-password',
        });
      }
    } else if (log.actionType === 'إنشاء حساب') {
      const isAdminInit = /أول حساب مدير/.test(narrative);
      if (!actionTitle) {
        actionTitle = isAdminInit ? 'تسجيل حساب المدير العام الأول' : 'إنشاء حساب مستخدم جديد';
      }
      if (chips.length === 0) {
        chips.push({ key: 'role', value: isAdminInit ? 'admin' : 'employee' });
      }
    } else if (log.actionType === 'تعديل مستخدم') {
      const targetMatch = narrative.match(/\(([^)]+)\)/);
      if (!actionTitle) actionTitle = 'تحديث بيانات المستخدم';
      if (chips.length === 0 && targetMatch) {
        chips.push({ key: 'targetUser', value: targetMatch[1] });
      }
    } else if (log.actionType === 'تعديل صلاحيات') {
      if (!actionTitle) actionTitle = 'تحديث مصفوفة الصلاحيات';
      if (chips.length === 0) chips.push({ key: 'scope', value: 'permissions' });
    } else if (log.actionType === 'تحديث الهوية') {
      if (!actionTitle) actionTitle = 'تحديث الهوية وهياكل الصفحات';
      if (chips.length === 0) chips.push({ key: 'scope', value: 'identity-layout' });
    } else if (log.actionType === 'نسخ احتياطي') {
      const txMatch = narrative.match(/\((\d+)\s+معاملة\)/);
      if (!actionTitle) actionTitle = 'تصدير نسخة احتياطية كاملة';
      if (chips.length === 0 && txMatch) {
        chips.push({ key: 'transactions', value: txMatch[1] });
      }
    } else if (log.actionType === 'استعادة بيانات') {
      if (!actionTitle) actionTitle = 'استعادة نسخة احتياطية للنظام';
      if (chips.length === 0) chips.push({ key: 'scope', value: 'full-restore' });
    } else if (!actionTitle) {
      actionTitle = badge.label;
    }
  }

  if (parsedDeviceId && !chips.some((c) => c.key === 'deviceId')) {
    chips.push({ key: 'deviceId', value: parsedDeviceId });
  }

  return {
    formattedTimestamp,
    avatarInitial,
    roleLabel,
    primaryIp,
    ipVersionLabel,
    secondaryIpv6,
    browserOsLabel,
    deviceId: parsedDeviceId,
    deviceIdShort,
    deviceIdTag,
    isMobileDevice,
    locationLabel,
    actionBadgeLabel: badge.label,
    actionTone: badge.tone,
    actionTitle,
    narrative,
    chips,
  };
}
