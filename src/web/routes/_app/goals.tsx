import { createFileRoute, Link } from '@tanstack/react-router'
import { useEffect, useMemo, useState } from 'react'
import {
  Target,
  Plus,
  TrendingUp,
  CheckCircle2,
  AlertTriangle,
  PiggyBank,
  CreditCard,
  X,
  Calendar,
  Pencil,
  Trash2,
  Loader2,
  Link2,
  Layers,
  SlidersHorizontal,
  ShieldCheck,
  Flame,
} from 'lucide-react'
import {
  createGoal,
  deleteGoal,
  fetchAccounts,
  fetchGoals,
  updateGoal,
  type AppAccount,
  type AppGoal,
  type GoalDebtScope,
  type GoalType,
} from '../../api'
import { formatCurrency, formatFullDate } from '../../lib/format'

export const Route = createFileRoute('/_app/goals')({
  component: GoalsPage,
})

function GoalsPage() {
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing] = useState<AppGoal | null>(null)
  const [goals, setGoals] = useState<AppGoal[]>([])
  const [accounts, setAccounts] = useState<AppAccount[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  async function refreshAll() {
    setLoading(true)
    setError(null)
    try {
      const [goalList, accountList] = await Promise.all([fetchGoals(), fetchAccounts()])
      setGoals(goalList)
      setAccounts(accountList)
    } catch (err: any) {
      setError(String(err?.response?.data?.error ?? err?.message ?? err))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void refreshAll()
  }, [])

  const creditCards = useMemo(
    () => accounts.filter((a) => a.type === 'credit_card'),
    [accounts],
  )

  async function handleDelete(id: number) {
    await deleteGoal(id)
    await refreshAll()
  }

  const totalTargeted = goals.reduce((s, g) => s + g.targetAmount, 0)
  const totalSaved = goals.reduce((s, g) => s + g.currentAmount, 0)
  const totalWeekly = goals.reduce((s, g) => s + g.weeklyContribution, 0)
  const overallProgress = totalTargeted > 0 ? Math.min(100, (totalSaved / totalTargeted) * 100) : 0

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 animate-fade-in-up">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2.5">
            <Target className="w-6 h-6 text-primary" />
            Goals
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Set savings targets or credit card payoff goals linked directly to your card balances.
          </p>
        </div>
        <button
          onClick={() => {
            setEditing(null)
            setShowModal(true)
          }}
          className="flex items-center gap-2 bg-primary text-primary-foreground px-4 py-2.5 rounded-xl text-xs font-semibold hover:opacity-90 transition-opacity active:scale-[0.98]"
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
              {formatCurrency(totalSaved)} completed of {formatCurrency(totalTargeted)} across {goals.length} goal
              {goals.length === 1 ? '' : 's'} &middot; {formatCurrency(totalWeekly)}/wk target
            </p>
          </div>
          <span className="text-2xl font-bold font-mono text-primary tabular-nums">
            {overallProgress.toFixed(1)}%
          </span>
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
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin" />
          Loading goals...
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-coral/30 bg-coral/5 px-4 py-3 text-xs text-coral">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {goals.map((goal, i) => (
          <GoalCard
            key={goal.id}
            goal={goal}
            index={i}
            onEdit={() => {
              setEditing(goal)
              setShowModal(true)
            }}
            onDelete={() => void handleDelete(goal.id)}
          />
        ))}
      </div>

      {!loading && goals.length === 0 && (
        <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center">
          <Target className="w-8 h-8 text-muted-foreground/35 mx-auto mb-3" />
          <p className="text-sm font-medium">No goals yet</p>
          <p className="text-xs text-muted-foreground mt-1">
            Add an emergency fund, vacation goal, or a credit card payoff goal linked to your cards.
          </p>
        </div>
      )}

      {showModal && (
        <GoalModal
          initial={editing}
          creditCards={creditCards}
          onClose={() => {
            setShowModal(false)
            setEditing(null)
          }}
          onSaved={async () => {
            setShowModal(false)
            setEditing(null)
            await refreshAll()
          }}
        />
      )}
    </div>
  )
}

