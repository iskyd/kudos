import type { Records, Volume } from '@/api/analytics'
import {
  busiestMonth,
  defaultYear,
  everests,
  formatChange,
  recordsInYear,
  wrappedYears,
} from '@/lib/wrapped'

type Period = Volume['periods'][number]

const period = (start: string, activities: number, durationS: number): Period => ({
  start,
  activities,
  durationS,
  distanceM: 0,
  ascentM: 0,
  load: 0,
})

describe('wrappedYears', () => {
  it('lists the years with activities, newest first', () => {
    const periods = [
      period('2024-01-01', 3, 1),
      period('2025-01-01', 0, 0),
      period('2026-01-01', 5, 1),
    ]
    expect(wrappedYears(periods)).toEqual(['2026', '2024'])
  })

  it('is empty without periods', () => {
    expect(wrappedYears([])).toEqual([])
  })
})

describe('defaultYear', () => {
  it.each([
    [['2027', '2026', '2024'], '2027-01-01', '2026'],
    [['2027', '2024'], '2027-03-10', '2027'],
    [['2024'], '2027-03-10', '2024'],
    [[], '2027-03-10', null],
  ])('picks from %j on %s: %s', (years, today, want) => {
    expect(defaultYear(years, today)).toBe(want)
  })
})

describe('busiestMonth', () => {
  it('returns the month with the most time, the earliest on a tie', () => {
    const may = period('2026-05-01', 20, 7200)
    const months = [period('2026-01-01', 10, 3600), may, period('2026-06-01', 30, 7200)]
    expect(busiestMonth(months)).toBe(may)
  })

  it('returns null without time', () => {
    expect(busiestMonth([])).toBeNull()
    expect(busiestMonth([period('2026-01-01', 1, 0)])).toBeNull()
  })
})

describe('formatChange', () => {
  it.each([
    [118, 100, '+18%'],
    [95, 100, '-5%'],
    [100, 100, '0%'],
    [50, 0, null],
  ])('renders %f after %f as %s', (current, previous, want) => {
    expect(formatChange(current, previous)).toBe(want)
  })
})

describe('everests', () => {
  it.each([
    [38400, '4.3×'],
    [8849, '1.0×'],
    [0, '0.0×'],
  ])('renders %f m as %s', (ascent, want) => {
    expect(everests(ascent)).toBe(want)
  })
})

describe('recordsInYear', () => {
  const records: Records['records'] = [
    {
      effort: 'fastest_5k',
      history: [
        { activityId: 1, startTime: '2025-06-01T08:00:00Z', utcOffsetS: 7200, value: 1400 },
        { activityId: 2, startTime: '2026-03-01T08:00:00Z', utcOffsetS: 3600, value: 1350 },
        { activityId: 3, startTime: '2026-09-01T08:00:00Z', utcOffsetS: 7200, value: 1320 },
      ],
    },
    {
      // 23:30 UTC on 31 December is already 2026 where it happened.
      effort: 'longest_run',
      history: [
        { activityId: 4, startTime: '2025-12-31T23:30:00Z', utcOffsetS: 3600, value: 30000 },
      ],
    },
    {
      effort: 'power_20m',
      history: [{ activityId: 5, startTime: '2024-05-01T08:00:00Z', utcOffsetS: 0, value: 250 }],
    },
  ]

  it("returns each record's best entry of the year by local day", () => {
    expect(recordsInYear(records, '2026').map((r) => [r.effort, r.activityId])).toEqual([
      ['fastest_5k', 3],
      ['longest_run', 4],
    ])
    expect(recordsInYear(records, '2025').map((r) => r.activityId)).toEqual([1])
  })

  it('keeps only the records the sport can set', () => {
    expect(recordsInYear(records, '2026', 'trail_running').map((r) => r.effort)).toEqual([
      'fastest_5k',
      'longest_run',
    ])
    expect(recordsInYear(records, '2024', 'cycling').map((r) => r.effort)).toEqual(['power_20m'])
    expect(recordsInYear(records, '2026', 'cycling')).toEqual([])
    expect(recordsInYear(records, '2024', 'running')).toEqual([])
  })

  it('is empty for a year without records', () => {
    expect(recordsInYear(records, '2023')).toEqual([])
  })
})
