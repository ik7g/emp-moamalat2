import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="btn-accent inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer"
        aria-label="تثبيت التطبيق على الشاشة الرئيسية"
      >
        <Download className="h-4 w-4 shrink-0" />
        <span className="hidden sm:inline">تثبيت التطبيق</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-[var(--surface-hover)] transition-all whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer shadow-xs"
        aria-label="إضافة للشاشة الرئيسية"
        title="إضافة التطبيق للشاشة الرئيسية"
      >
        <Smartphone className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
        <span className="hidden lg:inline">تثبيت على الجوال</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
        >
          <div className="enterprise-card w-full max-w-md rounded-2xl p-6 shadow-2xl">
            <div className="flex items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-3">
              <h3 id="pwa-guide-title" className="font-display text-lg font-bold text-slate-900 dark:text-white">
                تثبيت التطبيق على الشاشة الرئيسية
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[40px] min-w-[40px] flex items-center justify-center"
                aria-label="إغلاق نافذة التثبيت"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {isIOS ? (
                <>
                  <p>لتثبيت التطبيق على جهاز آيفون أو آيباد:</p>
                  <ol className="list-decimal list-inside space-y-1.5">
                    <li>اضغط على زر <strong>المشاركة (Share)</strong> في شريط متصفح Safari.</li>
                    <li>مرر للأسفل واختر <strong>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong>.</li>
                    <li>اضغط <strong>إضافة</strong> ليظهر التطبيق بشعار الجهة كتطبيق مستقل.</li>
                  </ol>
                </>
              ) : (
                <>
                  <p>يمكنك تثبيت النظام كتطبيق مستقل (PWA) يعمل بسلاسة دون شريط المتصفح:</p>
                  <ol className="list-decimal list-inside space-y-1.5">
                    <li>افتح قائمة المتصفح (النقاط الثلاث أعلى الشاشة).</li>
                    <li>اختر <strong>تثبيت التطبيق (Install App)</strong> أو <strong>الإضافة إلى الشاشة الرئيسية</strong>.</li>
                  </ol>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="btn-accent mt-5 w-full py-2.5 text-sm font-semibold cursor-pointer"
            >
              فهمت ذلك
            </button>
          </div>
        </div>
      )}
    </>
  );
};