function GoalCard({
  goal,
  index,
  onEdit,
  onDelete,
}: {
  goal: AppGoal
  index: number
  onEdit: () => void
  onDelete: () => void
}) {
  const isDebt = goal.type === 'debt_payoff'
  const isLinked = isDebt && goal.debtScope !== 'custom'
  const progress = goal.targetAmount > 0 ? Math.min(100, (goal.currentAmount / goal.targetAmount) * 100) : 0
  const remaining = isLinked
    ? Math.max(0, goal.currentDebtOwed ?? 0)
    : Math.max(0, goal.targetAmount - goal.currentAmount)
  const weeksLeft = goal.deadline
    ? Math.max(0, Math.ceil((new Date(`${goal.deadline}T00:00:00Z`).getTime() - Date.now()) / (1000 * 60 * 60 * 24 * 7)))
    : null
  const neededWeekly = weeksLeft !== null && weeksLeft > 0 ? remaining / weeksLeft : null

  const StatusIcon =
    goal.status === 'on_track' ? CheckCircle2 : goal.status === 'ahead' ? TrendingUp : AlertTriangle

  return (
    <div className={`animate-fade-in-up stagger-${Math.min(index + 2, 8)} bg-card rounded-2xl border border-border p-5 sm:p-6`}>
      <div className="flex items-start justify-between gap-2 mb-4">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              isDebt ? 'bg-coral/10' : 'bg-primary/10'
            }`}
          >
            {isDebt ? (
              <CreditCard className="w-5 h-5 text-coral" />
            ) : (
              <PiggyBank className="w-5 h-5 text-primary" />
            )}
          </div>
          <div className="min-w-0">
            <h3 className="font-semibold text-sm truncate">{goal.name}</h3>
            <div className="flex flex-wrap items-center gap-2 mt-0.5">
              {isLinked && (
                <span className="inline-flex items-center gap-1 rounded-md bg-coral/10 text-coral px-1.5 py-0.5 text-[10px] font-semibold">
                  <Link2 className="w-2.5 h-2.5" />
                  {goal.debtScope === 'all_credit_cards'
                    ? 'All Credit Cards'
                    : goal.linkedAccountName ?? 'Linked Card'}
                </span>
              )}
              <p className="text-xs text-muted-foreground flex items-center gap-1">
                <Calendar className="w-3 h-3" />
                {goal.deadline ? `Target ${formatFullDate(goal.deadline)} (${weeksLeft} wk left)` : 'No target date'}
              </p>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <div
            className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-semibold ${
              goal.status === 'behind'
                ? 'bg-amber-accent/10 text-amber-accent'
                : 'bg-primary/10 text-primary'
            }`}
          >
            <StatusIcon className="w-3 h-3" />
            {goal.status === 'on_track' ? 'On Track' : goal.status === 'ahead' ? 'Ahead' : 'Behind'}
          </div>
          <button
            onClick={onEdit}
            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary/60 transition-colors"
            title="Edit goal"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onDelete}
            className="p-1.5 rounded-lg text-muted-foreground hover:text-coral hover:bg-coral/10 transition-colors"
            title="Delete goal"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="mb-4">
        <div className="flex items-end justify-between mb-2">
          <div>
            <span className="text-xl font-bold font-mono tabular-nums">{formatCurrency(goal.currentAmount)}</span>
            <span className="text-[11px] text-muted-foreground ml-1.5">
              {isDebt ? 'paid off' : 'saved'}
            </span>
          </div>
          <span className="text-xs text-muted-foreground font-mono">
            {isLinked ? 'from ' : 'of '}
            {formatCurrency(goal.targetAmount)}
          </span>
        </div>
        <div className="w-full h-2.5 bg-secondary rounded-full overflow-hidden">
          <div
            className="h-full rounded-full animate-grow-width"
            style={{
              width: `${progress}%`,
              background: isDebt
                ? 'linear-gradient(90deg, #f87171, #fb923c)'
                : 'linear-gradient(90deg, oklch(0.74 0.18 163), oklch(0.72 0.15 185))',
            }}
          />
        </div>
        <div className="flex justify-between mt-1.5">
          <span className="text-[10px] text-muted-foreground">{progress.toFixed(1)}% complete</span>
          <span className="text-[10px] text-muted-foreground font-mono">
            {formatCurrency(remaining)} {isLinked ? 'still owed' : 'to go'}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 p-3 bg-secondary/30 rounded-xl">
        <div>
          <span className="text-[10px] text-muted-foreground block">Weekly target</span>
          <span className="text-sm font-semibold font-mono">{formatCurrency(goal.weeklyContribution)}</span>
          <span className="text-[10px] text-muted-foreground block">
            ~{formatCurrency(goal.monthlyContribution)}/mo
          </span>
        </div>
        <div>
          <span className="text-[10px] text-muted-foreground block">Needed/week</span>
          <span
            className={`text-sm font-semibold font-mono ${
              neededWeekly !== null && neededWeekly > goal.weeklyContribution
                ? 'text-amber-accent'
                : 'text-primary'
            }`}
          >
            {neededWeekly !== null ? formatCurrency(neededWeekly) : '—'}
          </span>
        </div>
      </div>

      {isLinked && (
        <p className="text-[11px] text-muted-foreground mt-3">
          Automatically updates whenever you change your credit card balance in{' '}
          <Link to="/accounts" className="text-primary hover:underline">Accounts</Link> or{' '}
          <Link to="/check-in" className="text-primary hover:underline">Weekly Check-In</Link>.
        </p>
      )}

      {neededWeekly !== null && neededWeekly > goal.weeklyContribution && remaining > 0 && (
        <div className="mt-3 p-3 bg-amber-accent/5 border border-amber-accent/15 rounded-xl">
          <p className="text-xs text-amber-accent flex items-start gap-2">
            <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
            <span>
              Add <strong>{formatCurrency(neededWeekly - goal.weeklyContribution)}/week</strong> more to hit this target on time.
            </span>
          </p>
        </div>
      )}
    </div>
  )
}

