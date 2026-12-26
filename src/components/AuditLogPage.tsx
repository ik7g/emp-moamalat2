import React, { useEffect, useMemo, useState } from 'react';
import {
  Compass,
  Database,
  Globe,
  Info,
  LogIn,
  MapPin,
  Monitor,
  Palette,
  Pencil,
  PlusCircle,
  RefreshCw,
  Search,
  Shield,
  Smartphone,
  Trash2,
  UserCog,
  UserPlus,
} from 'lucide-react';
import { fetchAllUsers, fetchAuditLogs } from '../services/dataStore.ts';
import type { AppUser, AuditActionType, AuditLogEntry, UserRole } from '../types/models.ts';
import { parseAuditLogDisplay, type AuditBadgeTone } from '../utils/auditLog.ts';

interface AuditLogPageProps {
  currentUser: AppUser;
  trackNavigationAudit: boolean;
  hideHeader?: boolean;
}

const BADGE_TONE_CLASSES: Record<AuditBadgeTone, string> = {
  cyan: 'border-cyan-300/90 bg-cyan-50/80 text-cyan-800 dark:border-cyan-700/70 dark:bg-cyan-950/50 dark:text-cyan-200',
  emerald:
    'border-emerald-300/90 bg-emerald-50/80 text-emerald-800 dark:border-emerald-700/70 dark:bg-emerald-950/50 dark:text-emerald-200',
  amber:
    'border-amber-300/90 bg-amber-50/80 text-amber-800 dark:border-amber-700/70 dark:bg-amber-950/50 dark:text-amber-200',
  red: 'border-red-300/90 bg-red-50/80 text-red-700 dark:border-red-700/70 dark:bg-red-950/50 dark:text-red-200',
  indigo:
    'border-indigo-300/90 bg-indigo-50/80 text-indigo-800 dark:border-indigo-700/70 dark:bg-indigo-950/50 dark:text-indigo-200',
};

function ActionBadgeIcon({ actionType }: { actionType: AuditActionType }) {
  const cls = 'h-3.5 w-3.5 shrink-0';
  switch (actionType) {
    case 'تنقل وبحث':
      return <Compass className={cls} />;
    case 'تسجيل دخول':
      return <LogIn className={cls} />;
    case 'إنشاء حساب':
      return <UserPlus className={cls} />;
    case 'إضافة معاملة':
      return <PlusCircle className={cls} />;
    case 'تعديل معاملة':
      return <Pencil className={cls} />;
    case 'حذف معاملة':
      return <Trash2 className={cls} />;
    case 'تعديل مستخدم':
      return <UserCog className={cls} />;
    case 'تعديل صلاحيات':
      return <Shield className={cls} />;
    case 'تحديث الهوية':
      return <Palette className={cls} />;
    case 'نسخ احتياطي':
    case 'استعادة بيانات':
      return <Database className={cls} />;
    default:
      return <Info className={cls} />;
  }
}

