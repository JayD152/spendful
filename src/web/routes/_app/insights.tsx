import { createFileRoute } from '@tanstack/react-router'
import { useEffect, useMemo, useState } from 'react'
import {
  Lightbulb,
  AlertTriangle,
  CheckCircle2,
  Info,
  TrendingDown,
  Loader2,
  DollarSign,
  CreditCard,
  PiggyBank,
  Plus,
  Trash2,
} from 'lucide-react'
import { formatCurrency } from '../../lib/mock-data'
import {
  createRecurringExpense,
  deleteRecurringExpense,
  fetchAccounts,
  fetchCategoryBreakdown,
  fetchInsights,
  fetchOverview,
  fetchPlannerRecommendation,
  fetchRecurringExpenses,
} from '../../api'

type Insight = {
  id: string
  type: 'alert' | 'warning' | 'success' | 'info'
  title: string
  description: string
}

type RecurringExpense = {
  id: string
  name: string
  category: string
  amount: number
  dueDay: number
  priority: 'fixed' | 'essential' | 'flexible'
}

type PlannerRecommendation = {
  bankBalance: number
  allocations: {
    requiredExpenses: number
    flexibleExpenses: number
    debtPayments: number
    savingsGoals: number
    unallocatedCash: number
  }
  totals: {
    requiredExpenseTotal: number
    flexibleExpenseTotal: number
    totalMinPayments: number
  }
  debtPriority: Array<{
    id: string
    name: string
    dueDay: number
    dueInDays: number
    utilizationPct: number
    balance: number
    recommendedPayment: number
  }>
  savingsPlan: Array<{
    id: string
    name: string
    recommendedContribution: number
  }>
}

export const Route = createFileRoute('/_app/insights')({
  component: InsightsPage,
})