function GoalModal({
  initial,
  creditCards,
  onClose,
  onSaved,
}: {
  initial: AppGoal | null
  creditCards: AppAccount[]
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const [name, setName] = useState(initial?.name ?? '')
  const [type, setType] = useState<GoalType>(initial?.type ?? 'savings')
  const [debtScope, setDebtScope] = useState<GoalDebtScope>(initial?.debtScope ?? (creditCards.length > 0 ? 'account' : 'custom'))
  const [linkedAccountId, setLinkedAccountId] = useState<string>(
    initial?.linkedAccountId ? String(initial.linkedAccountId) : creditCards[0] ? String(creditCards[0].id) : '',
  )
  const [targetAmount, setTargetAmount] = useState(initial ? String(initial.targetAmount) : '')
  const [currentAmount, setCurrentAmount] = useState(initial ? String(initial.currentAmount) : '0')
  const [weeklyContribution, setWeeklyContribution] = useState(
    initial ? String(initial.weeklyContribution) : '',
  )
  const [deadline, setDeadline] = useState(initial?.deadline ?? '')
  const [commitmentAffirmed, setCommitmentAffirmed] = useState(false)
  const [showCommitmentModal, setShowCommitmentModal] = useState(false)
  const [saveAfterAffirm, setSaveAfterAffirm] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const allCardsBalance = creditCards.reduce((sum, c) => sum + Math.max(0, c.balance), 0)
  const selectedCard = creditCards.find((c) => String(c.id) === linkedAccountId) ?? null
  const isLinkedDebt = type === 'debt_payoff' && debtScope !== 'custom'

  const previewAmount = isLinkedDebt
    ? Number(targetAmount || '0') > 0
      ? Number(targetAmount)
      : debtScope === 'all_credit_cards'
        ? allCardsBalance
        : selectedCard?.balance ?? 0
    : Number(targetAmount || '0')

  function selectScope(nextScope: GoalDebtScope) {
    setDebtScope(nextScope)
    setFormError(null)
    if (nextScope === 'account' && selectedCard) {
      if (!name.trim()) setName(`Pay off ${selectedCard.name}`)
      setTargetAmount(String(selectedCard.balance))
    } else if (nextScope === 'all_credit_cards') {
      if (!name.trim()) setName('Pay off all credit cards')
      setTargetAmount(String(allCardsBalance))
    }
  }

  function validateForm(): number | null {
    if (!name.trim()) {
      setFormError('Please enter a goal name.')
      return null
    }
    if (type === 'debt_payoff' && debtScope === 'account' && !linkedAccountId) {
      setFormError('Select a credit card account or switch to Custom amount.')
      return null
    }

    const parsedTarget = Number(targetAmount || '0')
    if (!isLinkedDebt && (!Number.isFinite(parsedTarget) || parsedTarget <= 0)) {
      setFormError('Enter a target amount greater than 0.')
      return null
    }
    setFormError(null)
    return parsedTarget
  }

  async function saveGoal(parsedTarget: number) {
    setSaving(true)
    try {
      const payload = {
        name: name.trim(),
        type,
        debtScope: type === 'debt_payoff' ? debtScope : 'custom' as GoalDebtScope,
        linkedAccountId: type === 'debt_payoff' && debtScope === 'account' ? Number(linkedAccountId) : null,
        targetAmount: parsedTarget,
        currentAmount: isLinkedDebt ? undefined : Math.max(0, Number(currentAmount || '0')),
        weeklyContribution: Math.max(0, Number(weeklyContribution || '0')),
        deadline: deadline || null,
      }
      if (initial) {
        await updateGoal(initial.id, payload)
      } else {
        await createGoal(payload)
      }
      await onSaved()
    } catch (err: any) {
      setFormError(String(err?.response?.data?.error ?? err?.message ?? err))
    } finally {
      setSaving(false)
    }
  }

  async function handleSubmit() {
    const parsedTarget = validateForm()
    if (parsedTarget === null) return

    if (!initial && !commitmentAffirmed) {
      setSaveAfterAffirm(true)
      setShowCommitmentModal(true)
      return
    }

    await saveGoal(parsedTarget)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-xs" onClick={onClose} />
      <div className="relative bg-card border border-border rounded-2xl p-6 w-full max-w-md max-h-[90vh] overflow-y-auto animate-fade-in-up">
        <div className="flex items-center justify-between mb-5">
          <h2 className="font-bold">{initial ? 'Edit Goal' : 'Create New Goal'}</h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setType('savings')
                setCommitmentAffirmed(false)
                setFormError(null)
              }}
              className={`p-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-colors ${
                type === 'savings'
                  ? 'border-2 border-primary bg-primary/10 text-primary'
                  : 'border border-border bg-secondary/30 text-muted-foreground'
              }`}
            >
              <PiggyBank className="w-4 h-4" />
              Savings
            </button>
            <button
              type="button"
              onClick={() => {
                setType('debt_payoff')
                setCommitmentAffirmed(false)
                setFormError(null)
              }}
              className={`p-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-colors ${
                type === 'debt_payoff'
                  ? 'border-2 border-coral bg-coral/10 text-coral'
                  : 'border border-border bg-secondary/30 text-muted-foreground'
              }`}
            >
              <CreditCard className="w-4 h-4" />
              Debt Payoff
            </button>
          </div>

          {type === 'debt_payoff' && (
            <div className="space-y-3 rounded-xl border border-border bg-secondary/20 p-3.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground block">
                Track payoff against
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => selectScope('account')}
                  className={`flex flex-col items-center gap-1 py-2.5 px-2 rounded-lg text-[11px] font-semibold border transition-all ${
                    debtScope === 'account'
                      ? 'border-coral bg-coral/12 text-coral'
                      : 'border-border bg-background/50 text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  One Card
                </button>
                <button
                  type="button"
                  onClick={() => selectScope('all_credit_cards')}
                  className={`flex flex-col items-center gap-1 py-2.5 px-2 rounded-lg text-[11px] font-semibold border transition-all ${
                    debtScope === 'all_credit_cards'
                      ? 'border-coral bg-coral/12 text-coral'
                      : 'border-border bg-background/50 text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  All Cards
                </button>
                <button
                  type="button"
                  onClick={() => selectScope('custom')}
                  className={`flex flex-col items-center gap-1 py-2.5 px-2 rounded-lg text-[11px] font-semibold border transition-all ${
                    debtScope === 'custom'
                      ? 'border-coral bg-coral/12 text-coral'
                      : 'border-border bg-background/50 text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  Custom
                </button>
              </div>

              {debtScope === 'account' && (
                creditCards.length === 0 ? (
                  <p className="text-[11px] text-amber-accent">
                    No credit card accounts yet. Add one in{' '}
                    <Link to="/accounts" className="underline">Accounts</Link> or pick Custom amount.
                  </p>
                ) : (
                  <div>
                    <label className="text-[11px] text-muted-foreground block mb-1">Credit Card Account</label>
                    <select
                      value={linkedAccountId}
                      onChange={(e) => {
                        const val = e.target.value
                        setLinkedAccountId(val)
                        const card = creditCards.find((c) => String(c.id) === val)
                        if (card && !initial) {
                          setTargetAmount(String(card.balance))
                        }
                      }}
                      className="w-full bg-background/70 border border-border rounded-xl px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/30"
                    >
                      {creditCards.map((card) => (
                        <option key={card.id} value={String(card.id)}>
                          {card.name} — {formatCurrency(card.balance)} owed
                        </option>
                      ))}
                    </select>
                  </div>
                )
              )}

              {debtScope === 'all_credit_cards' && (
                <div className="flex items-center justify-between text-xs bg-background/50 border border-border rounded-lg px-3 py-2">
                  <span className="text-muted-foreground">
                    Combined balance ({creditCards.length} card{creditCards.length === 1 ? '' : 's'})
                  </span>
                  <span className="font-mono font-bold text-coral">{formatCurrency(allCardsBalance)}</span>
                </div>
              )}
            </div>
          )}

          <div>
            <label className="text-xs font-medium text-muted-foreground block mb-1.5">Goal Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={type === 'debt_payoff' ? 'e.g., Pay off Visa' : 'e.g., Emergency Fund'}
              className="w-full bg-secondary/50 border border-border rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/30"
              autoFocus
            />
          </div>

          <div className={`grid gap-3 ${isLinkedDebt ? 'grid-cols-1' : 'grid-cols-2'}`}>
            <div>
              <label className="text-xs font-medium text-muted-foreground block mb-1.5">
                {isLinkedDebt ? 'Starting Balance to Pay Off' : 'Target Amount'}
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                placeholder={isLinkedDebt ? 'Uses current card balance' : '10000'}
                value={targetAmount}
                onChange={(e) => setTargetAmount(e.target.value)}
                className="w-full bg-secondary/50 border border-border rounded-xl px-3 py-2.5 text-sm font-mono tabular-nums outline-none focus:ring-2 focus:ring-primary/30"
              />
              {isLinkedDebt && (
                <p className="text-[10px] text-muted-foreground mt-1">
                  Leave blank to start from today’s balance. Paid off = starting balance minus what you owe now.
                </p>
              )}
            </div>
            {!isLinkedDebt && (
              <div>
                <label className="text-xs font-medium text-muted-foreground block mb-1.5">
                  {type === 'debt_payoff' ? 'Paid Off So Far' : 'Current Saved'}
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="0"
                  value={currentAmount}
                  onChange={(e) => setCurrentAmount(e.target.value)}
                  className="w-full bg-secondary/50 border border-border rounded-xl px-3 py-2.5 text-sm font-mono tabular-nums outline-none focus:ring-2 focus:ring-primary/30"
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-muted-foreground block mb-1.5">Weekly Target</label>
              <input
                type="number"
                min="0"
                step="0.01"
                placeholder="100"
                value={weeklyContribution}
                onChange={(e) => setWeeklyContribution(e.target.value)}
                className="w-full bg-secondary/50 border border-border rounded-xl px-3 py-2.5 text-sm font-mono tabular-nums outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground block mb-1.5">
                Target Date (optional)
              </label>
              <input
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="w-full bg-secondary/50 border border-border rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
          </div>

          {!initial && (
            <div
              className={`rounded-xl border p-3.5 transition-colors ${
                commitmentAffirmed
                  ? type === 'debt_payoff'
                    ? 'border-coral/35 bg-coral/[0.06]'
                    : 'border-primary/35 bg-primary/[0.06]'
                  : 'border-border bg-secondary/25'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <label className="flex items-start gap-2.5 cursor-pointer flex-1">
                  <input
                    type="checkbox"
                    checked={commitmentAffirmed}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setSaveAfterAffirm(false)
                        setShowCommitmentModal(true)
                      } else {
                        setCommitmentAffirmed(false)
                      }
                    }}
                    className={`w-4 h-4 mt-0.5 rounded shrink-0 ${
                      type === 'debt_payoff' ? 'accent-rose-400' : 'accent-emerald-400'
                    }`}
                  />
                  <div>
                    <span className="text-xs font-semibold block leading-snug">
                      {commitmentAffirmed
                        ? 'Commitment affirmed'
                        : 'This is a new goal I am committing to'}
                    </span>
                    <span className="text-[11px] text-muted-foreground leading-snug">
                      {commitmentAffirmed
                        ? type === 'debt_payoff'
                          ? 'You acknowledged this debt and committed to becoming debt-free.'
                          : 'You made a commitment to stay disciplined for your financial future.'
                        : 'Check to read and affirm your commitment before creating this goal.'}
                    </span>
                  </div>
                </label>
                {commitmentAffirmed && (
                  <button
                    type="button"
                    onClick={() => {
                      setSaveAfterAffirm(false)
                      setShowCommitmentModal(true)
                    }}
                    className={`text-[11px] font-semibold shrink-0 hover:underline ${
                      type === 'debt_payoff' ? 'text-coral' : 'text-primary'
                    }`}
                  >
                    Re-read
                  </button>
                )}
              </div>
            </div>
          )}

          {formError && <p className="text-xs text-coral">{formError}</p>}

          <button
            type="button"
            onClick={() => void handleSubmit()}
            disabled={saving}
            className={`w-full py-3 rounded-xl font-bold text-sm hover:opacity-90 transition-opacity disabled:opacity-40 ${
              type === 'debt_payoff'
                ? 'bg-coral text-background'
                : 'bg-primary text-primary-foreground'
            }`}
          >
            {saving ? 'Saving...' : initial ? 'Save Changes' : 'Create Goal'}
          </button>
        </div>
      </div>

      {showCommitmentModal && (
        <CommitmentModal
          type={type}
          goalName={name.trim()}
          amount={previewAmount}
          saveOnConfirm={saveAfterAffirm}
          onClose={() => {
            setShowCommitmentModal(false)
            setSaveAfterAffirm(false)
          }}
          onConfirm={async () => {
            setCommitmentAffirmed(true)
            setShowCommitmentModal(false)
            if (saveAfterAffirm) {
              setSaveAfterAffirm(false)
              const parsedTarget = validateForm()
              if (parsedTarget !== null) {
                await saveGoal(parsedTarget)
              }
            }
          }}
        />
      )}
    </div>
  )
}

