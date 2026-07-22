import { createFileRoute, Link } from '@tanstack/react-router'
import { useEffect, useMemo, useState } from 'react'
import {
  TrendingUp,
  TrendingDown,
  DollarSign,
  PiggyBank,
  Wallet,
  AlertTriangle,
  CheckCircle2,
  Info,
  ArrowUpRight,
  ArrowDownRight,
  ChevronRight,
  Lightbulb,
  Loader2,
} from 'lucide-react'
import {
  formatCurrency,
  formatDate,
} from '../../lib/mock-data'
import {
  fetchCategoryBreakdown,
  fetchInsights,
  fetchMonthlyHistory,
  fetchOverview,
  fetchTransactions,
} from '../../api'

export const Route = createFileRoute('/_app/dashboard')({
  component: DashboardPage,
})

function DashboardPage() {
  const [overview, setOverview] = useState({ income: 0, spending: 0, savingsRate: 0, netWorth: 0 })
  const [categories, setCategories] = useState<Array<{ name: string; amount: number; percentage: number }>>([])
  const [recentTransactions, setRecentTransactions] = useState<Array<{
    id: string
    date: string
    description: string
    amount: number
    category: string
    isLargeExpense?: boolean
  }>>([])
  const [topInsights, setTopInsights] = useState<Array<{
    id: string
    type: 'alert' | 'warning' | 'success' | 'info'
    title: string
    description: string
  }>>([])
  const [history, setHistory] = useState<Array<{ month: string; income: number; spending: number }>>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    async function loadData() {
      setLoading(true)
      setError(null)
      try {
        const [overviewData, categoryData, txData, insightData, historyData] = await Promise.all([
          fetchOverview(),
          fetchCategoryBreakdown(),
          fetchTransactions({ limit: 8 }),
          fetchInsights(),
          fetchMonthlyHistory(6),
        ])

        setOverview({
          income: Number(overviewData?.income ?? 0),
          spending: Number(overviewData?.spending ?? 0),
          savingsRate: Number(overviewData?.savingsRate ?? 0),
          netWorth: Number(overviewData?.netWorth ?? 0),
        })
        setCategories((categoryData ?? []).slice(0, 8))
        setRecentTransactions((txData?.transactions ?? []).slice(0, 8))
        setTopInsights((insightData ?? []).slice(0, 3))
        setHistory(historyData ?? [])
      } catch (err: any) {
        setError(String(err?.message ?? err))
      } finally {
        setLoading(false)
      }
    }

    void loadData()
  }, [])

  const maxHistoryValue = useMemo(
    () => Math.max(1, ...history.map((h) => Math.max(h.income, h.spending))),
    [history],
  )

  const chartColors = ['#34d399', '#f87171', '#fbbf24', '#818cf8', '#22d3ee', '#fb7185']

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 animate-fade-in-up">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
          <p className="text-sm text-muted-foreground mt-1">Overview from your manual entries</p>
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <div className="w-1.5 h-1.5 rounded-full bg-primary animate-glow-pulse" />
          Updated just now
        </div>
      </div>

      {loading && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin" />
          Loading dashboard data...
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-coral/30 bg-coral/5 px-4 py-3 text-xs text-coral">
          {error}
        </div>
      )}

      {/* Stats row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          label="Income"
          value={formatCurrency(overview.income)}
          icon={<DollarSign className="w-4 h-4" />}
          trend={null}
          color="emerald"
          delay={0}
        />
        <StatCard
          label="Spending"
          value={formatCurrency(overview.spending)}
          icon={<Wallet className="w-4 h-4" />}
          trend={{ value: -4.2, label: 'vs last month' }}
          color="coral"
          delay={1}
        />
        <StatCard
          label="Savings Rate"
          value={`${overview.savingsRate}%`}
          icon={<PiggyBank className="w-4 h-4" />}
          trend={{ value: 3.1, label: 'vs last month' }}
          color="emerald"
          delay={2}
        />
        <StatCard
          label="Net Worth"
          value={formatCurrency(overview.netWorth)}
          icon={<TrendingUp className="w-4 h-4" />}
          trend={{ value: 2.8, label: 'vs last month' }}
          color="amber"
          delay={3}
        />
      </div>

      {/* Main grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5">
        {/* Monthly Income vs Spending chart */}
        <div className="lg:col-span-2 bg-card rounded-2xl border border-border p-5 sm:p-6 animate-fade-in-up stagger-4">
          <div className="flex items-center justify-between mb-6">
            <h2 className="font-semibold text-sm">Income vs Spending</h2>
            <div className="flex items-center gap-4 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <div className="w-2.5 h-2.5 rounded-sm bg-primary/60" />
                Income
              </span>
              <span className="flex items-center gap-1.5">
                <div className="w-2.5 h-2.5 rounded-sm bg-coral/60" />
                Spending
              </span>
            </div>
          </div>

          {/* Bar chart */}
          <div className="flex items-end gap-2 sm:gap-3 h-44">
            {history.map((month) => (
              <div key={month.month} className="flex-1 flex flex-col items-center gap-1">
                <div className="w-full flex gap-0.5 items-end h-36">
                  <div className="flex-1 flex flex-col justify-end">
                    <div
                      className="w-full bg-primary/25 rounded-t-md animate-grow-width"
                      style={{ height: `${(month.income / maxHistoryValue) * 100}%` }}
                    />
                  </div>
                  <div className="flex-1 flex flex-col justify-end">
                    <div
                      className="w-full bg-coral/30 rounded-t-md animate-grow-width"
                      style={{
                        height: `${(month.spending / maxHistoryValue) * 100}%`,
                        animationDelay: '200ms',
                      }}
                    />
                  </div>
                </div>
                <span className="text-[10px] text-muted-foreground font-medium">{month.month}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Spending Breakdown */}
        <div className="bg-card rounded-2xl border border-border p-5 sm:p-6 animate-fade-in-up stagger-5">
          <h2 className="font-semibold text-sm mb-5">Spending Breakdown</h2>

          {/* Donut representation */}
          <div className="relative w-32 h-32 mx-auto mb-5">
            <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
              {(() => {
                let cumulative = 0
                return categories.map((cat) => {
                  const dash = cat.percentage * 2.83
                  const gap = 283 - dash
                  const offset = cumulative * 2.83
                  cumulative += cat.percentage
                  return (
                    <circle
                      key={cat.name}
                      cx="50" cy="50" r="42"
                      fill="none"
                      stroke={chartColors[categories.indexOf(cat) % chartColors.length]}
                      strokeWidth="8"
                      strokeDasharray={`${dash} ${gap}`}
                      strokeDashoffset={-offset}
                      strokeLinecap="round"
                      className="opacity-80"
                    />
                  )
                })
              })()}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-lg font-bold">{formatCurrency(overview.spending)}</span>
              <span className="text-[10px] text-muted-foreground">total spent</span>
            </div>
          </div>

          {/* Category list */}
          <div className="space-y-2.5">
            {categories.slice(0, 5).map((cat) => (
              <div key={cat.name} className="flex items-center gap-3 text-xs">
                <div
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: chartColors[categories.indexOf(cat) % chartColors.length] }}
                />
                <span className="flex-1 text-muted-foreground">{cat.name}</span>
                <span className="font-medium">{formatCurrency(cat.amount)}</span>
                {cat.trend !== 0 && (
                  <span className={`flex items-center gap-0.5 ${cat.trend > 0 ? 'text-coral' : 'text-primary'}`}>
                    {cat.trend > 0 ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
                    {Math.abs(cat.trend)}%
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom grid */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 sm:gap-5">
        {/* Recent Transactions */}
        <div className="lg:col-span-3 bg-card rounded-2xl border border-border p-5 sm:p-6 animate-fade-in-up stagger-6">
          <div className="flex items-center justify-between mb-5">
            <h2 className="font-semibold text-sm">Recent Transactions</h2>
            <Link
              to="/transactions"
              className="text-xs text-primary hover:text-primary/80 font-medium flex items-center gap-1 transition-colors"
            >
              View all <ChevronRight className="w-3 h-3" />
            </Link>
          </div>
          <div className="space-y-1">
            {recentTransactions.map((tx) => (
              <div
                key={tx.id}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl transition-colors hover:bg-secondary/50 ${
                  tx.isLargeExpense ? 'ring-1 ring-coral/20 bg-coral/[0.03]' : ''
                }`}
              >
                <div className="w-8 h-8 rounded-lg flex items-center justify-center text-sm shrink-0 bg-secondary/60">
                  {tx.category === 'Income' ? '💰' : tx.category === 'Housing' ? '🏠' : tx.category === 'Food & Dining' ? '🍽' : tx.category === 'Shopping' ? '🛍' : tx.category === 'Transportation' ? '🚗' : tx.category === 'Utilities' ? '⚡' : tx.category === 'Subscriptions' ? '📱' : tx.category === 'Health' ? '💪' : tx.category === 'Debt Payment' ? '💳' : '📦'}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-medium truncate">{tx.description}</p>
                    {tx.isLargeExpense && (
                      <AlertTriangle className="w-3.5 h-3.5 text-coral shrink-0" />
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">{formatDate(tx.date)} &middot; {tx.category}</p>
                </div>
                <span className={`text-sm font-semibold tabular-nums ${tx.amount > 0 ? 'text-primary' : ''}`}>
                  {formatCurrency(tx.amount)}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Insights preview */}
        <div className="lg:col-span-2 bg-card rounded-2xl border border-border p-5 sm:p-6 animate-fade-in-up stagger-7">
          <div className="flex items-center justify-between mb-5">
            <h2 className="font-semibold text-sm flex items-center gap-2">
              <Lightbulb className="w-4 h-4 text-accent" />
              Insights
            </h2>
            <Link
              to="/insights"
              className="text-xs text-primary hover:text-primary/80 font-medium flex items-center gap-1 transition-colors"
            >
              View all <ChevronRight className="w-3 h-3" />
            </Link>
          </div>
          <div className="space-y-3">
            {topInsights.map((insight) => (
              <div
                key={insight.id}
                className="p-3.5 rounded-xl border border-border/50 bg-secondary/20"
              >
                <div className="flex items-start gap-2.5">
                  <div className={`mt-0.5 shrink-0 ${
                    insight.type === 'alert' ? 'text-coral' :
                    insight.type === 'warning' ? 'text-amber-accent' :
                    insight.type === 'success' ? 'text-primary' :
                    'text-chart-3'
                  }`}>
                    {insight.type === 'alert'
                      ? <AlertTriangle className="w-4 h-4" />
                      : insight.type === 'warning'
                        ? <Info className="w-4 h-4" />
                        : insight.type === 'success'
                          ? <CheckCircle2 className="w-4 h-4" />
                          : <Lightbulb className="w-4 h-4" />}
                  </div>
                  <div>
                    <p className="text-xs font-semibold mb-1">{insight.title}</p>
                    <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2">
                      {insight.description}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

function StatCard({ label, value, icon, trend, color, delay }: {
  label: string
  value: string
  icon: React.ReactNode
  trend: { value: number; label: string } | null
  color: 'emerald' | 'coral' | 'amber'
  delay: number
}) {
  const colorMap = {
    emerald: 'bg-primary/10 text-primary',
    coral: 'bg-coral/10 text-coral',
    amber: 'bg-amber-accent/10 text-amber-accent',
  }

  return (
    <div className={`animate-fade-in-up stagger-${delay} bg-card rounded-2xl border border-border p-4 sm:p-5 card-hover`}>
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs text-muted-foreground font-medium">{label}</span>
        <div className={`w-7 h-7 rounded-lg flex items-center justify-center ${colorMap[color]}`}>
          {icon}
        </div>
      </div>
      <p className="text-xl sm:text-2xl font-bold tabular-nums tracking-tight">{value}</p>
      {trend && (
        <div className="flex items-center gap-1 mt-2">
          {trend.value > 0 ? (
            <TrendingUp className="w-3 h-3 text-primary" />
          ) : (
            <TrendingDown className="w-3 h-3 text-coral" />
          )}
          <span className={`text-xs font-medium ${trend.value > 0 ? 'text-primary' : 'text-coral'}`}>
            {trend.value > 0 ? '+' : ''}{trend.value}%
          </span>
          <span className="text-xs text-muted-foreground">{trend.label}</span>
        </div>
      )}
    </div>
  )
}
