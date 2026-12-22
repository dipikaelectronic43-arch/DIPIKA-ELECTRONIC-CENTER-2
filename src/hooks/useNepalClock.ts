import { useEffect, useState } from 'react';
import { getNepalNow, NepalNow } from '../lib/nepaliCalendar';

/**
 * Automatically detects and updates Nepal Standard Time (Asia/Kathmandu UTC+05:45)
 * AD & BS dates on mount, window focus/resume, visibility change, and Nepal midnight.
 */
export function useNepalClock(): NepalNow {
  const [now, setNow] = useState<NepalNow>(() => getNepalNow());

  useEffect(() => {
    const refresh = () => setNow(getNepalNow());
    const midnightTimer = setTimeout(refresh, now.msUntilNepalMidnight);
    const minuteInterval = setInterval(refresh, 60_000);

    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      clearTimeout(midnightTimer);
      clearInterval(minuteInterval);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [now.adIso, now.msUntilNepalMidnight]);

  return now;
}
