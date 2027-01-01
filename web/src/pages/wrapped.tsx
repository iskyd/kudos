import { useState } from 'react'
import { Link } from 'react-router'
import type { ActivitySport } from '@/api/activities'
import { type Volume, useCurves, useRecords, useVolume, useVolumes } from '@/api/analytics'
import { Card, Empty, QueryStatus } from '@/components/card'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { formatPeriod, toISODay } from '@/lib/format/date'
import {
  formatActivityStart,
  formatDistance,
  formatDuration,
  formatOneDecimal,
  formatShare,
  formatWhole,
} from '@/lib/format/units'
import { zoneModelLabels } from '@/lib/format/zones'
import { effortLabels, formatEffort } from '@/lib/records'
import { sportLabels } from '@/lib/sports'
import {
  busiestMonth,
  defaultYear,
  everests,
  formatChange,
  recordsInYear,
  wrappedYears,
} from '@/lib/wrapped'

type Period = Volume['periods'][number]

// Transition legs of a multisport activity are not a sport to rank.
const sports = (Object.keys(sportLabels) as ActivitySport[]).filter((s) => s !== 'transition')
const runSports: ActivitySport[] = ['running', 'trail_running']
const metricLabels = { hr: 'Heart rate', pace: 'Pace', power: 'Power' } as const

