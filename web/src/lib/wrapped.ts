import type { ActivitySport } from '@/api/activities'
import type { Records, Volume } from '@/api/analytics'
import { localDay } from '@/lib/format/units'

type Period = Volume['periods'][number]
type Entry = Records['records'][number]['history'][number]
export type YearRecord = Entry & { effort: Records['records'][number]['effort'] }

const everestM = 8849

// wrappedYears lists the years ("2026") of yearly volume periods with
// activities, newest first.
export function wrappedYears(periods: Period[]): string[] {
  return periods
    .filter((p) => p.activities > 0)
    .map((p) => p.start.slice(0, 4))
    .toSorted()
    .toReversed()
}

// defaultYear picks the last complete year when it has activities, else the
// newest year that has, else null.
export function defaultYear(years: string[], today: string): string | null {
  const last = String(Number(today.slice(0, 4)) - 1)
  return years.includes(last) ? last : (years[0] ?? null)
}

// busiestMonth returns the monthly period with the most training time, the
// earliest on a tie; null without any.
export function busiestMonth(months: Period[]): Period | null {
  return months.reduce<Period | null>(
    (best, m) => (m.durationS > (best?.durationS ?? 0) ? m : best),
    null,
  )
}

// formatChange renders the change from previous to current as a signed whole
// percentage ("+18%", "-5%"); null without a previous value to compare with.
export function formatChange(current: number, previous: number): string | null {
  if (previous <= 0) return null
  const pct = Math.round(((current - previous) / previous) * 100)
  return `${pct > 0 ? '+' : ''}${String(pct)}%`
}

// everests renders an ascent as times up Everest with one decimal: "4.3×".
export function everests(ascentM: number): string {
  return `${(ascentM / everestM).toFixed(1)}×`
}

const runs: ActivitySport[] = ['running', 'trail_running']

// effortSports names the sports whose activities can set each record, as the
// API computes them: runs share the running records, rides set power.
const effortSports: Record<YearRecord['effort'], ActivitySport[]> = {
  fastest_1k: runs,
  fastest_5k: runs,
  fastest_10k: runs,
  fastest_half_marathon: runs,
  fastest_marathon: runs,
  longest_run: runs,
  fastest_swim_200m: ['pool_swimming'],
  fastest_swim_400m: ['pool_swimming'],
  longest_swim: ['pool_swimming', 'open_water_swimming'],
  longest_ride: ['cycling'],
  longest_hike: ['hiking'],
  power_5s: ['cycling'],
  power_1m: ['cycling'],
  power_5m: ['cycling'],
  power_20m: ['cycling'],
  power_60m: ['cycling'],
}

// recordsInYear returns, per record, the best entry set in year, judged by the
// local day where the activity happened; with sport, only records that sport
// can set.
export function recordsInYear(
  records: Records['records'],
  year: string,
  sport?: ActivitySport,
): YearRecord[] {
  return records.flatMap(({ effort, history }) => {
    if (sport && !effortSports[effort].includes(sport)) return []
    const best = history.filter((e) => localDay(e.startTime, e.utcOffsetS).startsWith(year)).at(-1)
    return best ? [{ effort, ...best }] : []
  })
}
