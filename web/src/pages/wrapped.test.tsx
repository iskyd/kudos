import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { delay, http, HttpResponse } from 'msw'
import type { Curves, Records, Volume } from '@/api/analytics'
import { ann, loggedInAs, problem, renderApp } from '@/test/render'
import { server } from '@/test/server'

type Period = Volume['periods'][number]

const p = (
  start: string,
  activities: number,
  durationS: number,
  extra?: Partial<Period>,
): Period => ({
  start,
  activities,
  durationS,
  distanceM: 0,
  ascentM: 0,
  load: 0,
  ...extra,
})

const years: Volume = {
  periods: [
    p('2025-01-01', 100, 360000),
    p('2026-01-01', 120, 432000, { distanceM: 4120000, ascentM: 38400 }),
    p('2027-01-01', 10, 36000),
  ],
  timeInZones: [],
}

const months2026: Volume = {
  periods: [p('2026-01-01', 8, 30000), p('2026-05-01', 15, 187200), p('2026-06-01', 12, 40000)],
  timeInZones: [{ metric: 'hr', model: 'max_hr', seconds: [1000, 6000, 2000, 1000, 0] }],
}

const sport2026: Partial<Record<string, Period>> = {
  running: p('2026-01-01', 80, 259200),
  cycling: p('2026-01-01', 30, 129600),
  pool_swimming: p('2026-01-01', 10, 43200),
}

const runYears: Volume = {
  periods: [p('2026-01-01', 80, 259200, { distanceM: 3000000, ascentM: 8849 })],
  timeInZones: [],
}

const runMonths2026: Volume = {
  periods: [p('2026-03-01', 12, 50000), p('2026-10-01', 14, 60000)],
  timeInZones: [],
}

// volumeHandler answers the yearly overview, the months of a year and each
// sport's year from the query.
function volumeHandler() {
  return http.get('/api/volume', ({ request }) => {
    const q = new URL(request.url).searchParams
    const empty: Volume = { periods: [], timeInZones: [] }
    const sport = q.get('sport')
    if (sport === 'running' && q.get('period') === 'month') {
      return HttpResponse.json(runMonths2026)
    }
    if (sport && q.get('from') !== '2026-01-01') {
      return HttpResponse.json(sport === 'running' ? runYears : empty)
    }
    if (sport) {
      const period = sport2026[sport]
      return HttpResponse.json({ periods: period ? [period] : [], timeInZones: [] })
    }
    if (q.get('period') === 'month') {
      return HttpResponse.json(q.get('from') === '2026-01-01' ? months2026 : empty)
    }
    return HttpResponse.json(years)
  })
}