// WrappedPage sums up a year of training, for every year with activities in
// the last ten (the volume API's range).
export function WrappedPage() {
  const today = toISODay(new Date())
  const thisYear = Number(today.slice(0, 4))
  const [sport, setSport] = useState<ActivitySport | ''>('')
  const volume = useVolume({
    period: 'year',
    from: `${String(thisYear - 9)}-01-01`,
    to: today,
    sport: sport || undefined,
  })
  const [picked, setPicked] = useState<string | null>(null)
  const periods = volume.data?.periods ?? []
  const years = wrappedYears(periods)
  // A year picked for another sport may have no activities of this one.
  const year = picked && years.includes(picked) ? picked : defaultYear(years, today)
  const byYear = new Map(periods.map((p) => [p.start.slice(0, 4), p]))
  const total = year ? byYear.get(year) : undefined
  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-2xl font-semibold">Wrapped</h1>
      <div className="flex flex-col gap-2 self-start">
        <Label htmlFor="wrapped-sport">Sport</Label>
        <NativeSelect
          id="wrapped-sport"
          value={sport}
          onChange={(event) => {
            setSport(event.target.value as ActivitySport | '')
          }}
        >
          <NativeSelectOption value="">All sports</NativeSelectOption>
          {sports.map((s) => (
            <NativeSelectOption key={s} value={s}>
              {sportLabels[s]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <QueryStatus query={volume} />
      {volume.data && years.length === 0 && (
        <Empty>
          {sport
            ? `No ${sportLabels[sport].toLowerCase()} activities in the last ten years.`
            : 'No activities yet. Your year in sport appears here once they are imported.'}
        </Empty>
      )}
      {years.length > 0 && (
        <div role="group" aria-label="Year" className="flex flex-wrap gap-2">
          {years.map((y) => (
            <Button
              key={y}
              variant={y === year ? 'default' : 'outline'}
              aria-pressed={y === year}
              onClick={() => {
                setPicked(y)
              }}
            >
              {y}
            </Button>
          ))}
        </div>
      )}
      {year && total && (
        <YearWrapped
          key={`${year}-${sport}`}
          year={year}
          sport={sport || undefined}
          total={total}
          previous={byYear.get(String(Number(year) - 1))}
          ongoing={Number(year) === thisYear}
        />
      )}
    </div>
  )
}

function YearWrapped({
  year,
  sport,
  total,
  previous,
  ongoing,
}: {
  year: string
  sport: ActivitySport | undefined
  total: Period
  previous: Period | undefined
  ongoing: boolean
}) {
  const from = `${year}-01-01`
  const to = `${year}-12-31`
  const months = useVolume({ period: 'month', from, to, sport })
  const change = previous ? formatChange(total.durationS, previous.durationS) : null
  const busiest = months.data ? busiestMonth(months.data.periods) : null
  return (
    <div className="flex flex-col gap-8">
      <section aria-label="Totals" className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">
          {year}
          {ongoing && ' so far'}
        </h2>
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <BigStat label="Activities" value={String(total.activities)} />
          <BigStat label="Time" value={formatDuration(total.durationS)} />
          <BigStat label="Distance" value={formatDistance(total.distanceM)} />
          <BigStat label="Climbed" value={formatWhole(total.ascentM, 'm')} />
        </dl>
        {change && (
          <p className="text-sm text-muted-foreground">
            {change} training time compared with {String(Number(year) - 1)}.
          </p>
        )}
        {total.ascentM > 0 && (
          <p className="text-sm text-muted-foreground">
            That is {everests(total.ascentM)} the height of Everest.
          </p>
        )}
      </section>
      <div className="grid gap-8 lg:grid-cols-2">
        <Card title="Busiest month">
          <QueryStatus query={months} />
          {busiest && (
            <p>
              <span className="block text-2xl font-semibold">
                {formatPeriod('month', busiest.start)}
              </span>
              <span className="text-sm text-muted-foreground">
                {formatDuration(busiest.durationS)} over {busiest.activities} activities
              </span>
            </p>
          )}
        </Card>
        {!sport && <SportsCard from={from} to={to} totalS={total.durationS} />}
        <Card title="Time in zones">
          <QueryStatus query={months} />
          {months.data?.timeInZones.length === 0 && <Empty>No time in zones this year.</Empty>}
          {months.data?.timeInZones.map((z) => {
            const sum = z.seconds.reduce((a, b) => a + b, 0)
            if (sum <= 0) return null
            const top = z.seconds.indexOf(Math.max(...z.seconds))
            return (
              <p key={`${z.metric}-${z.model}`} className="text-sm">
                <span className="text-muted-foreground">
                  {metricLabels[z.metric]} ({zoneModelLabels[z.model] ?? z.model}):
                </span>{' '}
                most time in zone {top + 1}, {formatShare((z.seconds[top] ?? 0) / sum)}
              </p>
            )
          })}
        </Card>
        <RecordsCard year={year} sport={sport} />
        {(!sport || sport === 'cycling' || runSports.includes(sport)) && (
          <FormCard from={from} to={to} sport={sport} />
        )}
      </div>
    </div>
  )
}

function BigStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-lg border border-border p-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-2xl font-semibold">{value}</dd>
    </div>
  )
}

function SportsCard({ from, to, totalS }: { from: string; to: string; totalS: number }) {
  const results = useVolumes(sports.map((sport) => ({ period: 'year', from, to, sport })))
  const failed = results.find((r) => r.isError)
  const pending = results.some((r) => r.isPending)
  const rows = sports
    .flatMap((sport, i) => {
      const period = results[i]?.data?.periods[0]
      return period && period.activities > 0 ? [{ sport, period }] : []
    })
    .toSorted((a, b) => b.period.durationS - a.period.durationS)
  return (
    <Card title="Sports">
      <QueryStatus query={failed ?? { isPending: pending, isError: false, error: null }} />
      {!pending && !failed && (
        <ol aria-label="Sports by time" className="flex flex-col gap-1 text-sm">
          {rows.map(({ sport, period }) => (
            <li key={sport} className="flex justify-between gap-4">
              <span>{sportLabels[sport]}</span>
              <span className="text-muted-foreground">
                {formatDuration(period.durationS)} ·{' '}
                {totalS > 0 ? formatShare(period.durationS / totalS) : '—'}
              </span>
            </li>
          ))}
        </ol>
      )}
    </Card>
  )
}

function RecordsCard({ year, sport }: { year: string; sport: ActivitySport | undefined }) {
  const records = useRecords()
  const set = records.data ? recordsInYear(records.data.records, year, sport) : []
  return (
    <Card title="Records set">
      <QueryStatus query={records} />
      {records.data && set.length === 0 && <Empty>No records set this year.</Empty>}
      {set.length > 0 && (
        <ul aria-label="Records set" className="flex flex-col gap-1 text-sm">
          {set.map((r) => (
            <li key={r.effort}>
              {effortLabels[r.effort]}: {formatEffort(r.effort, r.value)} on{' '}
              <Link to={`/activities/${String(r.activityId)}`} className="underline">
                {formatActivityStart(r.startTime, r.utcOffsetS)}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

// FormCard shows the year's FTP (from rides) and VO2max (from runs), each only
// for the sport it comes from when one is picked.
function FormCard({
  from,
  to,
  sport,
}: {
  from: string
  to: string
  sport: ActivitySport | undefined
}) {
  const curves = useCurves(from, to)
  const c = curves.data
  const rows: [string, string][] = []
  if (c?.ftpW !== undefined && (!sport || sport === 'cycling'))
    rows.push(['Estimated FTP', formatWhole(c.ftpW, 'W')])
  if (c?.vo2max !== undefined && (!sport || runSports.includes(sport)))
    rows.push(['VO2max', formatOneDecimal(c.vo2max, 'ml/kg/min')])
  return (
    <Card title="Best form">
      <QueryStatus query={curves} />
      {c && rows.length === 0 && <Empty>No power or pace efforts this year.</Empty>}
      {rows.length > 0 && (
        <dl aria-label="Best form" className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-muted-foreground">{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </Card>
  )
}
