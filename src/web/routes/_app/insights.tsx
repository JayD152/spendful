import { createFileRoute, Link } from '@tanstack/react-router'
import { useEffect, useMemo, useState } from 'react'
import {
  Lightbulb,
  AlertTriangle,
  CheckCircle2,
  Info,
  Loader2,
  DollarSign,
  CreditCard,
  Repeat,
  ArrowRight,
  ClipboardCheck,
} from 'lucide-react'
import {
  fetchInsights,
  fetchOverview,
  fetchPlannerRecommendation,
  type Insight,
  type OverviewResponse,
  type PlannerRecommendation,
} from '../../api'
import { formatCurrency } from '../../lib/format'

export const Route = createFileRoute('/_app/insights')({
  component: InsightsPage,
})

function InsightsPage() {
  const [filter, setFilter] = useState<'all' | 'alert' | 'warning' | 'success' | 'info'>('all')
  const [insights, setInsights] = useState<Insight[]>([])
  const [overview, setOverview] = useState<OverviewResponse | null>(null)
  const [plan, setPlan] = useState<PlannerRecommendation | null>(null)
  const [plannerBankBalance, setPlannerBankBalance] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    async function load() {
      setLoading(true)
      setError(null)
      try {
        const [ins, ov, pl] = await Promise.all([
          fetchInsights(),
          fetchOverview(),
          fetchPlannerRecommendation(),
        ])
        setInsights(ins)
        setOverview(ov)
        setPlan(pl)
        setPlannerBankBalance(String(pl.bankBalance))
      } catch (err: any) {
        setError(String(err?.response?.data?.error ?? err?.message ?? err))
      } finally {
        setLoading(false)
      }
    }
    void load()
  }, [])

  const filteredInsights = useMemo(
    () => insights.filter((i) => filter === 'all' || i.type === filter),
    [insights, filter],
  )

  async function handleRecalculate() {
    const parsed = Number(plannerBankBalance)
    const override = Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined
    const nextPlan = await fetchPlannerRecommendation(override)
    setPlan(nextPlan)
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 animate-fade-in-up">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2.5">
            <Lightbulb className="w-6 h-6 text-amber-accent" />
            Insights & Weekly Plan
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Live guidance generated from your weekly check-ins, debt, goals, and subscriptions.
          </p>
        </div>
        <Link
          to="/check-in"
          className="inline-flex items-center gap-2 bg-primary text-primary-foreground px-4 py-2.5 rounded-xl text-xs font-semibold hover:opacity-90 transition-opacity self-start sm:self-auto"
        >
          <ClipboardCheck className="w-3.5 h-3.5" />
          Weekly Check-In
        </Link>
      </div>

      {loading && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin" />
          Analyzing your weekly snapshots...
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-coral/30 bg-coral/5 px-4 py-3 text-xs text-coral">
          {error}
        </div>
      )}

      {/* Quick Snapshot */}
      {overview && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <QuickStat
            icon={<DollarSign className="w-4 h-4 text-primary" />}
            label="Weekly Pay Pace"
            value={formatCurrency(overview.paySettings.weeklyPayEquivalent)}
          />
          <QuickStat
            icon={<CreditCard className="w-4 h-4 text-coral" />}
            label="Total Debt"
            value={formatCurrency(overview.totalDebt)}
          />
          <QuickStat
            icon={<Repeat className="w-4 h-4 text-amber-accent" />}
            label="Weekly Recurring"
            value={formatCurrency(overview.weeklySubscriptions)}
          />
          <QuickStat
            icon={<CheckCircle2 className="w-4 h-4 text-chart-3" />}
            label="Check-Ins Logged"
            value={String(overview.checkinCount)}
          />
        </div>
      )}

      {/* Cashflow Allocation Plan */}
      {plan && (
        <div className="bg-card rounded-2xl border border-border p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <h2 className="font-semibold text-sm">Weekly Allocation Planner</h2>
              <p className="text-xs text-muted-foreground mt-1">
                Prioritizes bills due in the next 7 days, minimum/high-utilization credit cards, then weekly goal targets.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">$</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={plannerBankBalance}
                  onChange={(e) => setPlannerBankBalance(e.target.value)}
                  placeholder="Bank balance"
                  className="w-36 bg-secondary/50 border border-border rounded-xl pl-6 pr-3 py-2 text-xs font-mono tabular-nums outline-none focus:ring-2 focus:ring-primary/30"
                />
              </div>
              <button
                onClick={() => void handleRecalculate()}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-primary text-primary-foreground hover:opacity-90 transition-opacity"
              >
                Recalculate
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <PlanStat label="Upcoming Bills (7d)" value={formatCurrency(plan.allocations.upcomingBills)} />
            <PlanStat label="Debt Payments" value={formatCurrency(plan.allocations.debtPayments)} />
            <PlanStat label="Savings Goals" value={formatCurrency(plan.allocations.savingsGoals)} />
            <PlanStat label="Unallocated Cash" value={formatCurrency(plan.allocations.unallocatedCash)} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <div className="rounded-xl border border-border p-4 bg-secondary/15">
              <div className="flex items-center justify-between mb-2.5">
                <p className="text-xs font-semibold">Credit Card Payoff Priority</p>
                <Link to="/accounts" className="text-[11px] text-primary hover:underline flex items-center gap-0.5">
                  Accounts <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
              {plan.debtPriority.length === 0 ? (
                <p className="text-xs text-muted-foreground">No credit cards added yet.</p>
              ) : (
                <div className="space-y-2">
                  {plan.debtPriority.map((card) => (
                    <div key={card.id} className="flex items-center justify-between gap-2 text-xs">
                      <div>
                        <p className="font-medium">{card.name}</p>
                        <p className="text-muted-foreground text-[11px]">
                          {card.utilizationPct}% utilized &middot; due in {card.dueInDays}d
                        </p>
                      </div>
                      <span className="font-mono font-semibold tabular-nums">
                        {formatCurrency(card.recommendedPayment)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-border p-4 bg-secondary/15">
              <div className="flex items-center justify-between mb-2.5">
                <p className="text-xs font-semibold">Weekly Savings Contributions</p>
                <Link to="/goals" className="text-[11px] text-primary hover:underline flex items-center gap-0.5">
                  Goals <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
              {plan.savingsPlan.length === 0 ? (
                <p className="text-xs text-muted-foreground">No savings goals added yet.</p>
              ) : (
                <div className="space-y-2">
                  {plan.savingsPlan.map((goal) => (
                    <div key={goal.id} className="flex items-center justify-between gap-2 text-xs">
                      <div>
                        <p className="font-medium">{goal.name}</p>
                        <p className="text-muted-foreground text-[11px]">
                          Target {formatCurrency(goal.weeklyTarget)}/wk
                        </p>
                      </div>
                      <span className="font-mono font-semibold tabular-nums text-primary">
                        {formatCurrency(goal.recommendedContribution)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-muted-foreground pt-2 border-t border-border/60">
            <span>
              Recurring total: <strong className="text-foreground font-mono">{formatCurrency(plan.totals.totalMonthlyRecurring)}/mo</strong> ({formatCurrency(plan.totals.totalWeeklyRecurring)}/wk)
            </span>
            <Link to="/subscriptions" className="text-primary font-medium hover:underline">
              Manage subscriptions &rarr;
            </Link>
          </div>
        </div>
      )}

      {/* Filter pills */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {(['all', 'alert', 'warning', 'success', 'info'] as const).map((key) => (
          <button
            key={key}
            onClick={() => setFilter(key)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all ${
              filter === key
                ? 'bg-primary/15 text-primary'
                : 'bg-secondary/50 text-muted-foreground hover:text-foreground'
            }`}
          >
            {key === 'all' ? 'All Insights' : key[0]!.toUpperCase() + key.slice(1)}
            <span className="tabular-nums opacity-60">
              ({key === 'all' ? insights.length : insights.filter((i) => i.type === key).length})
            </span>
          </button>
        ))}
      </div>

      {/* Insight cards */}
      <div className="space-y-3">
        {filteredInsights.map((insight) => (
          <InsightCard key={insight.id} insight={insight} />
        ))}
        {!loading && filteredInsights.length === 0 && (
          <div className="rounded-xl border border-border bg-card px-4 py-6 text-sm text-muted-foreground">
            No insights in this category right now.
          </div>
        )}
      </div>
    </div>
  )
}

function InsightCard({ insight }: { insight: Insight }) {
  const iconMap = {
    alert: AlertTriangle,
    warning: Info,
    success: CheckCircle2,
    info: Lightbulb,
  }
  const colorMap = {
    alert: 'border-coral/25 bg-coral/[0.04]',
    warning: 'border-amber-accent/25 bg-amber-accent/[0.04]',
    success: 'border-primary/25 bg-primary/[0.04]',
    info: 'border-chart-3/25 bg-chart-3/[0.04]',
  }
  const iconColorMap = {
    alert: 'text-coral bg-coral/12',
    warning: 'text-amber-accent bg-amber-accent/12',
    success: 'text-primary bg-primary/12',
    info: 'text-chart-3 bg-chart-3/12',
  }
  const Icon = iconMap[insight.type]

  return (
    <div className={`rounded-2xl border p-4 sm:p-5 ${colorMap[insight.type]}`}>
      <div className="flex items-start gap-3">
        <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${iconColorMap[insight.type]}`}>
          <Icon className="w-4 h-4" />
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="text-sm font-semibold text-foreground">{insight.title}</h3>
          <p className="text-xs text-muted-foreground leading-relaxed mt-1">{insight.description}</p>
        </div>
      </div>
    </div>
  )
}

function QuickStat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="bg-card rounded-2xl border border-border p-4">
      <div className="flex items-center gap-2 mb-2">
        {icon}
        <span className="text-xs text-muted-foreground font-medium">{label}</span>
      </div>
      <p className="text-xl font-bold font-mono tabular-nums">{value}</p>
    </div>
  )
}

function PlanStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border bg-secondary/25 px-3.5 py-3">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="text-base font-bold font-mono tabular-nums mt-0.5">{value}</p>
    </div>
  )
}
