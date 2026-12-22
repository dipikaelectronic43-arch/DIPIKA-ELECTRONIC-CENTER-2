/**
 * Offline Bikram Sambat (BS) <-> Gregorian (AD) Calendar Engine
 * Timezone: Asia/Kathmandu (UTC+05:45)
 * Verified epoch: 2000-01-01 BS = 1943-04-14 AD
 * Coverage: 2000 BS through 2090 BS (1943 AD - 2034 AD)
 */

export const BS_MONTHS = [
  'Baisakh',
  'Jestha',
  'Ashadh',
  'Shrawan',
  'Bhadra',
  'Ashwin',
  'Kartik',
  'Mangsir',
  'Poush',
  'Magh',
  'Falgun',
  'Chaitra',
] as const;

export const AD_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
export const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

// Verified days in each BS month from 2000 BS to 2090 BS
const BS_MONTH_DAYS: Record<number, number[]> = {
  2000: [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  2001: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2002: [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  2003: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  2004: [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  2005: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2006: [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  2007: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  2008: [31, 31, 31, 32, 31, 31, 29, 30, 30, 29, 29, 31],
  2009: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2010: [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  2011: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  2012: [31, 31, 31, 32, 31, 31, 29, 30, 30, 29, 30, 30],
  2013: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2014: [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  2015: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  2016: [31, 31, 31, 32, 31, 31, 29, 30, 30, 29, 30, 30],
  2017: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2018: [31, 32, 31, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  2019: [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  2020: [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30],
  2021: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2022: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30],
  2023: [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  2024: [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30],
  2025: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2026: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  2027: [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  2028: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2029: [31, 31, 32, 31, 32, 30, 30, 29, 30, 29, 30, 30],
  2030: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  2031: [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  2032: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2033: [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  2034: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  2035: [30, 32, 31, 32, 31, 31, 29, 30, 30, 29, 29, 31],
  2036: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2037: [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  2038: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  2039: [31, 31, 31, 32, 31, 31, 29, 30, 30, 29, 30, 30],
  2040: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2041: [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  2042: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  2043: [31, 31, 31, 32, 31, 31, 29, 30, 30, 29, 30, 30],
  2044: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2045: [31, 32, 31, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  2046: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  2047: [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30],
  2048: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2049: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30],
  2050: [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  2051: [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30],
  2052: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2053: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30],
  2054: [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  2055: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2056: [31, 31, 32, 31, 32, 30, 30, 29, 30, 29, 30, 30],
  2057: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  2058: [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  2059: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2060: [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  2061: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  2062: [30, 32, 31, 32, 31, 31, 29, 30, 29, 30, 29, 31],
  2063: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2064: [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  2065: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  2066: [31, 31, 31, 32, 31, 31, 29, 30, 30, 29, 29, 31],
  2067: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2068: [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  2069: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  2070: [31, 31, 31, 32, 31, 31, 29, 30, 30, 29, 30, 30],
  2071: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2072: [31, 32, 31, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  2073: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  2074: [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30],
  2075: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2076: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30],
  2077: [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  2078: [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30],
  2079: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2080: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30],
  2081: [31, 31, 32, 32, 31, 30, 30, 30, 29, 30, 30, 30],
  2082: [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30],
  2083: [31, 31, 32, 31, 31, 30, 30, 30, 29, 30, 30, 30],
  2084: [31, 31, 32, 31, 31, 30, 30, 30, 29, 30, 30, 30],
  2085: [31, 32, 31, 32, 30, 31, 30, 30, 29, 30, 30, 30],
  2086: [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30],
  2087: [31, 31, 32, 31, 31, 31, 30, 30, 29, 30, 30, 30],
  2088: [30, 31, 32, 32, 30, 31, 30, 30, 29, 30, 30, 30],
  2089: [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30],
  2090: [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30],
};

// Fixed Nepal public holidays (BS Month-Day & AD Month-Day)
export const NEPAL_BS_HOLIDAYS: Record<string, string> = {
  '01-01': 'Nepali New Year (Nawa Barsha)',
  '01-11': 'Loktantra Diwas (Democracy Day)',
  '02-15': 'Ganatantra Diwas (Republic Day)',
  '06-03': 'Sambidhan Diwas (Constitution Day)',
  '10-01': 'Maghe Sankranti',
  '11-07': 'Prajatantra Diwas (National Democracy Day)',
};

export const NEPAL_AD_HOLIDAYS: Record<string, string> = {
  '01-01': 'English New Year',
  '03-08': 'International Women’s Day',
  '05-01': 'International Labour Day',
  '12-25': 'Christmas Day',
};

const REF_AD_UTC = Date.UTC(1943, 3, 14); // 1943-04-14 = 2000-01-01 BS
const DAY_MS = 86_400_000;

export interface BsDate {
  year: number;
  month: number; // 1..12
  day: number; // 1..32
  weekday: number; // 0..6 (Sun..Sat)
}

export interface NepalNow {
  adIso: string; // YYYY-MM-DD
  bsIso: string; // YYYY-MM-DD
  bs: BsDate;
  adDisplay: string;
  bsDisplay: string;
  weekday: string;
  timeStr: string;
  msUntilNepalMidnight: number;
}

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function getBsMonthDays(year: number, month: number): number {
  const row = BS_MONTH_DAYS[year];
  if (!row || month < 1 || month > 12) return 30;
  return row[month - 1];
}

export function formatBsDate(bs: BsDate): string {
  return `${bs.year}-${pad2(bs.month)}-${pad2(bs.day)}`;
}

export function formatBsReadable(bsIso: string): string {
  const [y, m, d] = bsIso.split('-').map(Number);
  if (!y || !m || !d) return bsIso;
  const monthName = BS_MONTHS[m - 1] ?? `M${m}`;
  return `${d} ${monthName} ${y} BS`;
}

export function formatAdReadable(adIso: string): string {
  const [y, m, d] = adIso.split('-').map(Number);
  if (!y || !m || !d) return adIso;
  const monthName = AD_MONTHS[m - 1] ?? `M${m}`;
  return `${d} ${monthName} ${y} AD`;
}

export function adToBs(adIso: string): BsDate {
  const [y, m, d] = adIso.split('-').map(Number);
  if (!y || !m || !d) {
    return { year: 2083, month: 1, day: 1, weekday: 0 };
  }
  const targetUtc = Date.UTC(y, m - 1, d);
  let diffDays = Math.floor((targetUtc - REF_AD_UTC) / DAY_MS);
  const weekday = new Date(targetUtc).getUTCDay();

  if (diffDays < 0) {
    return { year: 2000, month: 1, day: 1, weekday };
  }

  let bsYear = 2000;
  let bsMonth = 1;
  let bsDay = 1;

  while (bsYear <= 2090) {
    const yearDays = BS_MONTH_DAYS[bsYear];
    if (!yearDays) break;
    const totalYearDays = yearDays.reduce((s, v) => s + v, 0);
    if (diffDays >= totalYearDays) {
      diffDays -= totalYearDays;
      bsYear++;
    } else {
      for (let i = 0; i < 12; i++) {
        if (diffDays >= yearDays[i]) {
          diffDays -= yearDays[i];
          bsMonth++;
        } else {
          bsDay = diffDays + 1;
          return { year: bsYear, month: bsMonth, day: bsDay, weekday };
        }
      }
      break;
    }
  }
  return { year: bsYear, month: bsMonth, day: bsDay, weekday };
}

export function bsToAd(bsYear: number, bsMonth: number, bsDay: number): string {
  if (bsYear < 2000 || bsYear > 2090) return getNepalNow().adIso;
  let totalDays = 0;
  for (let y = 2000; y < bsYear; y++) {
    const row = BS_MONTH_DAYS[y];
    if (row) totalDays += row.reduce((s, v) => s + v, 0);
  }
  const row = BS_MONTH_DAYS[bsYear];
  if (row) {
    for (let m = 0; m < bsMonth - 1; m++) {
      totalDays += row[m];
    }
  }
  totalDays += bsDay - 1;
  const dt = new Date(REF_AD_UTC + totalDays * DAY_MS);
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

export function getNepalNow(): NepalNow {
  const now = new Date();
  // Asia/Kathmandu is fixed UTC+05:45 (345 minutes), no DST
  const nstMs = now.getTime() + 345 * 60_000;
  const nst = new Date(nstMs);
  const y = nst.getUTCFullYear();
  const m = nst.getUTCMonth() + 1;
  const d = nst.getUTCDate();
  const hh = nst.getUTCHours();
  const mm = nst.getUTCMinutes();
  const adIso = `${y}-${pad2(m)}-${pad2(d)}`;
  const bs = adToBs(adIso);
  const bsIso = formatBsDate(bs);
  const nextMidnightNst = Date.UTC(y, m - 1, d + 1, 0, 0, 5);
  const msUntilNepalMidnight = Math.max(1000, nextMidnightNst - nstMs);

  const period = hh >= 12 ? 'PM' : 'AM';
  const h12 = hh % 12 || 12;

  return {
    adIso,
    bsIso,
    bs,
    adDisplay: formatAdReadable(adIso),
    bsDisplay: formatBsReadable(bsIso),
    weekday: WEEKDAYS[nst.getUTCDay()],
    timeStr: `${h12}:${pad2(mm)} ${period} NST`,
    msUntilNepalMidnight,
  };
}

export function getHolidayLabel(adIso: string, bsIso: string): string | null {
  const bsKey = bsIso.slice(5);
  if (NEPAL_BS_HOLIDAYS[bsKey]) return NEPAL_BS_HOLIDAYS[bsKey];
  const adKey = adIso.slice(5);
  if (NEPAL_AD_HOLIDAYS[adKey]) return NEPAL_AD_HOLIDAYS[adKey];
  return null;
}

export function getFiscalYearBs(bs: BsDate): string {
  // Nepal Fiscal Year runs Shrawan 1 (month 4) to Ashadh end (month 3)
  if (bs.month >= 4) {
    return `${bs.year}/${String(bs.year + 1).slice(-2)}`;
  }
  return `${bs.year - 1}/${String(bs.year).slice(-2)}`;
}