function CommitmentModal({
  type,
  goalName,
  amount,
  saveOnConfirm,
  onClose,
  onConfirm,
}: {
  type: GoalType
  goalName: string
  amount: number
  saveOnConfirm: boolean
  onClose: () => void
  onConfirm: () => Promise<void>
}) {
  const [checked, setChecked] = useState(false)
  const isDebt = type === 'debt_payoff'

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/75 backdrop-blur-sm" onClick={onClose} />
      <div
        className={`relative bg-card rounded-2xl p-6 sm:p-7 w-full max-w-md border shadow-2xl shadow-black/50 animate-fade-in-up ${
          isDebt ? 'border-coral/35' : 'border-primary/35'
        }`}
      >
        {/* Soft accent glow */}
        <div
          className={`pointer-events-none absolute -top-px left-8 right-8 h-px ${
            isDebt
              ? 'bg-gradient-to-r from-transparent via-coral/70 to-transparent'
              : 'bg-gradient-to-r from-transparent via-primary/70 to-transparent'
          }`}
        />

        <div className="flex items-start justify-between gap-3 mb-5">
          <div className="flex items-center gap-3">
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                isDebt ? 'bg-coral/12 text-coral' : 'bg-primary/12 text-primary'
              }`}
            >
              {isDebt ? <Flame className="w-5 h-5" /> : <ShieldCheck className="w-5 h-5" />}
            </div>
            <div>
              <p
                className={`text-[10px] font-semibold uppercase tracking-widest ${
                  isDebt ? 'text-coral' : 'text-primary'
                }`}
              >
                {isDebt ? 'Debt Freedom Pledge' : 'Financial Commitment'}
              </p>
              <h3 className="font-bold text-base leading-tight mt-0.5">
                {isDebt ? 'Break Free From This Debt' : 'Commit to Your Goal'}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {(goalName || amount > 0) && (
          <div className="rounded-xl bg-secondary/40 border border-border px-3.5 py-2.5 mb-5 flex items-center justify-between gap-3">
            <span className="text-xs font-semibold truncate">
              {goalName || (isDebt ? 'Debt Payoff Goal' : 'New Savings Goal')}
            </span>
            {amount > 0 && (
              <span
                className={`text-xs font-mono font-bold tabular-nums shrink-0 ${
                  isDebt ? 'text-coral' : 'text-primary'
                }`}
              >
                {formatCurrency(amount)}
              </span>
            )}
          </div>
        )}

        <blockquote
          className={`relative rounded-xl border-l-2 pl-4 pr-3 py-3 text-sm leading-relaxed text-foreground/95 mb-5 ${
            isDebt ? 'border-coral bg-coral/[0.04]' : 'border-primary bg-primary/[0.04]'
          }`}
        >
          {isDebt ? (
            <>
              &ldquo;I acknowledge that this debt will be paid off, and I will be financially free
              from the weight and chokehold it holds over my future. Freedom won&rsquo;t happen by
              accident &mdash; it will take discipline, patience, and honest choices every week.
              Even when progress feels slow or life gets expensive, I commit to chipping away until
              this balance hits zero.&rdquo;
            </>
          ) : (
            <>
              &ldquo;This is a financial goal that I intend to achieve. I know the only way to
              reach it will be through consistency and financial discipline. Wealth is not created
              instantly. I understand that life happens and there will be hardships along the way
              &mdash; and I commit to staying the course for my financial future.&rdquo;
            </>
          )}
        </blockquote>

        <label className="flex items-start gap-2.5 p-3 rounded-xl bg-secondary/30 border border-border cursor-pointer mb-5 hover:bg-secondary/45 transition-colors">
          <input
            type="checkbox"
            checked={checked}
            onChange={(e) => setChecked(e.target.checked)}
            className={`w-4 h-4 mt-0.5 rounded shrink-0 ${
              isDebt ? 'accent-rose-400' : 'accent-emerald-400'
            }`}
          />
          <span className="text-xs font-medium leading-snug">
            {isDebt
              ? 'I acknowledge this debt and commit to paying it down with discipline.'
              : 'I affirm this commitment to myself and my financial future.'}
          </span>
        </label>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl border border-border text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-secondary/50 transition-colors"
          >
            Go Back
          </button>
          <button
            type="button"
            disabled={!checked}
            onClick={() => void onConfirm()}
            className={`flex-1 py-2.5 rounded-xl text-xs font-bold transition-all active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed ${
              isDebt
                ? 'bg-coral text-background hover:opacity-90'
                : 'bg-primary text-primary-foreground hover:opacity-90'
            }`}
          >
            {saveOnConfirm
              ? isDebt
                ? 'I Commit & Create Debt Goal'
                : 'I Commit & Create Goal'
              : 'I Commit'}
          </button>
        </div>
      </div>
    </div>
  )
}
