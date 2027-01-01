import { createFileRoute, Link } from '@tanstack/react-router'
import { useEffect, useMemo, useState } from 'react'
import {
  ClipboardCheck,
  TrendingUp,
  Landmark,
  CreditCard,
  Target,
  Repeat,
  AlertTriangle,
  CheckCircle2,
  Info,
  Lightbulb,
  ChevronRight,
  Loader2,
  ArrowRight,
  Calendar,
} from 'lucide-react'
import {
  fetchHistory,
  fetchInsights,
  fetchOverview,
  type CheckinItemDiff,
  type HistoryPoint,
  type Insight,
  type OverviewResponse,
} from '../../api'
import { DeltaPill } from '../../components/DeltaPill'
import { formatCurrency, formatFullDate, formatRelativeDays, formatShortDate } from '../../lib/format'

export const Route = createFileRoute('/_app/dashboard')({
  component: DashboardPage,
})

function DashboardPage() {
  const [overview, setOverview] = useState<OverviewResponse | null>(null)
  const [history, setHistory] = useState<HistoryPoint[]>([])
  const [insights, setInsights] = useState<Insight[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    async function load() {
      setLoading(true)
      setError(null)
      try {
        const [ov, hist, ins] = await Promise.all([
          fetchOverview(),
          fetchHistory(12),
          fetchInsights(),
        ])
        setOverview(ov)
        setHistory(hist)
        setInsights(ins.slice(0, 4))
      } catch (err: any) {
        setError(String(err?.response?.data?.error ?? err?.message ?? err))
      } finally {
        setLoading(false)
      }
    }
    void load()
  }, [])

  const comparison = overview?.comparison ?? null
  const latest = overview?.latestCheckin ?? null
  const goalsPct =
    overview && overview.totalGoalsTarget > 0
      ? Math.min(100, (overview.totalGoalsCurrent / overview.totalGoalsTarget) * 100)
      : 0

  const topMovers = useMemo(() => {
    if (!comparison) return []
    const all: Array<CheckinItemDiff & { invert?: boolean }> = [
      ...comparison.items.bankAccounts.map((i) => ({ ...i, invert: false })),
      ...comparison.items.debts.map((i) => ({ ...i, invert: true })),
      ...comparison.items.goals.map((i) => ({ ...i, invert: false })),
      ...comparison.items.subscriptions.map((i) => ({ ...i, invert: true })),
    ]
    return all
      .filter((i) => i.status === 'new' || (i.delta !== null && Math.abs(i.delta) >= 0.01))
      .sort((a, b) => Math.abs(b.delta ?? b.currentAmount) - Math.abs(a.delta ?? a.currentAmount))
      .slice(0, 7)
  }, [comparison])

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground py-12">
        <Loader2 className="w-4 h-4 animate-spin" />
        Loading your weekly ledger...
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 animate-fade-in-up">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {latest
              ? `Latest snapshot: ${formatFullDate(latest.checkinDate)}${
                  comparison ? ` · Compared vs ${formatFullDate(comparison.previousCheckinDate)}` : ''
                }`
              : 'Your manual weekly spending & balance overview'}
          </p>
        </div>

        <Link
          to="/check-in"
          className="inline-flex items-center justify-center gap-2 bg-primary text-primary-foreground px-4 py-2.5 rounded-xl text-xs font-bold hover:opacity-90 transition-all active:scale-[0.98] self-start sm:self-auto"
        >
          <ClipboardCheck className="w-4 h-4" />
          {overview?.hasCurrentWeekCheckin ? 'Log Another Check-In' : 'Do Weekly Check-In'}
        </Link>
      </div>

      {error && (
        <div className="rounded-xl border border-coral/30 bg-coral/5 px-4 py-3 text-xs text-coral">
          {error}
        </div>
      )}

      {/* Weekly Cadence Banner */}
      {overview && overview.schedule.isCheckinDue && (
        <div className="rounded-2xl border border-amber-accent/35 bg-amber-accent/[0.06] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-fade-in-up stagger-1">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-accent/15 flex items-center justify-center shrink-0">
              <Calendar className="w-4.5 h-4.5 text-amber-accent" />
            </div>
            <div>
              <p className="text-sm font-bold text-foreground">
                {overview.schedule.isCheckinDayToday
                  ? `Hey — it's ${overview.schedule.dayName}, time to check in.`
                  : overview.checkinCount === 0
                    ? "Hey — it's time for your first check-in."
                    : `Hey — it's time to check in (${overview.schedule.dayName}${overview.schedule.daysOverdue > 0 ? `, ${overview.schedule.daysOverdue}d past` : ''}).`}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                Being honest is painful, but we are in this together for the better. Do your check-in.
              </p>
            </div>
          </div>
          <Link
            to="/check-in"
            className="inline-flex items-center gap-1.5 text-xs font-bold bg-amber-accent text-background px-4 py-2 rounded-xl hover:opacity-90 transition-opacity shrink-0 self-start sm:self-center"
          >
            Do Check-In <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      )}
      {overview && !overview.schedule.isCheckinDue && (
        <div className="rounded-xl border border-primary/20 bg-primary/[0.04] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs animate-fade-in-up stagger-1">
          <span className="flex items-center gap-2 text-primary font-medium">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            Checked in for this week
          </span>
          <span className="text-muted-foreground">
            Next check-in: <strong className="text-foreground">{overview.schedule.dayName}, {formatShortDate(overview.schedule.nextCheckinDate)}</strong>
          </span>
        </div>
      )}

      {/* Top KPI Grid with Week-over-Week Deltas */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <KpiCard
          label="Net Worth"
          value={formatCurrency(overview?.netWorth ?? 0)}
          icon={<TrendingUp className="w-4 h-4 text-primary" />}
          iconBg="bg-primary/12"
          delta={comparison?.netWorthDelta}
          pct={comparison?.netWorthPct}
          subtitle={comparison ? `vs ${formatShortDate(comparison.previousCheckinDate)}` : 'Bank cash minus debt'}
          delay={1}
        />
        <KpiCard
          label="Bank Accounts"
          value={formatCurrency(overview?.totalAssets ?? 0)}
          icon={<Landmark className="w-4 h-4 text-primary" />}
          iconBg="bg-primary/12"
          delta={comparison?.bankBalanceDelta}
          pct={comparison?.bankBalancePct}
          subtitle={
            comparison
              ? `vs ${formatShortDate(comparison.previousCheckinDate)}`
              : `${overview?.accountsCount ?? 0} tracked account${overview?.accountsCount === 1 ? '' : 's'}`
          }
          delay={2}
        />
        <KpiCard
          label="Current Debt"
          value={formatCurrency(overview?.totalDebt ?? 0)}
          valueClass="text-coral"
          icon={<CreditCard className="w-4 h-4 text-coral" />}
          iconBg="bg-coral/12"
          delta={comparison?.debtDelta}
          pct={comparison?.debtPct}
          invertSentiment
          subtitle={comparison ? `vs ${formatShortDate(comparison.previousCheckinDate)}` : 'Credit cards & loans'}
          delay={3}
        />
        <KpiCard
          label="Pay Pace"
          value={formatCurrency(overview?.paySettings.weeklyPayEquivalent ?? 0)}
          suffix="/wk"
          icon={<Repeat className="w-4 h-4 text-amber-accent" />}
          iconBg="bg-amber-accent/12"
          subtitle={
            overview?.paySettings.payAmount
              ? `${formatCurrency(overview.paySettings.payAmount)} ${overview.paySettings.payFrequency}`
              : 'Set pay in Weekly Check-In'
          }
          delay={4}
        />
      </div>

      {/* Week-over-Week Comparison Hero + Spending Estimate */}
      {comparison && latest && (
        <div className="bg-card rounded-2xl border border-border p-5 sm:p-6 animate-fade-in-up stagger-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
            <div>
              <h2 className="font-bold text-sm">Latest Week-over-Week Breakdown</h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                {formatFullDate(comparison.previousCheckinDate)} &rarr; {formatFullDate(latest.checkinDate)} ({comparison.daysBetween} days)
              </p>
            </div>
            <Link
              to="/check-in"
              className="text-xs font-semibold text-primary hover:underline flex items-center gap-1"
            >
              Full history <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-xl bg-secondary/30 border border-border/70 p-4">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">
                Pay Entered This Week
              </p>
              <p className="text-2xl font-bold font-mono tabular-nums text-primary mt-1.5">
                {formatCurrency(comparison.payReceived)}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                {latest.gotPaidThisWeek ? `${latest.payFrequency} paycheck logged` : 'Off-pay week'}
              </p>
            </div>

            <div className="rounded-xl bg-secondary/30 border border-border/70 p-4">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">
                Estimated Spending
              </p>
              <p className="text-2xl font-bold font-mono tabular-nums mt-1.5">
                {formatCurrency(comparison.impliedSpending)}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                Pay in ({formatCurrency(comparison.payReceived)}) &minus; &Delta; Net worth (
                {formatCurrency(comparison.netWorthDelta, { signed: true })})
              </p>
            </div>

            <div className="rounded-xl bg-secondary/30 border border-border/70 p-4">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">
                Goals Progress Change
              </p>
              <p className="text-2xl font-bold font-mono tabular-nums mt-1.5">
                {formatCurrency(overview?.totalGoalsCurrent ?? 0)}
              </p>
              <div className="mt-1.5 flex items-center gap-2">
                <DeltaPill delta={comparison.goalsCurrentDelta} compact />
                <span className="text-[11px] text-muted-foreground">
                  of {formatCurrency(overview?.totalGoalsTarget ?? 0)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Grid: Trend Chart + Biggest Changes */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5">
        {/* Weekly Trend Chart */}
        <div className="lg:col-span-2 bg-card rounded-2xl border border-border p-5 sm:p-6 animate-fade-in-up stagger-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
            <div>
              <h2 className="font-semibold text-sm">Weekly Trend</h2>
              <p className="text-xs text-muted-foreground">Bank cash, debt, and net worth across check-ins</p>
            </div>
            <div className="flex items-center gap-4 text-[11px] text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-primary" />
                Net Worth
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-chart-3" />
                Bank Cash
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-coral" />
                Debt
              </span>
            </div>
          </div>

          {history.length < 2 ? (
            <div className="h-52 flex flex-col items-center justify-center text-center rounded-xl border border-dashed border-border bg-secondary/15 p-6">
              <TrendingUp className="w-7 h-7 text-muted-foreground/40 mb-2" />
              <p className="text-sm font-medium">
                {history.length === 0 ? 'No snapshots yet' : 'Log one more week to draw your trend line'}
              </p>
              <p className="text-xs text-muted-foreground mt-1 max-w-sm">
                Once you have two weekly check-ins, Spendful plots your bank balance, debt paydown, and net worth over time.
              </p>
            </div>
          ) : (
            <WeeklyTrendChart points={history} />
          )}
        </div>

        {/* Biggest Week-over-Week Movers */}
        <div className="bg-card rounded-2xl border border-border p-5 sm:p-6 animate-fade-in-up stagger-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold text-sm">Week-over-Week Changes</h2>
            <Link to="/check-in" className="text-xs text-primary font-medium hover:underline">
              Details
            </Link>
          </div>

          {!comparison ? (
            <div className="rounded-xl border border-dashed border-border bg-secondary/15 p-5 text-center text-xs text-muted-foreground">
              Changes appear automatically after your second weekly check-in.
            </div>
          ) : topMovers.length === 0 ? (
            <div className="rounded-xl bg-secondary/20 p-5 text-center text-xs text-muted-foreground">
              All amounts matched your previous check-in.
            </div>
          ) : (
            <div className="space-y-2.5">
              {topMovers.map((item) => (
                <div
                  key={item.key}
                  className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-secondary/25 border border-border/50"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold truncate">{item.label}</p>
                    <p className="text-[10px] text-muted-foreground capitalize">
                      {item.itemType.replace('_', ' ')}
                      {item.previousAmount !== null && (
                        <> &middot; was {formatCurrency(item.previousAmount)}</>
                      )}
                    </p>
                  </div>
                  <DeltaPill
                    delta={item.delta}
                    isNew={item.status === 'new'}
                    invertSentiment={item.invert}
                    compact
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Grid: Upcoming Subscriptions, Savings Goals, Insights */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5">
        {/* Upcoming Subscriptions */}
        <div className="bg-card rounded-2xl border border-border p-5 sm:p-6 animate-fade-in-up stagger-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold text-sm flex items-center gap-2">
              <Repeat className="w-4 h-4 text-chart-3" />
              Upcoming Charges
            </h2>
            <Link to="/subscriptions" className="text-xs text-primary font-medium hover:underline">
              Manage
            </Link>
          </div>

          <div className="mb-4 flex items-center justify-between rounded-xl bg-secondary/30 px-3.5 py-2.5 text-xs">
            <span className="text-muted-foreground">Monthly recurring</span>
            <span className="font-mono font-bold tabular-nums">
              {formatCurrency(overview?.monthlySubscriptions ?? 0)}
              <span className="text-[10px] font-normal text-muted-foreground ml-1">
                ({formatCurrency(overview?.weeklySubscriptions ?? 0)}/wk)
              </span>
            </span>
          </div>

          {(overview?.upcomingSubscriptions.length ?? 0) === 0 ? (
            <p className="text-xs text-muted-foreground">No subscriptions due in the next 14 days.</p>
          ) : (
            <div className="space-y-2">
              {overview!.upcomingSubscriptions.map((sub) => (
                <div key={sub.id} className="flex items-center justify-between gap-2 text-xs py-1.5">
                  <div className="min-w-0">
                    <p className="font-medium truncate">{sub.name}</p>
                    <p className="text-[10px] text-muted-foreground">
                      {formatShortDate(sub.effectiveNextDate)} &middot; {formatRelativeDays(sub.daysUntilNext)}
                    </p>
                  </div>
                  <span className="font-mono font-semibold tabular-nums">
                    {formatCurrency(sub.amount)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Savings Goals Progress */}
        <div className="bg-card rounded-2xl border border-border p-5 sm:p-6 animate-fade-in-up stagger-7 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold text-sm flex items-center gap-2">
              <Target className="w-4 h-4 text-primary" />
              Savings Goals
            </h2>
            <Link to="/goals" className="text-xs text-primary font-medium hover:underline">
              View all
            </Link>
          </div>

          <div className="flex-1 flex flex-col justify-center">
            <div className="flex items-baseline justify-between mb-2">
              <span className="text-2xl font-bold font-mono tabular-nums">
                {formatCurrency(overview?.totalGoalsCurrent ?? 0)}
              </span>
              <span className="text-xs text-muted-foreground font-mono">
                {goalsPct.toFixed(1)}%
              </span>
            </div>
            <div className="w-full h-2.5 bg-secondary rounded-full overflow-hidden mb-2">
              <div
                className="h-full rounded-full animate-grow-width"
                style={{
                  width: `${goalsPct}%`,
                  background: 'linear-gradient(90deg, oklch(0.74 0.18 163), oklch(0.72 0.15 185))',
                }}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              of {formatCurrency(overview?.totalGoalsTarget ?? 0)} combined target across {overview?.goalsCount ?? 0} goal
              {overview?.goalsCount === 1 ? '' : 's'}
            </p>
            {comparison && (
              <div className="mt-4 pt-3 border-t border-border/60 flex items-center justify-between text-xs">
                <span className="text-muted-foreground">Change since last week</span>
                <DeltaPill delta={comparison.goalsCurrentDelta} compact />
              </div>
            )}
          </div>
        </div>

        {/* Insights Preview */}
        <div className="bg-card rounded-2xl border border-border p-5 sm:p-6 animate-fade-in-up stagger-8">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold text-sm flex items-center gap-2">
              <Lightbulb className="w-4 h-4 text-amber-accent" />
              Insights
            </h2>
            <Link to="/insights" className="text-xs text-primary font-medium hover:underline">
              View all
            </Link>
          </div>
          <div className="space-y-2.5">
            {insights.length === 0 ? (
              <p className="text-xs text-muted-foreground">All quiet right now.</p>
            ) : (
              insights.map((ins) => (
                <div key={ins.id} className="p-3 rounded-xl border border-border/60 bg-secondary/20">
                  <div className="flex items-start gap-2">
                    <div
                      className={`mt-0.5 shrink-0 ${
                        ins.type === 'alert'
                          ? 'text-coral'
                          : ins.type === 'warning'
                            ? 'text-amber-accent'
                            : ins.type === 'success'
                              ? 'text-primary'
                              : 'text-chart-3'
                      }`}
                    >
                      {ins.type === 'alert' ? (
                        <AlertTriangle className="w-3.5 h-3.5" />
                      ) : ins.type === 'warning' ? (
                        <Info className="w-3.5 h-3.5" />
                      ) : ins.type === 'success' ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <Lightbulb className="w-3.5 h-3.5" />
                      )}
                    </div>
                    <div>
                      <p className="text-xs font-semibold">{ins.title}</p>
                      <p className="text-[11px] text-muted-foreground leading-snug mt-0.5 line-clamp-2">
                        {ins.description}
                      </p>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

function KpiCard({
  label,
  value,
  suffix,
  valueClass,
  icon,
  iconBg,
  delta,
  pct,
  invertSentiment,
  subtitle,
  delay,
}: {
  label: string
  value: string
  suffix?: string
  valueClass?: string
  icon: React.ReactNode
  iconBg: string
  delta?: number | null
  pct?: number | null
  invertSentiment?: boolean
  subtitle?: string
  delay: number
}) {
  return (
    <div className={`animate-fade-in-up stagger-${delay} bg-card rounded-2xl border border-border p-5 card-hover`}>
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs text-muted-foreground font-medium">{label}</span>
        <div className={`w-7 h-7 rounded-lg flex items-center justify-center ${iconBg}`}>{icon}</div>
      </div>
      <p className={`text-2xl font-bold font-mono tabular-nums tracking-tight ${valueClass ?? ''}`}>
        {value}
        {suffix && <span className="text-xs font-sans font-normal text-muted-foreground ml-0.5">{suffix}</span>}
      </p>
      <div className="mt-2.5 flex items-center justify-between gap-2 flex-wrap">
        {delta !== undefined && delta !== null ? (
          <DeltaPill delta={delta} percent={pct} invertSentiment={invertSentiment} compact />
        ) : null}
        {subtitle && <span className="text-[11px] text-muted-foreground">{subtitle}</span>}
      </div>
    </div>
  )
}

function WeeklyTrendChart({ points }: { points: HistoryPoint[] }) {
  const width = 640
  const height = 220
  const padL = 56
  const padR = 16
  const padT = 16
  const padB = 28

  const values = points.flatMap((p) => [p.netWorth, p.bankBalance, p.debt])
  const minVal = Math.min(0, ...values)
  const maxVal = Math.max(100, ...values)
  const range = Math.max(1, maxVal - minVal)

  const x = (i: number) =>
    padL + (points.length === 1 ? (width - padL - padR) / 2 : (i / (points.length - 1)) * (width - padL - padR))
  const y = (v: number) => padT + (1 - (v - minVal) / range) * (height - padT - padB)

  const pathFor = (getter: (p: HistoryPoint) => number) =>
    points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${x(i).toFixed(1)} ${y(getter(p)).toFixed(1)}`).join(' ')

  const ticks = 4
  const yTicks = Array.from({ length: ticks + 1 }).map((_, idx) => minVal + (range * idx) / ticks)

  return (
    <div className="w-full overflow-x-auto">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-56 min-w-[420px]">
        {/* Grid lines */}
        {yTicks.map((t, i) => (
          <g key={i}>
            <line
              x1={padL}
              y1={y(t)}
              x2={width - padR}
              y2={y(t)}
              stroke="oklch(1 0 0 / 7%)"
              strokeDasharray="3 3"
            />
            <text
              x={padL - 8}
              y={y(t) + 3.5}
              textAnchor="end"
              fill="oklch(0.6 0.01 260)"
              fontSize="10"
              fontFamily="JetBrains Mono, monospace"
            >
              {Math.abs(t) >= 1000 ? `$${(t / 1000).toFixed(1)}k` : `$${Math.round(t)}`}
            </text>
          </g>
        ))}

        {/* Lines */}
        <path d={pathFor((p) => p.bankBalance)} fill="none" stroke="oklch(0.72 0.13 235)" strokeWidth="2" strokeOpacity="0.85" />
        <path d={pathFor((p) => p.debt)} fill="none" stroke="oklch(0.63 0.22 25)" strokeWidth="2" strokeOpacity="0.85" />
        <path d={pathFor((p) => p.netWorth)} fill="none" stroke="oklch(0.74 0.18 163)" strokeWidth="2.8" />

        {/* Points & Labels */}
        {points.map((p, i) => (
          <g key={p.id}>
            <circle cx={x(i)} cy={y(p.netWorth)} r="3.5" fill="oklch(0.74 0.18 163)" />
            <circle cx={x(i)} cy={y(p.bankBalance)} r="2.5" fill="oklch(0.72 0.13 235)" />
            <circle cx={x(i)} cy={y(p.debt)} r="2.5" fill="oklch(0.63 0.22 25)" />
            {(points.length <= 8 || i === 0 || i === points.length - 1 || i % 2 === 0) && (
              <text
                x={x(i)}
                y={height - 8}
                textAnchor="middle"
                fill="oklch(0.58 0.01 260)"
                fontSize="10"
              >
                {formatShortDate(p.checkinDate)}
              </text>
            )}
          </g>
        ))}
      </svg>
    </div>
  )
}