describe('WrappedPage', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2027, 2, 10, 9))
    loggedInAs(ann)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows loading, then a failure', async () => {
    server.use(http.get('/api/volume', () => delay('infinite')))
    renderApp('/wrapped')
    expect(await screen.findByText('Loading…')).toBeInTheDocument()

    server.use(http.get('/api/volume', () => problem(500, 'internal', 'Something went wrong')))
    renderApp('/wrapped')
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong')
  })

  it('shows an empty state without activities', async () => {
    renderApp('/wrapped')
    expect(await screen.findByText(/No activities yet/)).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Year' })).not.toBeInTheDocument()
  })

  it('wraps up the last complete year and switches years', async () => {
    const records: Records = {
      records: [
        {
          effort: 'fastest_5k',
          history: [
            { activityId: 3, startTime: '2025-10-15T16:40:13Z', utcOffsetS: 7200, value: 1400 },
            { activityId: 5, startTime: '2026-04-25T08:35:15Z', utcOffsetS: 7200, value: 1182 },
          ],
        },
      ],
    }
    const curves: Curves = { power: [], pace: [], racePredictions: [], ftpW: 268, vo2max: 52.34 }
    server.use(
      volumeHandler(),
      http.get('/api/records', () => HttpResponse.json(records)),
      http.get('/api/curves', () => HttpResponse.json(curves)),
    )
    renderApp('/wrapped')

    const picker = await screen.findByRole('group', { name: 'Year' })
    expect(
      within(picker)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['2027', '2026', '2025'])
    expect(within(picker).getByRole('button', { name: '2026' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    const totals = screen.getByRole('region', { name: 'Totals' })
    expect(totals).toHaveTextContent('2026')
    expect(totals).toHaveTextContent(/Activities\s*120/)
    expect(totals).toHaveTextContent(/Time\s*120:00:00/)
    expect(totals).toHaveTextContent(/Distance\s*4120.00 km/)
    expect(totals).toHaveTextContent(/Climbed\s*38,?400 m/)
    expect(totals).toHaveTextContent('+20% training time compared with 2025.')
    expect(totals).toHaveTextContent('4.3× the height of Everest')

    const busiest = screen.getByRole('region', { name: 'Busiest month' })
    expect(await within(busiest).findByText('May 2026')).toBeInTheDocument()
    expect(busiest).toHaveTextContent('52:00:00 over 15 activities')

    const sports = await screen.findByRole('list', { name: 'Sports by time' })
    expect(
      within(sports)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Running72:00:00 · 60%', 'Cycling36:00:00 · 30%', 'Pool swimming12:00:00 · 10%'])

    expect(screen.getByRole('region', { name: 'Time in zones' })).toHaveTextContent(
      /most time in zone 2, 60%/,
    )
    const set = await screen.findByRole('list', { name: 'Records set' })
    expect(set).toHaveTextContent('Fastest 5K: 19:42 on 25 Apr 2026, 10:35')
    expect(within(set).getByRole('link')).toHaveAttribute('href', '/activities/5')
    expect(await screen.findByRole('region', { name: 'Best form' })).toHaveTextContent(
      /Estimated FTP\s*268 W\s*VO2max\s*52.3 ml\/kg\/min/,
    )

    // The ongoing year says so; a year without an earlier one shows no change.
    await userEvent.click(within(picker).getByRole('button', { name: '2027' }))
    expect(screen.getByRole('region', { name: 'Totals' })).toHaveTextContent('2027 so far')
    expect(await screen.findByText('No records set this year.')).toBeInTheDocument()
    await userEvent.click(within(picker).getByRole('button', { name: '2025' }))
    const older = screen.getByRole('region', { name: 'Totals' })
    expect(older).not.toHaveTextContent(/compared with/)
    expect(older).not.toHaveTextContent(/Everest/)
    // The 5K of October 2025 was a record when it was set.
    expect(await screen.findByRole('list', { name: 'Records set' })).toHaveTextContent(
      'Fastest 5K: 23:20 on 15 Oct 2025, 18:40',
    )
  })

  it('filters to one sport', async () => {
    const records: Records = {
      records: [
        {
          effort: 'fastest_5k',
          history: [
            { activityId: 5, startTime: '2026-04-25T08:35:15Z', utcOffsetS: 7200, value: 1182 },
          ],
        },
        {
          effort: 'power_20m',
          history: [
            { activityId: 6, startTime: '2026-05-01T08:00:00Z', utcOffsetS: 7200, value: 260 },
          ],
        },
      ],
    }
    const curves: Curves = { power: [], pace: [], racePredictions: [], ftpW: 268, vo2max: 52.34 }
    server.use(
      volumeHandler(),
      http.get('/api/records', () => HttpResponse.json(records)),
      http.get('/api/curves', () => HttpResponse.json(curves)),
    )
    renderApp('/wrapped')
    const picker = await screen.findByRole('group', { name: 'Year' })
    await userEvent.click(within(picker).getByRole('button', { name: '2027' }))

    await userEvent.selectOptions(screen.getByLabelText('Sport'), 'running')

    // Only 2026 has runs, so the picked 2027 falls back to it.
    const years = await screen.findByRole('group', { name: 'Year' })
    await waitFor(() => {
      expect(
        within(years)
          .getAllByRole('button')
          .map((b) => b.textContent),
      ).toEqual(['2026'])
    })
    const totals = screen.getByRole('region', { name: 'Totals' })
    expect(totals).toHaveTextContent(/Activities\s*80/)
    expect(totals).toHaveTextContent(/Distance\s*3000.00 km/)
    expect(totals).toHaveTextContent('1.0× the height of Everest')
    const busiest = screen.getByRole('region', { name: 'Busiest month' })
    expect(await within(busiest).findByText('October 2026')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Sports' })).not.toBeInTheDocument()

    const set = await screen.findByRole('list', { name: 'Records set' })
    expect(set).toHaveTextContent('Fastest 5K')
    expect(set).not.toHaveTextContent('power')
    const form = screen.getByRole('region', { name: 'Best form' })
    expect(await within(form).findByText('VO2max')).toBeInTheDocument()
    expect(form).not.toHaveTextContent('FTP')

    // Strength sets no records and has no form estimate.
    await userEvent.selectOptions(screen.getByLabelText('Sport'), 'strength')
    expect(
      await screen.findByText(/No strength activities in the last ten years/),
    ).toBeInTheDocument()
  })
})