export const AuditLogPage: React.FC<AuditLogPageProps> = ({
  currentUser,
  trackNavigationAudit,
  hideHeader = false,
}) => {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [roleByUserId, setRoleByUserId] = useState<Record<string, UserRole>>({});
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [actionFilter, setActionFilter] = useState('ALL');

  const loadLogs = async () => {
    setLoading(true);
    try {
      const [list, usersList] = await Promise.all([
        fetchAuditLogs(currentUser),
        fetchAllUsers(currentUser).catch(() => [] as AppUser[]),
      ]);
      setLogs(list);
      const roleMap: Record<string, UserRole> = {
        [currentUser.uid]: currentUser.role,
      };
      for (const u of usersList) {
        roleMap[u.uid] = u.role;
      }
      setRoleByUserId(roleMap);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadLogs();
  }, [currentUser.uid]);

  const actionTypes = useMemo(
    () => Array.from(new Set(logs.map((l) => l.actionType))),
    [logs]
  );

  const enrichedLogs = useMemo(
    () =>
      logs.map((log) => ({
        log,
        parsed: parseAuditLogDisplay(log, roleByUserId),
      })),
    [logs, roleByUserId]
  );

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return enrichedLogs.filter(({ log, parsed }) => {
      if (actionFilter !== 'ALL' && log.actionType !== actionFilter) return false;
      if (!q) return true;
      return (
        log.employeeName.toLowerCase().includes(q) ||
        parsed.roleLabel.toLowerCase().includes(q) ||
        parsed.actionTitle.toLowerCase().includes(q) ||
        parsed.narrative.toLowerCase().includes(q) ||
        parsed.browserOsLabel.toLowerCase().includes(q) ||
        (parsed.deviceId?.toLowerCase().includes(q) ?? false) ||
        log.ipv4.toLowerCase().includes(q) ||
        log.ipv6.toLowerCase().includes(q) ||
        parsed.locationLabel.toLowerCase().includes(q) ||
        parsed.chips.some(
          (c) => c.key.toLowerCase().includes(q) || c.value.toLowerCase().includes(q)
        )
      );
    });
  }, [enrichedLogs, searchTerm, actionFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        {!hideHeader ? (
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
              سجل الحركات التفصيلي (Audit Log)
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
              توثيق فوري للعمليات الحساسة · تسجيل التنقل والبحث:{' '}
              <strong className="text-slate-800 dark:text-slate-200">
                {trackNavigationAudit ? 'مفعل' : 'متوقف لترشيد الاستهلاك'}
              </strong>
            </p>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>إجمالي الحركات المعروضة:</span>
            <strong className="font-mono-tabular text-slate-800 dark:text-slate-100">
              {filtered.length}
            </strong>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="تصفية نوع الحركة"
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="enterprise-input h-10 bg-[var(--surface-bg)] px-3.5 text-xs font-semibold text-slate-800 dark:text-slate-100"
          >
            <option value="ALL">جميع الحركات</option>
            {actionTypes.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="بحث بالموظف أو IP أو معرف الجهاز..."
              className="enterprise-input h-10 w-full bg-[var(--surface-bg)] pr-9 pl-3 text-xs text-slate-900 dark:text-white"
            />
          </div>

          <button
            type="button"
            onClick={() => void loadLogs()}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] px-3.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-[var(--surface-hover)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className="h-4 w-4 text-[var(--accent-text)]" />
            <span>تحديث</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="enterprise-card rounded-2xl p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          جاري تحميل سجل الحركات...
        </div>
      ) : filtered.length === 0 ? (
        <div className="enterprise-card rounded-2xl border-dashed p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          لا توجد حركات مسجلة مطابقة للبحث.
        </div>
      ) : (
        <>
          {/* Desktop Table matching exact 6-column rich RTL Audit layout */}
          <div className="hidden lg:block enterprise-card overflow-hidden rounded-2xl">
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] font-bold text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-3.5 whitespace-nowrap">التاريخ والوقت</th>
                    <th className="px-4 py-3.5 whitespace-nowrap">الموظف / المستخدم</th>
                    <th className="px-4 py-3.5 whitespace-nowrap">الآي بي والجهاز والموقع</th>
                    <th className="px-4 py-3.5 whitespace-nowrap">نوع الحركة</th>
                    <th className="px-4 py-3.5 whitespace-nowrap">عنوان العملية</th>
                    <th className="px-4 py-3.5 whitespace-nowrap">التفاصيل الحية للحركة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {filtered.map(({ log, parsed }) => (
                    <tr
                      key={log.id}
                      className="align-middle hover:bg-[var(--surface-hover)] transition-colors"
                    >
                      {/* 1. التاريخ والوقت */}
                      <td className="px-4 py-4 text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                        {parsed.formattedTimestamp}
                      </td>

                      {/* 2. الموظف / المستخدم */}
                      <td className="px-4 py-4">
                        <div className="flex items-center gap-3 min-w-[165px]">
                          <div
                            aria-hidden="true"
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200/80 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-sm font-bold text-slate-600 dark:text-slate-200"
                          >
                            {parsed.avatarInitial}
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 dark:text-white text-xs sm:text-[13px] leading-snug">
                              {log.employeeName}
                            </p>
                            <p className="text-[11px] font-medium text-slate-400 dark:text-slate-500 mt-0.5">
                              {parsed.roleLabel}
                            </p>
                          </div>
                        </div>
                      </td>

                      {/* 3. الآي بي والجهاز والموقع */}
                      <td className="px-4 py-4">
                        <div className="space-y-1 text-[11px] min-w-[215px]">
                          <div className="flex items-center gap-1.5">
                            <Globe className="h-3.5 w-3.5 text-blue-500 dark:text-blue-400 shrink-0" />
                            <span
                              dir="ltr"
                              className="font-mono-tabular text-xs font-bold text-slate-800 dark:text-slate-100"
                            >
                              {parsed.primaryIp}
                            </span>
                            <span className="rounded border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 px-1.5 py-0.5 text-[10px] font-bold leading-none text-emerald-700 dark:text-emerald-300">
                              {parsed.ipVersionLabel}
                            </span>
                          </div>

                          {parsed.secondaryIpv6 && (
                            <div
                              dir="ltr"
                              className="font-mono-tabular text-[10px] text-slate-400 dark:text-slate-500 truncate max-w-[220px]"
                            >
                              IPv6: {parsed.secondaryIpv6}
                            </div>
                          )}

                          <div className="flex items-start gap-1.5 text-slate-700 dark:text-slate-300">
                            {parsed.isMobileDevice ? (
                              <Smartphone className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500 shrink-0 mt-0.5" />
                            ) : (
                              <Monitor className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500 shrink-0 mt-0.5" />
                            )}
                            <span className="font-semibold leading-snug">
                              {parsed.browserOsLabel}
                              {parsed.deviceIdShort ? ` | معرف الجهاز: ${parsed.deviceIdShort}` : ''}
                            </span>
                          </div>

                          {parsed.deviceIdTag && (
                            <div className="flex items-center gap-1.5 text-[10px] font-mono text-slate-400 dark:text-slate-500">
                              <span className="h-1.5 w-1.5 rounded-full bg-slate-300 dark:bg-slate-600 shrink-0" />
                              <span dir="ltr">...ID: {parsed.deviceIdTag}</span>
                            </div>
                          )}

                          <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                            <MapPin className="h-3.5 w-3.5 shrink-0" />
                            <span className="font-semibold">{parsed.locationLabel}</span>
                          </div>
                        </div>
                      </td>

                      {/* 4. نوع الحركة */}
                      <td className="px-4 py-4">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold leading-tight max-w-[120px] ${
                            BADGE_TONE_CLASSES[parsed.actionTone]
                          }`}
                        >
                          <ActionBadgeIcon actionType={log.actionType} />
                          <span>{parsed.actionBadgeLabel}</span>
                        </span>
                      </td>

                      {/* 5. عنوان العملية */}
                      <td className="px-4 py-4">
                        <div className="inline-flex items-start gap-2 max-w-[205px]">
                          <Info className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                          <span className="font-bold text-slate-800 dark:text-slate-100 text-xs sm:text-[13px] leading-snug">
                            {parsed.actionTitle}
                          </span>
                        </div>
                      </td>

                      {/* 6. التفاصيل الحية للحركة */}
                      <td className="px-4 py-4">
                        <div className="min-w-[280px] space-y-2">
                          <p className="text-xs sm:text-[13px] text-slate-700 dark:text-slate-200 leading-relaxed">
                            {parsed.narrative}
                          </p>
                          {parsed.chips.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {parsed.chips.map((chip) => (
                                <span
                                  key={`${chip.key}-${chip.value}`}
                                  dir="ltr"
                                  className="inline-flex items-center rounded-md border border-slate-200/80 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/90 px-2 py-0.5 text-[11px] font-mono text-slate-600 dark:text-slate-300"
                                >
                                  {chip.key}: {chip.value}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile & Tablet Cards */}
          <div className="lg:hidden space-y-3">
            {filtered.map(({ log, parsed }) => (
              <article
                key={log.id}
                className="enterprise-card rounded-2xl p-4 space-y-3 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      aria-hidden="true"
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200/80 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-sm font-bold text-slate-600 dark:text-slate-200"
                    >
                      {parsed.avatarInitial}
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 dark:text-white truncate">
                        {log.employeeName}
                      </p>
                      <p className="text-[11px] text-slate-400 dark:text-slate-500">
                        {parsed.roleLabel} · {parsed.formattedTimestamp}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold shrink-0 ${
                      BADGE_TONE_CLASSES[parsed.actionTone]
                    }`}
                  >
                    <ActionBadgeIcon actionType={log.actionType} />
                    <span>{parsed.actionBadgeLabel}</span>
                  </span>
                </div>

                <div className="flex items-start gap-1.5">
                  <Info className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                  <p className="font-bold text-slate-800 dark:text-slate-100">{parsed.actionTitle}</p>
                </div>

                <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                  {parsed.narrative}
                </p>

                {parsed.chips.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {parsed.chips.map((chip) => (
                      <span
                        key={`${chip.key}-${chip.value}`}
                        dir="ltr"
                        className="inline-flex items-center rounded-md border border-slate-200/80 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/90 px-2 py-0.5 text-[10px] font-mono text-slate-600 dark:text-slate-300"
                      >
                        {chip.key}: {chip.value}
                      </span>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-2.5 border-t border-[var(--border-subtle)] text-[11px] text-slate-500 dark:text-slate-400">
                  <div className="flex items-center gap-1.5">
                    <Globe className="h-3.5 w-3.5 text-blue-500 shrink-0" />
                    <span dir="ltr" className="font-mono-tabular font-semibold text-slate-700 dark:text-slate-200">
                      {parsed.primaryIp}
                    </span>
                    <span className="rounded border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 px-1 py-0.5 text-[9px] font-bold text-emerald-700 dark:text-emerald-300">
                      {parsed.ipVersionLabel}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                    <MapPin className="h-3.5 w-3.5 shrink-0" />
                    <span>{parsed.locationLabel}</span>
                  </div>
                  <div className="sm:col-span-2 flex items-center gap-1.5">
                    <Monitor className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <span>
                      {parsed.browserOsLabel}
                      {parsed.deviceIdShort ? ` | معرف الجهاز: ${parsed.deviceIdShort}` : ''}
                    </span>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </>
      )}
    </div>
  );
};
