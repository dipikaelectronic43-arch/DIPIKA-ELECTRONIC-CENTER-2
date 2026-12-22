import React, { useState } from 'react';
import { Lock } from 'lucide-react';
import { sha256Hex } from '../../lib/utils';

interface PinLockScreenProps {
  expectedHash: string;
  businessName: string;
  onUnlock: () => void;
}

export const PinLockScreen: React.FC<PinLockScreenProps> = ({
  expectedHash,
  businessName,
  onUnlock,
}) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const h = await sha256Hex(pin);
    if (h === expectedHash) {
      setError('');
      onUnlock();
    } else {
      setError('Incorrect PIN. Please try again.');
      setPin('');
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#0B1120] p-6">
      <form
        onSubmit={handleSubmit}
        className="max-w-xs w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-7 text-center shadow-sm"
      >
        <div className="mx-auto w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 flex items-center justify-center mb-4">
          <Lock className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">{businessName}</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Enter your App PIN to unlock</p>
        <input
          type="password"
          inputMode="numeric"
          maxLength={6}
          autoFocus
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
          placeholder="••••"
          className="mt-5 w-full h-12 text-center tracking-[0.6em] font-mono text-xl rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
        />
        {error && <p className="mt-2.5 text-xs text-rose-600 dark:text-rose-400">{error}</p>}
        <button
          type="submit"
          className="mt-5 w-full h-11 rounded-xl bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800 transition-colors"
        >
          Unlock
        </button>
      </form>
    </div>
  );
};
