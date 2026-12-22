import React, { useState } from 'react';
import { BookOpen, Calendar, Cloud, Download, FileText, ShieldCheck, Smartphone } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`inline-flex items-center gap-2 rounded-xl bg-blue-700 text-white font-semibold hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 ${
          compact ? 'px-3 py-1.5 text-xs' : 'px-4 py-2.5 text-sm'
        }`}
      >
        <Download className="w-4 h-4" />
        Install App
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 ${
            compact ? 'px-3 py-1.5 text-xs' : 'px-4 py-2 text-sm'
          }`}
        >
          <Smartphone className="w-4 h-4" />
          Install on iOS
        </button>
        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" onClick={() => setShowIOSGuide(false)}>
            <div className="max-w-sm w-full bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200 dark:border-slate-800" onClick={(e) => e.stopPropagation()}>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Install on iPhone / iPad</h3>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                1. Tap the <strong>Share</strong> button in Safari.<br />
                2. Scroll down and select <strong>Add to Home Screen</strong>.<br />
                3. Open DipikaBiz directly from your Home Screen with offline support.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full py-2.5 rounded-xl bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

interface AuthScreenProps {
  onSignIn: () => Promise<void>;
  isSigningIn: boolean;
  error: string | null;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onSignIn, isSigningIn, error }) => {
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] flex flex-col justify-center items-center p-4 sm:p-8">
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl overflow-hidden shadow-sm">
        {/* Left Brand Panel */}
        <div className="lg:col-span-7 p-8 sm:p-10 bg-blue-700 text-white flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-2.5 mb-8">
              <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center">
                <BookOpen className="w-5 h-5 text-white" />
              </div>
              <span className="text-lg font-bold tracking-tight">Dipika Electronic Center</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-bold leading-tight tracking-tight text-balance">
              My Business Manager
            </h1>
            <p className="mt-3 text-blue-100 text-sm sm:text-base leading-relaxed max-w-lg">
              Private import, export, inventory, accounting, and customer billing workspace built for daily business operations in Nepal.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-2 gap-4 text-xs sm:text-sm text-blue-50">
            <div className="flex items-start gap-2.5">
              <Cloud className="w-4 h-4 mt-0.5 shrink-0 text-blue-200" />
              <span>Multi-device live sync across Android, iPhone & desktop</span>
            </div>
            <div className="flex items-start gap-2.5">
              <Calendar className="w-4 h-4 mt-0.5 shrink-0 text-blue-200" />
              <span>Automatic offline AD & Bikram Sambat (BS) calendar</span>
            </div>
            <div className="flex items-start gap-2.5">
              <FileText className="w-4 h-4 mt-0.5 shrink-0 text-blue-200" />
              <span>PAN & VAT PDF invoices with direct WhatsApp & native share</span>
            </div>
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 mt-0.5 shrink-0 text-blue-200" />
              <span>Owner-only access with weighted-average accounting</span>
            </div>
          </div>
        </div>

        {/* Right Sign-In Panel */}
        <div className="lg:col-span-5 p-8 sm:p-10 flex flex-col justify-center">
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">Sign in to your business</h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Use the same Google account on your Android phone, iPhone, and computer to share one centralized database.
          </p>

          <button
            type="button"
            onClick={onSignIn}
            disabled={isSigningIn}
            className="mt-7 w-full h-12 px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-900 dark:text-white text-sm font-semibold flex items-center justify-center gap-3 transition-colors disabled:opacity-60 cursor-pointer"
          >
            <svg className="w-5 h-5 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
              <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
              <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
              <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
              <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
            </svg>
            <span>{isSigningIn ? 'Signing in...' : 'Sign in with Google'}</span>
          </button>

          {error && (
            <div className="mt-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          <div className="mt-6 pt-6 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>Currency: NPR · Asia/Kathmandu</span>
            <PWAInstallButton compact />
          </div>
        </div>
      </div>
    </div>
  );
};
