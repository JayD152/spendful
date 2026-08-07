import { createFileRoute } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import {
  Target,
  Plus,
  TrendingUp,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  PiggyBank,
  CreditCard,
  X,
  Zap,
  Calendar,
} from 'lucide-react'
import {
  formatCurrency,
} from '../../lib/mock-data'
import { createGoal, fetchGoals } from '../../api'

type Goal = {
  id: string
  name: string
  targetAmount: number
  currentAmount: number
  deadline: string
  type: 'savings' | 'debt_payoff'
  status: 'on_track' | 'behind' | 'ahead'
  monthlyContribution: number
}

export const Route = createFileRoute('/_app/goals')({
  component: GoalsPage,
})

function GoalsPage() {
  const [showAddModal, setShowAddModal] = useState(false)
  const [goals, setGoals] = useState<Goal[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [newName, setNewName] = useState('')
  const [newType, setNewType] = useState<'savings' | 'debt_payoff'>('savings')
  const [newTargetAmount, setNewTargetAmount] = useState('')
  const [newCurrentAmount, setNewCurrentAmount] = useState('0')
  const [newMonthlyContribution, setNewMonthlyContribution] = useState('')
  const [newDeadline, setNewDeadline] = useState('')
  const [savingGoal, setSavingGoal] = useState(false)

  async function refreshGoals() {
    setLoading(true)
    setError(null)
    try {
      const data = await fetchGoals()
      setGoals((data ?? []) as Goal[])
    } catch (err: any) {
      setError(String(err?.message ?? err))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void refreshGoals()
  }, [])

  async function handleCreateGoal() {
    if (!newName.trim()) return
    const targetAmount = Number(newTargetAmount)
    const currentAmount = Number(newCurrentAmount)
    const monthlyContribution = Number(newMonthlyContribution)
    if (!Number.isFinite(targetAmount) || targetAmount <= 0) return
    if (!Number.isFinite(currentAmount) || currentAmount < 0) return
    if (!Number.isFinite(monthlyContribution) || monthlyContribution < 0) return
    if (!newDeadline) return

    setSavingGoal(true)
    try {
      await createGoal({
        name: newName.trim(),
        type: newType,
        targetAmount,
        currentAmount,
        monthlyContribution,
        deadline: newDeadline,
      })
      setShowAddModal(false)
      setNewName('')
      setNewType('savings')
      setNewTargetAmount('')
      setNewCurrentAmount('0')
      setNewMonthlyContribution('')
      setNewDeadline('')
      await refreshGoals()
    } finally {
      setSavingGoal(false)
    }
  }

  const totalTargeted = goals.reduce((s, g) => s + g.targetAmount, 0)
  const totalSaved = goals.reduce((s, g) => s + g.currentAmount, 0)
  const overallProgress = totalTargeted > 0 ? (totalSaved / totalTargeted) * 100 : 0

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 animate-fade-in-up">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Goals</h1>
          <p className="text-sm text-muted-foreground mt-1">Track your progress and plan your financial future</p>
        </div>
        <button
          onClick={() => setShowAddModal(true)}
          className="flex items-center gap-2 bg-primary text-primary-foreground px-4 py-2 rounded-xl text-xs font-semibold hover:opacity-90 transition-opacity active:scale-[0.98]"
        >
          <Plus className="w-3.5 h-3.5" />
          New Goal
        </button>
      </div>

      {/* Overall progress */}
      <div className="bg-card rounded-2xl border border-border p-5 sm:p-6 animate-fade-in-up stagger-1">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
          <div>
            <h2 className="font-semibold text-sm mb-1">Overall Progress</h2>
            <p className="text-xs text-muted-foreground">
              {formatCurrency(totalSaved)} saved toward {formatCurrency(totalTargeted)} across {goals.length} goals
            </p>
          </div>
          <span className="text-2xl font-bold text-primary tabular-nums">{overallProgress.toFixed(1)}%</span>
        </div>
        <div className="w-full h-3 bg-secondary rounded-full overflow-hidden">
          <div
            className="h-full rounded-full animate-grow-width"
            style={{
              width: `${overallProgress}%`,
              background: 'linear-gradient(90deg, oklch(0.74 0.18 163), oklch(0.72 0.15 185))',
            }}
          />
        </div>
      </div>

      {loading && (
        <div className="text-sm text-muted-foreground">Loading goals...</div>
      )}
      {error && (
        <div className="rounded-xl border border-coral/30 bg-coral/5 px-4 py-3 text-xs text-coral">
          {error}
        </div>
      )}

      {/* Goal cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {goals.map((goal, i) => (
          <GoalCard key={goal.id} goal={goal} index={i} />
        ))}
      </div>
      {!loading && goals.length === 0 && (
        <div className="rounded-2xl border border-border bg-card p-5 text-sm text-muted-foreground">
          No goals yet. Create one to start your monthly savings plan.
        </div>
      )}

      {/* Coaching section */}
      <div className="bg-card rounded-2xl border border-border p-5 sm:p-6 animate-fade-in-up stagger-6">
        <div className="flex items-center gap-2 mb-4">
          <Zap className="w-4 h-4 text-amber-accent" />
          <h2 className="font-semibold text-sm">Recommendations</h2>
        </div>
        <div className="space-y-3">
          <RecommendationItem
            icon={<PiggyBank className="w-4 h-4 text-primary" />}
            title="Boost your Emergency Fund"
            description="Increase your monthly contribution by $100 to reach your goal 6 weeks earlier. Redirect savings from reduced dining out."
          />
          <RecommendationItem
            icon={<CreditCard className="w-4 h-4 text-coral" />}
            title="Accelerate credit card payoff"
            description="Paying $500/month instead of $400 saves you $180 in interest and pays it off 2 months sooner."
          />
          <RecommendationItem
            icon={<Target className="w-4 h-4 text-amber-accent" />}
            title="Vacation fund needs attention"
            description="You need $340/month to reach your summer vacation goal on time. Consider setting up automatic transfers."
          />
        </div>
      </div>

      {/* Add goal modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60" onClick={() => setShowAddModal(false)} />
          <div className="relative bg-card border border-border rounded-2xl p-6 w-full max-w-md animate-fade-in-up">
            <div className="flex items-center justify-between mb-5">
              <h2 className="font-semibold">Create New Goal</h2>
              <button onClick={() => setShowAddModal(false)} className="text-muted-foreground hover:text-foreground">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="text-xs font-medium text-muted-foreground block mb-1.5">Goal Name</label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g., New Car Down Payment"
                  className="w-full bg-secondary/50 border border-border rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/30"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground block mb-1.5">Type</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => setNewType('savings')}
                    className={`p-3 rounded-xl text-sm font-medium flex items-center gap-2 transition-colors ${
                      newType === 'savings'
                        ? 'border-2 border-primary bg-primary/5'
                        : 'border border-border bg-secondary/30 text-muted-foreground hover:border-primary/30'
                    }`}
                  >
                    <PiggyBank className="w-4 h-4 text-primary" />
                    Savings
                  </button>
                  <button
                    onClick={() => setNewType('debt_payoff')}
                    className={`p-3 rounded-xl text-sm font-medium flex items-center gap-2 transition-colors ${
                      newType === 'debt_payoff'
                        ? 'border-2 border-primary bg-primary/5'
                        : 'border border-border bg-secondary/30 text-muted-foreground hover:border-primary/30'
                    }`}
                  >
                    <CreditCard className="w-4 h-4" />
                    Debt Payoff
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-muted-foreground block mb-1.5">Target Amount</label>
                  <input
                    type="number"
                    placeholder="5,000"
                    value={newTargetAmount}
                    onChange={(e) => setNewTargetAmount(e.target.value)}
                    className="w-full bg-secondary/50 border border-border rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/30"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground block mb-1.5">Current Amount</label>
                  <input
                    type="number"
                    placeholder="0"
                    value={newCurrentAmount}
                    onChange={(e) => setNewCurrentAmount(e.target.value)}
                    className="w-full bg-secondary/50 border border-border rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/30"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-muted-foreground block mb-1.5">Monthly Contribution</label>
                  <input
                    type="number"
                    placeholder="500"
                    value={newMonthlyContribution}
                    onChange={(e) => setNewMonthlyContribution(e.target.value)}
                    className="w-full bg-secondary/50 border border-border rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/30"
                  />
                </div>
                <div />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground block mb-1.5">Target Date</label>
                <input
                  type="date"
                  value={newDeadline}
                  onChange={(e) => setNewDeadline(e.target.value)}
                  className="w-full bg-secondary/50 border border-border rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/30"
                />
              </div>
              <button
                onClick={() => void handleCreateGoal()}
                disabled={savingGoal}
                className="w-full bg-primary text-primary-foreground py-3 rounded-xl font-semibold text-sm hover:opacity-90 transition-opacity disabled:opacity-50"
              >
                {savingGoal ? 'Creating...' : 'Create Goal'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function GoalCard({ goal, index }: { goal: Goal; index: number }) {
  const progress = (goal.currentAmount / goal.targetAmount) * 100
  const remaining = goal.targetAmount - goal.currentAmount
  const deadline = new Date(goal.deadline)
  const now = new Date('2026-02-22')
  const monthsLeft = Math.max(0,
    (deadline.getFullYear() - now.getFullYear()) * 12 + deadline.getMonth() - now.getMonth()
  )
  const neededMonthly = monthsLeft > 0 ? remaining / monthsLeft : remaining

  const isDebt = goal.type === 'debt_payoff'
  const StatusIcon = goal.status === 'on_track' ? CheckCircle2 :
    goal.status === 'ahead' ? TrendingUp : AlertTriangle

  return (
    <div className={`animate-fade-in-up stagger-${index + 2} bg-card rounded-2xl border border-border p-5 sm:p-6`}>
      <div className="flex items-start justify-between mb-4">
        <div className="flex items-center gap-3">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
            isDebt ? 'bg-coral/10' : 'bg-primary/10'
          }`}>
            {isDebt ? (
              <CreditCard className={`w-5 h-5 text-coral`} />
            ) : (
              <PiggyBank className={`w-5 h-5 text-primary`} />
            )}
          </div>
          <div>
            <h3 className="font-semibold text-sm">{goal.name}</h3>
            <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
              <Calendar className="w-3 h-3" />
              {monthsLeft} months remaining
            </p>
          </div>
        </div>
        <div className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-semibold ${
          goal.status === 'on_track' ? 'bg-primary/10 text-primary' :
          goal.status === 'ahead' ? 'bg-primary/10 text-primary' :
          'bg-amber-accent/10 text-amber-accent'
        }`}>
          <StatusIcon className="w-3 h-3" />
          {goal.status === 'on_track' ? 'On Track' : goal.status === 'ahead' ? 'Ahead' : 'Behind'}
        </div>
      </div>

      {/* Progress */}
      <div className="mb-4">
        <div className="flex items-end justify-between mb-2">
          <span className="text-xl font-bold tabular-nums">{formatCurrency(goal.currentAmount)}</span>
          <span className="text-xs text-muted-foreground">of {formatCurrency(goal.targetAmount)}</span>
        </div>
        <div className="w-full h-2.5 bg-secondary rounded-full overflow-hidden">
          <div
            className="h-full rounded-full animate-grow-width"
            style={{
              width: `${Math.min(progress, 100)}%`,
              background: isDebt
                ? 'linear-gradient(90deg, #f87171, #fb923c)'
                : 'linear-gradient(90deg, oklch(0.74 0.18 163), oklch(0.72 0.15 185))',
            }}
          />
        </div>
        <div className="flex justify-between mt-1.5">
          <span className="text-[10px] text-muted-foreground">{progress.toFixed(1)}% complete</span>
          <span className="text-[10px] text-muted-foreground">{formatCurrency(remaining)} to go</span>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 p-3 bg-secondary/30 rounded-xl">
        <div>
          <span className="text-[10px] text-muted-foreground block">Monthly contribution</span>
          <span className="text-sm font-semibold">{formatCurrency(goal.monthlyContribution)}</span>
        </div>
        <div>
          <span className="text-[10px] text-muted-foreground block">Needed/month</span>
          <span className={`text-sm font-semibold ${neededMonthly > goal.monthlyContribution ? 'text-amber-accent' : 'text-primary'}`}>
            {formatCurrency(neededMonthly)}
          </span>
        </div>
      </div>

      {goal.status === 'behind' && (
        <div className="mt-3 p-3 bg-amber-accent/5 border border-amber-accent/15 rounded-xl">
          <p className="text-xs text-amber-accent flex items-start gap-2">
            <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
            <span>
              You need to increase your monthly contribution by{' '}
              <strong>{formatCurrency(neededMonthly - goal.monthlyContribution)}</strong> to reach this goal on time.
            </span>
          </p>
        </div>
      )}
    </div>
  )
}

function RecommendationItem({ icon, title, description }: {
  icon: React.ReactNode
  title: string
  description: string
}) {
  return (
    <div className="flex items-start gap-3 p-3 rounded-xl hover:bg-secondary/30 transition-colors group cursor-pointer">
      <div className="w-8 h-8 rounded-lg bg-secondary/60 flex items-center justify-center shrink-0 mt-0.5">
        {icon}
      </div>
      <div className="flex-1">
        <p className="text-xs font-semibold mb-0.5">{title}</p>
        <p className="text-xs text-muted-foreground leading-relaxed">{description}</p>
      </div>
      <ArrowRight className="w-3.5 h-3.5 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity mt-1 shrink-0" />
    </div>
  )
}