function InsightsPage() {
  const [filter, setFilter] = useState<'all' | 'alert' | 'warning' | 'success' | 'info'>('all')
  const [insights, setInsights] = useState<Insight[]>([])
  const [overview, setOverview] = useState({ income: 0, spending: 0, savingsRate: 0, netWorth: 0 })
  const [categories, setCategories] = useState<Array<{ name: string; amount: number; percentage: number }>>([])
  const [recurringExpenses, setRecurringExpenses] = useState<RecurringExpense[]>([])
  const [plan, setPlan] = useState<PlannerRecommendation | null>(null)
  const [plannerBankBalance, setPlannerBankBalance] = useState('')
  const [newRecurring, setNewRecurring] = useState({
    name: '',
    category: 'Housing',
    amount: '',
    dueDay: '',
    priority: 'essential' as 'fixed' | 'essential' | 'flexible',
  })
  const [savingRecurring, setSavingRecurring] = useState(false)
  const [totalDebt, setTotalDebt] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    async function loadData() {
      setLoading(true)
      setError(null)
      try {
        const [insightData, overviewData, categoryData, accounts, recurringData, plannerData] = await Promise.all([
          fetchInsights(),
          fetchOverview(),
          fetchCategoryBreakdown(),
          fetchAccounts(),
          fetchRecurringExpenses(),
          fetchPlannerRecommendation(),
        ])

        setInsights(insightData ?? [])
        setOverview({
          income: Number(overviewData?.income ?? 0),
          spending: Number(overviewData?.spending ?? 0),
          savingsRate: Number(overviewData?.savingsRate ?? 0),
          netWorth: Number(overviewData?.netWorth ?? 0),
        })
        setCategories(categoryData ?? [])
        setTotalDebt(
          (accounts ?? [])
            .filter((account: any) => account.type === 'credit_card' || account.type === 'loan')
            .reduce((sum: number, account: any) => sum + Math.abs(Number(account.balance ?? 0)), 0),
        )
        setRecurringExpenses(recurringData ?? [])
        setPlan(plannerData)
        setPlannerBankBalance(String(plannerData?.bankBalance ?? ''))
      } catch (err: any) {
        setError(String(err?.message ?? err))
      } finally {
        setLoading(false)
      }
    }
    void loadData()
  }, [])

  const filteredInsights = useMemo(
    () => insights.filter((insight) => filter === 'all' || insight.type === filter),
    [insights, filter],
  )

  const healthScore = Math.max(0, Math.min(100, Math.round(overview.savingsRate + (overview.netWorth > 0 ? 25 : 10))))
  const healthLabel =
    healthScore >= 80 ? 'Great' : healthScore >= 60 ? 'Good' : healthScore >= 40 ? 'Fair' : 'Needs Work'
  const topExpenseCategory = categories[0]?.name ?? 'N/A'

  async function refreshPlan(bankBalanceOverride?: number) {
    const nextPlan = await fetchPlannerRecommendation(bankBalanceOverride)
    setPlan(nextPlan)
  }

  async function handleAddRecurringExpense() {
    if (!newRecurring.name.trim()) return
    const amount = Number(newRecurring.amount)
    const dueDay = Number(newRecurring.dueDay)
    if (!Number.isFinite(amount) || amount <= 0) return
    if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) return

    setSavingRecurring(true)
    try {
      await createRecurringExpense({
        name: newRecurring.name.trim(),
        category: newRecurring.category,
        amount,
        dueDay,
        priority: newRecurring.priority,
      })
      const updated = await fetchRecurringExpenses()
      setRecurringExpenses(updated)
      await refreshPlan(Number(plannerBankBalance || '0'))
      setNewRecurring({
        name: '',
        category: 'Housing',
        amount: '',
        dueDay: '',
        priority: 'essential',
      })
    } finally {
      setSavingRecurring(false)
    }
  }

  async function handleDeleteRecurringExpense(id: string) {
    await deleteRecurringExpense(id)
    const updated = await fetchRecurringExpenses()
    setRecurringExpenses(updated)
    await refreshPlan(Number(plannerBankBalance || '0'))
  }

  async function handleRecalculatePlan() {
    const parsed = Number(plannerBankBalance)
    const override = Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined
    await refreshPlan(override)
  }

  return (
    <div className="space-y-6">
      <div className="animate-fade-in-up">
        <h1 className="text-2xl font-bold tracking-tight">Financial Insights</h1>
        <p className="text-sm text-muted-foreground mt-1">Generated from your manual account data</p>
      </div>

      {loading && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin" />
          Analyzing your latest account activity...
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-coral/30 bg-coral/5 px-4 py-3 text-xs text-coral">
          {error}
        </div>
      )}

      <div className="bg-card rounded-2xl border border-border p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-6">
          <div className="relative w-28 h-28 shrink-0">
            <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
              <circle cx="50" cy="50" r="42" fill="none" stroke="oklch(0.21 0.01 265)" strokeWidth="6" />
              <circle
                cx="50"
                cy="50"
                r="42"
                fill="none"
                stroke="url(#scoreGradient)"
                strokeWidth="6"
                strokeLinecap="round"
                strokeDasharray={`${healthScore * 2.64} ${264 - healthScore * 2.64}`}
              />
              <defs>
                <linearGradient id="scoreGradient" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="oklch(0.74 0.18 163)" />
                  <stop offset="100%" stopColor="oklch(0.72 0.15 185)" />
                </linearGradient>
              </defs>
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-2xl font-bold">{healthScore}</span>
              <span className="text-[10px] text-muted-foreground font-medium">{healthLabel}</span>
            </div>
          </div>
          <div className="flex-1 space-y-3">
            <HealthFactor label="Savings Rate" value={`${overview.savingsRate.toFixed(1)}%`} />
            <HealthFactor label="Monthly Income" value={formatCurrency(overview.income)} />
            <HealthFactor label="Monthly Spending" value={formatCurrency(overview.spending)} />
            <HealthFactor label="Net Worth" value={formatCurrency(overview.netWorth)} />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <QuickStat icon={<DollarSign className="w-4 h-4 text-primary" />} label="Monthly Savings" value={formatCurrency(overview.income - overview.spending)} />
        <QuickStat icon={<CreditCard className="w-4 h-4 text-coral" />} label="Total Debt" value={formatCurrency(totalDebt)} />
        <QuickStat icon={<TrendingDown className="w-4 h-4 text-primary" />} label="Top Expense" value={topExpenseCategory} />
        <QuickStat icon={<PiggyBank className="w-4 h-4 text-amber-accent" />} label="Savings Rate" value={`${overview.savingsRate.toFixed(1)}%`} />
      </div>

      <div className="bg-card rounded-2xl border border-border p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h2 className="font-semibold text-sm">Monthly Cashflow Plan</h2>
            <p className="text-xs text-muted-foreground mt-1">
              Prioritizes required bills, high-utilization cards, then savings goals.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min="0"
              step="0.01"
              value={plannerBankBalance}
              onChange={(e) => setPlannerBankBalance(e.target.value)}
              placeholder="Bank balance"
              className="w-40 bg-secondary/50 border border-border rounded-xl px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-primary/30"
            />
            <button
              onClick={() => void handleRecalculatePlan()}
              className="px-3 py-2 rounded-xl text-xs font-semibold bg-primary text-primary-foreground hover:opacity-90 transition-opacity"
            >
              Recalculate
            </button>
          </div>
        </div>

        {plan && (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              <PlanStat label="Required Bills" value={formatCurrency(plan.allocations.requiredExpenses)} />
              <PlanStat label="Debt Payments" value={formatCurrency(plan.allocations.debtPayments)} />
              <PlanStat label="Savings Goals" value={formatCurrency(plan.allocations.savingsGoals)} />
              <PlanStat label="Flexible Spend" value={formatCurrency(plan.allocations.flexibleExpenses)} />
              <PlanStat label="Unallocated" value={formatCurrency(plan.allocations.unallocatedCash)} />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div className="rounded-xl border border-border p-3">
                <p className="text-xs font-semibold mb-2">Payoff Priority (By Utilization + Due Date)</p>
                <div className="space-y-2">
                  {plan.debtPriority.length === 0 && (
                    <p className="text-xs text-muted-foreground">No credit cards available for prioritization.</p>
                  )}
                  {plan.debtPriority.map((card) => (
                    <div key={card.id} className="flex items-center justify-between gap-2 text-xs">
                      <div>
                        <p className="font-medium">{card.name}</p>
                        <p className="text-muted-foreground">
                          {card.utilizationPct}% utilized, due in {card.dueInDays} days
                        </p>
                      </div>
                      <span className="font-semibold tabular-nums">{formatCurrency(card.recommendedPayment)}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-border p-3">
                <p className="text-xs font-semibold mb-2">Savings Contributions</p>
                <div className="space-y-2">
                  {plan.savingsPlan.length === 0 && (
                    <p className="text-xs text-muted-foreground">No savings goals added yet.</p>
                  )}
                  {plan.savingsPlan.map((goal) => (
                    <div key={goal.id} className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium">{goal.name}</span>
                      <span className="font-semibold tabular-nums">{formatCurrency(goal.recommendedContribution)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      <div className="bg-card rounded-2xl border border-border p-5 sm:p-6 space-y-4">
        <div>
          <h2 className="font-semibold text-sm">Recurring Expenses & Budget Base</h2>
          <p className="text-xs text-muted-foreground mt-1">
            Add monthly recurring costs like rent, groceries, gas, subscriptions, and utilities.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
          <input
            type="text"
            value={newRecurring.name}
            onChange={(e) => setNewRecurring((prev) => ({ ...prev, name: e.target.value }))}
            placeholder="Expense name"
            className="bg-secondary/50 border border-border rounded-xl px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-primary/30"
          />
          <input
            type="text"
            value={newRecurring.category}
            onChange={(e) => setNewRecurring((prev) => ({ ...prev, category: e.target.value }))}
            placeholder="Category"
            className="bg-secondary/50 border border-border rounded-xl px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-primary/30"
          />
          <input
            type="number"
            min="0"
            step="0.01"
            value={newRecurring.amount}
            onChange={(e) => setNewRecurring((prev) => ({ ...prev, amount: e.target.value }))}
            placeholder="Amount"
            className="bg-secondary/50 border border-border rounded-xl px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-primary/30"
          />
          <input
            type="number"
            min="1"
            max="31"
            value={newRecurring.dueDay}
            onChange={(e) => setNewRecurring((prev) => ({ ...prev, dueDay: e.target.value }))}
            placeholder="Due day"
            className="bg-secondary/50 border border-border rounded-xl px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-primary/30"
          />
          <select
            value={newRecurring.priority}
            onChange={(e) => setNewRecurring((prev) => ({ ...prev, priority: e.target.value as 'fixed' | 'essential' | 'flexible' }))}
            className="bg-secondary/50 border border-border rounded-xl px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-primary/30"
          >
            <option value="fixed">Fixed</option>
            <option value="essential">Essential</option>
            <option value="flexible">Flexible</option>
          </select>
        </div>

        <button
          onClick={() => void handleAddRecurringExpense()}
          disabled={savingRecurring}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-primary text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-50"
        >
          <Plus className="w-3.5 h-3.5" />
          {savingRecurring ? 'Adding...' : 'Add Recurring Expense'}
        </button>

        <div className="space-y-2">
          {recurringExpenses.map((expense) => (
            <div key={expense.id} className="rounded-xl border border-border px-3 py-2.5 flex items-center justify-between gap-3">
              <div className="text-xs">
                <p className="font-medium">{expense.name}</p>
                <p className="text-muted-foreground">
                  {expense.category} • {formatCurrency(expense.amount)} • Due day {expense.dueDay} • {expense.priority}
                </p>
              </div>
              <button
                onClick={() => void handleDeleteRecurringExpense(expense.id)}
                className="p-1.5 rounded-lg text-muted-foreground hover:text-coral hover:bg-coral/10 transition-colors"
                title="Delete recurring expense"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
          {!loading && recurringExpenses.length === 0 && (
            <p className="text-xs text-muted-foreground">No recurring expenses added yet.</p>
          )}
        </div>
      </div>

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

      <div className="space-y-3">
        {filteredInsights.map((insight) => (
          <InsightCard key={insight.id} insight={insight} />
        ))}
        {!loading && filteredInsights.length === 0 && (
          <div className="rounded-xl border border-border bg-card px-4 py-6 text-sm text-muted-foreground">
            No insights yet. Add accounts and transactions to generate them.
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
    alert: 'text-coral border-coral/20 bg-coral/[0.03]',
    warning: 'text-amber-accent border-amber-accent/20 bg-amber-accent/[0.03]',
    success: 'text-primary border-primary/20 bg-primary/[0.03]',
    info: 'text-chart-3 border-chart-3/20 bg-chart-3/[0.03]',
  }
  const iconColorMap = {
    alert: 'text-coral bg-coral/10',
    warning: 'text-amber-accent bg-amber-accent/10',
    success: 'text-primary bg-primary/10',
    info: 'text-chart-3 bg-chart-3/10',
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
          <p className="text-xs text-muted-foreground leading-relaxed mt-1.5">{insight.description}</p>
        </div>
      </div>
    </div>
  )
}

function HealthFactor({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center gap-3">
      <div className="w-1.5 h-1.5 rounded-full shrink-0 bg-primary" />
      <span className="text-xs font-medium flex-1">{label}</span>
      <span className="text-xs font-semibold tabular-nums">{value}</span>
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
      <p className="text-lg font-bold tabular-nums">{value}</p>
    </div>
  )
}

function PlanStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border bg-secondary/20 px-3 py-2.5">
      <p className="text-[10px] text-muted-foreground">{label}</p>
      <p className="text-sm font-semibold tabular-nums mt-0.5">{value}</p>
    </div>
  )
}
