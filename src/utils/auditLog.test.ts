import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatAuditTimestampArabic,
  parseAuditLogDisplay,
  parseUserAgentSummary,
} from './auditLog';
import type { AuditLogEntry } from '../types/models';

test('parseUserAgentSummary formats browser and Windows 10/11 cleanly', () => {
  const ua =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
  assert.equal(parseUserAgentSummary(ua), 'Chrome (Windows 10/11)');
});

test('formatAuditTimestampArabic formats date and time with Arabic-Indic digits and period', () => {
  const formatted = formatAuditTimestampArabic('2026-12-26T05:20:09');
  assert.equal(formatted, '٢٠٢٦/١٢/٢٦ ٠٥:٢٠:٠٩ ص');
});

test('parseAuditLogDisplay enriches navigation logs with role, deviceId, IPv4 badge, actionTitle, and chips', () => {
  const entry: AuditLogEntry = {
    id: 'log-1',
    userId: 'u-admin',
    employeeName: 'م. عبدالرحمن الحنشلي ( مهندس )',
    actionType: 'تنقل وبحث',
    description: 'انتقل م. عبدالرحمن الحنشلي ( مهندس ) إلى صفحة "سجل الحركات التفصيلي"',
    timestamp: '2026-12-26T05:20:09',
    deviceBrowser: 'Chrome (Windows 10/11) | معرف الجهاز: dev_flicn6or_mw2o0g22',
    ipv4: '31.166.79.190',
    ipv6: 'غير متوفر',
    location: 'شبكة محلية / غير محدد',
  };

  const parsed = parseAuditLogDisplay(entry, { 'u-admin': 'admin' });
  assert.equal(parsed.avatarInitial, 'م');
  assert.equal(parsed.roleLabel, 'مدير');
  assert.equal(parsed.primaryIp, '31.166.79.190');
  assert.equal(parsed.ipVersionLabel, 'IPv4');
  assert.equal(parsed.browserOsLabel, 'Chrome (Windows 10/11)');
  assert.equal(parsed.deviceId, 'dev_flicn6or_mw2o0g22');
  assert.equal(parsed.deviceIdShort, 'dev_flic...');
  assert.equal(parsed.deviceIdTag, 'dev_flicn6or');
  assert.equal(parsed.locationLabel, 'غير محدد');
  assert.equal(parsed.actionBadgeLabel, 'تنقل وتصفح');
  assert.equal(parsed.actionTone, 'cyan');
  assert.equal(parsed.actionTitle, 'الانتقال إلى صفحة سجل الحركات (Logs)');
  assert.deepEqual(parsed.chips, [
    { key: 'targetPage', value: 'logs' },
    { key: 'pageTitle', value: 'سجل الحركات (Logs)' },
    { key: 'deviceId', value: 'dev_flicn6or_mw2o0g22' },
  ]);
});

test('parseAuditLogDisplay handles legacy transaction entries cleanly', () => {
  const entry: AuditLogEntry = {
    id: 'log-2',
    userId: 'u-emp',
    employeeName: 'محمد علي',
    actionType: 'إضافة معاملة',
    description: 'قام الموظف محمد علي بإضافة معاملة رقم قيد 14 بعدد 5 معاملة',
    timestamp: '2026-12-26T14:05:00',
    deviceBrowser: 'Google Chrome · Windows',
    ipv4: '127.0.0.1',
    ipv6: '::1',
    location: 'الرياض، SA',
  };

  const parsed = parseAuditLogDisplay(entry);
  assert.equal(parsed.roleLabel, 'موظف');
  assert.equal(parsed.browserOsLabel, 'Chrome (Windows 10/11)');
  assert.equal(parsed.secondaryIpv6, null);
  assert.equal(parsed.locationLabel, 'الرياض، SA');
  assert.equal(parsed.actionBadgeLabel, 'إضافة معاملة');
  assert.equal(parsed.actionTitle, 'إضافة معاملة جديدة #14');
  assert.deepEqual(parsed.chips, [
    { key: 'regNumber', value: '#14' },
    { key: 'count', value: '5' },
  ]);
});
