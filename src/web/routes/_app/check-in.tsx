import { createFileRoute, Link } from '@tanstack/react-router'
import { useEffect, useMemo, useState } from 'react'
import {
  ClipboardCheck,
  History,
  Plus,
  Trash2,
  Landmark,
  CreditCard,
  Target,
  Repeat,
  DollarSign,
  CheckCircle2,
  Loader2,
  Calendar,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  Link2,
  PiggyBank,
  Clock,
} from 'lucide-react'
import {
  deleteCheckin,
  fetchCheckins,
  fetchLatestCheckinState,
  savePaySettings,
  submitWeeklyCheckin,
  type AppSubscription,
  type CheckinComparison,
  type CheckinItemDiff,
  type CheckinSchedule,
  type GoalDebtScope,
  type GoalType,
  type PayFrequency,
  type WeeklyCheckin,
} from '../../api'
import { DeltaPill } from '../../components/DeltaPill'
import { formatCurrency, formatFullDate, formatShortDate, todayIso } from '../../lib/format'

export const Route = createFileRoute('/_app/check-in')({
  component: CheckInPage,
})

type DraftBank = {
  key: string
  id?: number
  name: string
  institution: string
  type: 'checking' | 'savings'
  balance: string
  mask: string
}

type DraftDebt = {
  key: string
  id?: number
  name: string
  institution: string
  type: 'credit_card' | 'loan'
  balance: string
  maxLimit: string
  dueDay: string
  mask: string
}

type DraftGoal = {
  key: string
  id?: number
  name: string
  type: GoalType
  debtScope: GoalDebtScope
  linkedAccountId: number | null
  linkedAccountName: string | null
  targetAmount: string
  currentAmount: string
  weeklyContribution: string
  deadline: string
}

type BillCheckState = {
  paid: boolean
  paidAmount: string
  deductFromBalance: boolean
}

function num(val: string): number {
  const n = Number(val)
  return Number.isFinite(n) ? n : 0
}

function diffDaysUtc(fromIso: string, toIso: string): number {
  const from = new Date(`${fromIso}T00:00:00Z`).getTime()
  const to = new Date(`${toIso}T00:00:00Z`).getTime()
  return Math.round((to - from) / (1000 * 60 * 60 * 24))
}

function formatDueRelative(days: number): string {
  if (days < -1) return `Due ${Math.abs(days)} days ago`
  if (days === -1) return 'Due yesterday'
  if (days === 0) return 'Due today'
  if (days === 1) return 'Due tomorrow'
  return `Due in ${days} days`
}

function uid() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
}

function CheckInPage() {
  const [tab, setTab] = useState<'entry' | 'history'>('entry')
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [previousCheckin, setPreviousCheckin] = useState<WeeklyCheckin | null>(null)
  const [hasCurrentWeekCheckin, setHasCurrentWeekCheckin] = useState(false)
  const [schedule, setSchedule] = useState<CheckinSchedule | null>(null)
  const [daysSinceLastCheckin, setDaysSinceLastCheckin] = useState<number | null>(null)
  const [history, setHistory] = useState<WeeklyCheckin[]>([])
  const [expandedId, setExpandedId] = useState<number | null>(null)

  const [savedResult, setSavedResult] = useState<{
    checkin: WeeklyCheckin
    previous: WeeklyCheckin | null
    comparison: CheckinComparison | null
  } | null>(null)

  // Draft form state
  const [checkinDate, setCheckinDate] = useState(todayIso())
  const [checkinDay, setCheckinDay] = useState(0)
  const [savingDay, setSavingDay] = useState(false)
  const [payFrequency, setPayFrequency] = useState<PayFrequency>('weekly')
  const [payAmount, setPayAmount] = useState('')
  const [gotPaidThisWeek, setGotPaidThisWeek] = useState(true)
  const [notes, setNotes] = useState('')
  const [banks, setBanks] = useState<DraftBank[]>([])
  const [debts, setDebts] = useState<DraftDebt[]>([])
  const [goals, setGoals] = useState<DraftGoal[]>([])
  const [allSubscriptions, setAllSubscriptions] = useState<AppSubscription[]>([])
  const [billChecks, setBillChecks] = useState<Record<number, BillCheckState>>({})

  async function loadAll() {
    setLoading(true)
    setError(null)
    try {
      const [latestState, historyList] = await Promise.all([
        fetchLatestCheckinState(),
        fetchCheckins(),
      ])

      setPreviousCheckin(latestState.latest)
      setHasCurrentWeekCheckin(latestState.hasCurrentWeekCheckin)
      setSchedule(latestState.schedule)
      setDaysSinceLastCheckin(latestState.daysSinceLastCheckin)
      setHistory(historyList)

      setCheckinDay(latestState.paySettings.checkinDay ?? 0)
      setPayFrequency(latestState.paySettings.payFrequency)
      setPayAmount(latestState.paySettings.payAmount > 0 ? String(latestState.paySettings.payAmount) : '')
      setGotPaidThisWeek(true)

      const bankAccounts = latestState.accounts.filter((a) => a.type === 'checking' || a.type === 'savings')
      const debtAccounts = latestState.accounts.filter((a) => a.type === 'credit_card' || a.type === 'loan')

      setBanks(
        bankAccounts.map((a) => ({
          key: `b-${a.id}`,
          id: a.id,
          name: a.name,
          institution: a.institution,
          type: a.type as 'checking' | 'savings',
          balance: String(a.balance),
          mask: a.mask || '',
        })),
      )

      setDebts(
        debtAccounts.map((a) => ({
          key: `d-${a.id}`,
          id: a.id,
          name: a.name,
          institution: a.institution,
          type: a.type as 'credit_card' | 'loan',
          balance: String(a.balance),
          maxLimit: a.maxLimit ? String(a.maxLimit) : '',
          dueDay: a.dueDay ? String(a.dueDay) : '',
          mask: a.mask || '',
        })),
      )

      setGoals(
        latestState.goals.map((g) => ({
          key: `g-${g.id}`,
          id: g.id,
          name: g.name,
          type: g.type,
          debtScope: g.debtScope,
          linkedAccountId: g.linkedAccountId,
          linkedAccountName: g.linkedAccountName,
          targetAmount: String(g.targetAmount),
          currentAmount: String(g.currentAmount),
          weeklyContribution: String(g.weeklyContribution),
          deadline: g.deadline || '',
        })),
      )

      setAllSubscriptions(latestState.subscriptions)
      const initialChecks: Record<number, BillCheckState> = {}
      for (const s of latestState.subscriptions) {
        initialChecks[s.id] = {
          paid: false,
          paidAmount: String(s.amount),
          deductFromBalance: false,
        }
      }
      setBillChecks(initialChecks)
    } catch (err: any) {
      setError(String(err?.response?.data?.error ?? err?.message ?? err))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadAll()
  }, [])

  // Subscriptions due within [-30 days .. +7 days] of the chosen check-in date
  const dueSubscriptions = useMemo(() => {
    return allSubscriptions
      .filter((s) => s.isActive)
      .map((s) => ({
        sub: s,
        daysRelative: diffDaysUtc(checkinDate, s.nextBillingDate),
      }))
      .filter((item) => item.daysRelative <= 7 && item.daysRelative >= -30)
      .sort((a, b) => a.daysRelative - b.daysRelative)
  }, [allSubscriptions, checkinDate])

  const laterSubscriptionsCount = useMemo(() => {
    return allSubscriptions.filter((s) => s.isActive && diffDaysUtc(checkinDate, s.nextBillingDate) > 7).length
  }, [allSubscriptions, checkinDate])

  // Compute live linked goal progress straight from the debt inputs in Section 3
  const liveDebtById = useMemo(() => {
    const map = new Map<number, number>()
    for (const d of debts) {
      if (d.id) map.set(d.id, Math.abs(num(d.balance)))
    }
    return map
  }, [debts])

  const liveAllCardsDebt = useMemo(() => {
    return debts
      .filter((d) => d.type === 'credit_card' && d.name.trim())
      .reduce((sum, d) => sum + Math.abs(num(d.balance)), 0)
  }, [debts])

  function resolveGoalAmounts(g: DraftGoal): { current: number; target: number; owed: number | null; isLinked: boolean } {
    const target = Math.max(0, num(g.targetAmount))
    if (g.type === 'debt_payoff' && g.debtScope === 'account' && g.linkedAccountId) {
      const owed = liveDebtById.get(g.linkedAccountId) ?? 0
      const effectiveTarget = target > 0 ? target : owed
      return { current: Math.max(0, effectiveTarget - owed), target: effectiveTarget, owed, isLinked: true }
    }
    if (g.type === 'debt_payoff' && g.debtScope === 'all_credit_cards') {
      const owed = liveAllCardsDebt
      const effectiveTarget = target > 0 ? target : owed
      return { current: Math.max(0, effectiveTarget - owed), target: effectiveTarget, owed, isLinked: true }
    }
    return { current: Math.max(0, num(g.currentAmount)), target, owed: null, isLinked: false }
  }

  // Live totals & delta preview
  const live = useMemo(() => {
    const rawBankTotal = banks.filter((b) => b.name.trim()).reduce((s, b) => s + num(b.balance), 0)
    const billDeduction = dueSubscriptions.reduce((sum, { sub }) => {
      const st = billChecks[sub.id]
      if (!st?.paid || !st.deductFromBalance) return sum
      return sum + Math.max(0, num(st.paidAmount))
    }, 0)
    const paidBillsTotal = dueSubscriptions.reduce((sum, { sub }) => {
      const st = billChecks[sub.id]
      if (!st?.paid) return sum
      return sum + Math.max(0, num(st.paidAmount))
    }, 0)
    const unpaidDueTotal = dueSubscriptions.reduce((sum, { sub }) => {
      const st = billChecks[sub.id]
      if (st?.paid) return sum
      return sum + sub.amount
    }, 0)

    const bankTotal = rawBankTotal - billDeduction
    const debtTotal = debts.filter((d) => d.name.trim()).reduce((s, d) => s + Math.abs(num(d.balance)), 0)
    const netWorth = bankTotal - debtTotal
    const payVal = Math.max(0, num(payAmount))
    const weeklyPay = payFrequency === 'biweekly' ? payVal / 2 : payVal
    const payReceived = gotPaidThisWeek ? payVal : 0

    const prev = previousCheckin
    const bankDelta = prev ? bankTotal - prev.totalBankBalance : null
    const debtDelta = prev ? debtTotal - prev.totalDebt : null
    const nwDelta = prev ? netWorth - prev.netWorth : null
    const impliedSpending = prev && nwDelta !== null ? payReceived - nwDelta : null

    return {
      rawBankTotal,
      billDeduction,
      paidBillsTotal,
      unpaidDueTotal,
      bankTotal,
      debtTotal,
      netWorth,
      weeklyPay,
      payReceived,
      bankDelta,
      debtDelta,
      nwDelta,
      impliedSpending,
    }
  }, [banks, debts, dueSubscriptions, billChecks, payAmount, payFrequency, gotPaidThisWeek, previousCheckin])

  async function handleSubmit() {
    setError(null)
    setSubmitting(true)
    try {
      const paidSubscriptions = dueSubscriptions
        .filter(({ sub }) => billChecks[sub.id]?.paid)
        .map(({ sub }) => {
          const st = billChecks[sub.id]!
          return {
            id: sub.id,
            paidAmount: Math.max(0, num(st.paidAmount)),
            deductFromBalance: st.deductFromBalance,
          }
        })

      const result = await submitWeeklyCheckin({
        checkinDate,
        checkinDay,
        payAmount: Math.max(0, num(payAmount)),
        payFrequency,
        gotPaidThisWeek,
        notes: notes.trim() || undefined,
        bankAccounts: banks
          .filter((b) => b.name.trim())
          .map((b) => ({
            id: b.id,
            name: b.name.trim(),
            institution: b.institution.trim() || 'Bank',
            type: b.type,
            balance: num(b.balance),
            mask: b.mask.trim() || undefined,
          })),
        debts: debts
          .filter((d) => d.name.trim())
          .map((d) => ({
            id: d.id,
            name: d.name.trim(),
            institution: d.institution.trim() || 'Lender',
            type: d.type,
            balance: Math.abs(num(d.balance)),
            maxLimit: d.type === 'credit_card' && num(d.maxLimit) > 0 ? num(d.maxLimit) : undefined,
            dueDay: d.type === 'credit_card' && num(d.dueDay) >= 1 ? Math.floor(num(d.dueDay)) : undefined,
            mask: d.mask.trim() || undefined,
          })),
        goals: goals
          .filter((g) => g.name.trim())
          .map((g) => {
            const resolved = resolveGoalAmounts(g)
            return {
              id: g.id,
              name: g.name.trim(),
              type: g.type,
              debtScope: g.debtScope,
              linkedAccountId: g.linkedAccountId,
              targetAmount: resolved.target,
              currentAmount: resolved.current,
              weeklyContribution: Math.max(0, num(g.weeklyContribution)),
              deadline: g.deadline || null,
            }
          }),
        paidSubscriptions,
      })

      setSavedResult(result)
      setNotes('')
      await loadAll()
    } catch (err: any) {
      setError(String(err?.response?.data?.error ?? err?.message ?? err))
    } finally {
      setSubmitting(false)
    }
  }

  async function handleDeleteHistoryItem(id: number) {
    try {
      await deleteCheckin(id)
      await loadAll()
    } catch (err: any) {
      setError(String(err?.response?.data?.error ?? err?.message ?? err))
    }
  }

  const creditCards = debts.filter((d) => d.type === 'credit_card' && d.id)

  return (
    <div className="space-y-6 pb-28">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 animate-fade-in-up">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2.5">
            <ClipboardCheck className="w-6 h-6 text-primary" />
            Weekly Check-In
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            {previousCheckin
              ? `Last logged ${formatFullDate(previousCheckin.checkinDate)}${
                  daysSinceLastCheckin !== null ? ` (${daysSinceLastCheckin}d ago)` : ''
                } · Pre-filled from your latest balances`
              : 'Enter your pay, accounts, debts, and goals to start comparing week to week.'}
          </p>
        </div>

        <div className="flex items-center gap-1.5 bg-card border border-border rounded-xl p-1 self-start sm:self-auto">
          <button
            onClick={() => setTab('entry')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              tab === 'entry' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            Log Week
          </button>
          <button
            onClick={() => setTab('history')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              tab === 'history' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            History ({history.length})
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-coral/30 bg-coral/8 px-4 py-3 text-xs text-coral flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}

      {/* Post-save Comparison Banner */}
      {savedResult && tab === 'entry' && (
        <div className="bg-card border border-primary/30 rounded-2xl p-5 sm:p-6 space-y-5 animate-fade-in-up">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary/15 flex items-center justify-center">
                <CheckCircle2 className="w-5 h-5 text-primary" />
              </div>
              <div>
                <h2 className="font-bold text-base">Check-in saved for {formatFullDate(savedResult.checkin.checkinDate)}</h2>
                <p className="text-xs text-muted-foreground">
                  {savedResult.comparison
                    ? `Compared against ${formatFullDate(savedResult.comparison.previousCheckinDate)} (${savedResult.comparison.daysBetween} days earlier)`
                    : 'Baseline snapshot saved — next week will automatically calculate your changes.'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Link to="/dashboard" className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline">
                View Dashboard <ArrowRight className="w-3.5 h-3.5" />
              </Link>
              <button onClick={() => setSavedResult(null)} className="text-xs text-muted-foreground hover:text-foreground px-2 py-1">
                Dismiss
              </button>
            </div>
          </div>

          {savedResult.comparison && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                <SummaryDeltaTile
                  label="Net Worth"
                  value={formatCurrency(savedResult.checkin.netWorth)}
                  delta={savedResult.comparison.netWorthDelta}
                  pct={savedResult.comparison.netWorthPct}
                />
                <SummaryDeltaTile
                  label="Bank Cash"
                  value={formatCurrency(savedResult.checkin.totalBankBalance)}
                  delta={savedResult.comparison.bankBalanceDelta}
                  pct={savedResult.comparison.bankBalancePct}
                />
                <SummaryDeltaTile
                  label="Total Debt"
                  value={formatCurrency(savedResult.checkin.totalDebt)}
                  delta={savedResult.comparison.debtDelta}
                  pct={savedResult.comparison.debtPct}
                  invertSentiment
                />
                <SummaryDeltaTile
                  label="Savings Goals"
                  value={formatCurrency(savedResult.checkin.totalSavingsGoalsCurrent)}
                  delta={savedResult.comparison.goalsCurrentDelta}
                />
                <div className="rounded-xl border border-border bg-secondary/25 p-3.5">
                  <p className="text-[11px] text-muted-foreground font-medium">Est. Spending</p>
                  <p className="text-lg font-bold font-mono tabular-nums mt-1">
                    {formatCurrency(savedResult.comparison.impliedSpending)}
                  </p>
                  <p className="text-[10px] text-muted-foreground mt-1">
                    Pay in: {formatCurrency(savedResult.comparison.payReceived)}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <DiffGroupCard title="Bank Accounts" diffs={savedResult.comparison.items.bankAccounts} />
                <DiffGroupCard title="Debts" diffs={savedResult.comparison.items.debts} invertSentiment />
                <DiffGroupCard title="Goals" diffs={savedResult.comparison.items.goals} />
                <DiffGroupCard title="Subscriptions & Bills" diffs={savedResult.comparison.items.subscriptions} invertSentiment />
              </div>
            </>
          )}
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground py-8">
          <Loader2 className="w-4 h-4 animate-spin" />
          Loading your latest balances...
        </div>
      ) : tab === 'entry' ? (
        <div className="space-y-5">
          {schedule?.isCheckinDue && !savedResult && (
            <div className="rounded-2xl border border-amber-accent/35 bg-amber-accent/[0.06] px-4 py-3.5 text-xs flex items-start gap-3">
              <Calendar className="w-4 h-4 text-amber-accent shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-foreground text-sm">
                  {schedule.isCheckinDayToday
                    ? `Hey — it's ${schedule.dayName}, time to check in.`
                    : `Hey — it's time to check in (${schedule.dayName}).`}
                </p>
                <p className="text-muted-foreground mt-0.5 leading-relaxed">
                  Being honest is painful, but we are in this together for the better. Do your check-in.
                </p>
              </div>
            </div>
          )}
          {hasCurrentWeekCheckin && !savedResult && (
            <div className="rounded-xl border border-primary/25 bg-primary/8 px-4 py-3 text-xs text-primary flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              You already logged a check-in for this {schedule?.dayName ?? 'week'} cycle. Next check-in: {schedule ? `${schedule.dayName}, ${formatShortDate(schedule.nextCheckinDate)}` : 'next week'}.
            </div>
          )}

          {/* Section 1: Check-in Date & Pay */}
          <section className="bg-card rounded-2xl border border-border p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-primary/12 flex items-center justify-center">
                <DollarSign className="w-4 h-4 text-primary" />
              </div>
              <div>
                <h2 className="font-semibold text-sm">1. Check-In Schedule & Pay</h2>
                <p className="text-xs text-muted-foreground">Pick your weekly check-in day and enter your pay.</p>
              </div>
            </div>

            {/* Weekly Check-In Day (Sun–Sat) */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[11px] font-medium text-muted-foreground">
                  Weekly Check-In Day (repeats every week)
                </label>
                {savingDay && <span className="text-[10px] text-primary">Saving...</span>}
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const).map((label, idx) => (
                  <button
                    key={label}
                    type="button"
                    onClick={async () => {
                      setCheckinDay(idx)
                      setSavingDay(true)
                      try {
                        await savePaySettings({
                          payAmount: Math.max(0, num(payAmount)),
                          payFrequency,
                          checkinDay: idx,
                        })
                        const refreshed = await fetchLatestCheckinState()
                        setSchedule(refreshed.schedule)
                        setHasCurrentWeekCheckin(refreshed.hasCurrentWeekCheckin)
                      } finally {
                        setSavingDay(false)
                      }
                    }}
                    className={`py-2 rounded-xl text-xs font-semibold border transition-all ${
                      checkinDay === idx
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-secondary/40 text-muted-foreground hover:text-foreground hover:bg-secondary/70'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="text-[11px] font-medium text-muted-foreground block mb-1.5">Check-In Date</label>
                <input
                  type="date"
                  value={checkinDate}
                  onChange={(e) => setCheckinDate(e.target.value)}
                  className="w-full bg-secondary/50 border border-border rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/30"
                />
              </div>

              <div>
                <label className="text-[11px] font-medium text-muted-foreground block mb-1.5">Pay Frequency</label>
                <div className="grid grid-cols-2 gap-1.5 p-1 bg-secondary/50 border border-border rounded-xl">
                  {(['weekly', 'biweekly'] as const).map((freq) => (
                    <button
                      key={freq}
                      type="button"
                      onClick={() => setPayFrequency(freq)}
                      className={`py-1.5 rounded-lg text-xs font-semibold capitalize transition-all ${
                        payFrequency === freq
                          ? 'bg-primary text-primary-foreground'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {freq}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-[11px] font-medium text-muted-foreground block mb-1.5">
                  {payFrequency === 'biweekly' ? 'Biweekly Pay Amount' : 'Weekly Pay Amount'}
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">$</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0.00"
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className="w-full bg-secondary/50 border border-border rounded-xl pl-7 pr-3 py-2.5 text-sm font-mono tabular-nums outline-none focus:ring-2 focus:ring-primary/30"
                  />
                </div>
                {payFrequency === 'biweekly' && num(payAmount) > 0 && (
                  <p className="text-[10px] text-muted-foreground mt-1">
                    Weekly pace: {formatCurrency(live.weeklyPay)}/wk
                  </p>
                )}
              </div>

              <div className="flex flex-col justify-end">
                <label className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-secondary/40 border border-border cursor-pointer hover:bg-secondary/60 transition-colors">
                  <input
                    type="checkbox"
                    checked={gotPaidThisWeek}
                    onChange={(e) => setGotPaidThisWeek(e.target.checked)}
                    className="w-4 h-4 accent-emerald-400 rounded"
                  />
                  <div>
                    <span className="text-xs font-semibold block leading-tight">Got paid this week</span>
                    <span className="text-[10px] text-muted-foreground">Uncheck on off-pay weeks</span>
                  </div>
                </label>
              </div>
            </div>
          </section>

          {/* Section 2: Bank Accounts */}
          <section className="bg-card rounded-2xl border border-border p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-primary/12 flex items-center justify-center">
                  <Landmark className="w-4 h-4 text-primary" />
                </div>
                <div>
                  <h2 className="font-semibold text-sm">2. Bank Account Balances</h2>
                  <p className="text-xs text-muted-foreground">Current balances across checking and savings accounts.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setBanks((prev) => [
                    ...prev,
                    { key: uid(), name: '', institution: '', type: 'checking', balance: '', mask: '' },
                  ])
                }
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-secondary hover:bg-secondary/80 text-foreground transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Bank
              </button>
            </div>

            {banks.length === 0 ? (
              <p className="text-xs text-muted-foreground bg-secondary/25 border border-dashed border-border rounded-xl p-4">
                No bank accounts yet. Click &ldquo;Add Bank&rdquo; to enter your checking or savings balance.
              </p>
            ) : (
              <div className="space-y-2.5">
                {banks.map((b) => {
                  const prevItem = previousCheckin?.items.find(
                    (i) => i.itemType === 'bank_account' && (b.id ? i.refId === b.id : i.label.toLowerCase() === b.name.toLowerCase()),
                  )
                  const delta = prevItem ? num(b.balance) - prevItem.amount : null
                  return (
                    <div
                      key={b.key}
                      className="grid grid-cols-1 md:grid-cols-[1.4fr,1fr,0.9fr,1fr,auto,auto] gap-2.5 items-center p-3 rounded-xl bg-secondary/25 border border-border/60"
                    >
                      <input
                        type="text"
                        placeholder="Account name (e.g. Checking)"
                        value={b.name}
                        onChange={(e) =>
                          setBanks((prev) => prev.map((x) => (x.key === b.key ? { ...x, name: e.target.value } : x)))
                        }
                        className="bg-background/60 border border-border rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/30"
                      />
                      <input
                        type="text"
                        placeholder="Bank (optional)"
                        value={b.institution}
                        onChange={(e) =>
                          setBanks((prev) => prev.map((x) => (x.key === b.key ? { ...x, institution: e.target.value } : x)))
                        }
                        className="bg-background/60 border border-border rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/30"
                      />
                      <select
                        value={b.type}
                        onChange={(e) =>
                          setBanks((prev) =>
                            prev.map((x) => (x.key === b.key ? { ...x, type: e.target.value as 'checking' | 'savings' } : x)),
                          )
                        }
                        className="bg-background/60 border border-border rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/30"
                      >
                        <option value="checking">Checking</option>
                        <option value="savings">Savings</option>
                      </select>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">$</span>
                        <input
                          type="number"
                          step="0.01"
                          placeholder="0.00"
                          value={b.balance}
                          onChange={(e) =>
                            setBanks((prev) => prev.map((x) => (x.key === b.key ? { ...x, balance: e.target.value } : x)))
                          }
                          className="w-full bg-background/60 border border-border rounded-lg pl-7 pr-3 py-2 text-sm font-mono tabular-nums outline-none focus:ring-2 focus:ring-primary/30"
                        />
                      </div>
                      <div className="min-w-[92px] text-right">
                        {prevItem ? (
                          <div className="flex flex-col items-end gap-0.5">
                            <DeltaPill delta={delta} compact />
                            <span className="text-[10px] text-muted-foreground font-mono">
                              prev {formatCurrency(prevItem.amount)}
                            </span>
                          </div>
                        ) : (
                          <span className="text-[10px] text-muted-foreground">New</span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setBanks((prev) => prev.filter((x) => x.key !== b.key))}
                        className="p-2 text-muted-foreground hover:text-coral transition-colors"
                        title="Remove from check-in"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
          </section>

          {/* Section 3: Current Debt */}
          <section className="bg-card rounded-2xl border border-border p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-coral/12 flex items-center justify-center">
                  <CreditCard className="w-4 h-4 text-coral" />
                </div>
                <div>
                  <h2 className="font-semibold text-sm">3. Current Debt Balances</h2>
                  <p className="text-xs text-muted-foreground">
                    Enter what you currently owe as a positive number (e.g. 1250 for $1,250 owed).
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setDebts((prev) => [
                    ...prev,
                    { key: uid(), name: '', institution: '', type: 'credit_card', balance: '', maxLimit: '', dueDay: '', mask: '' },
                  ])
                }
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-secondary hover:bg-secondary/80 text-foreground transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Debt
              </button>
            </div>

            {debts.length === 0 ? (
              <p className="text-xs text-muted-foreground bg-secondary/25 border border-dashed border-border rounded-xl p-4">
                No debt accounts entered. Click &ldquo;Add Debt&rdquo; to track credit cards or loans.
              </p>
            ) : (
              <div className="space-y-2.5">
                {debts.map((d) => {
                  const prevItem = previousCheckin?.items.find(
                    (i) => i.itemType === 'debt' && (d.id ? i.refId === d.id : i.label.toLowerCase() === d.name.toLowerCase()),
                  )
                  const delta = prevItem ? Math.abs(num(d.balance)) - prevItem.amount : null
                  return (
                    <div
                      key={d.key}
                      className="grid grid-cols-1 md:grid-cols-[1.4fr,1fr,0.9fr,1fr,auto,auto] gap-2.5 items-center p-3 rounded-xl bg-secondary/25 border border-border/60"
                    >
                      <input
                        type="text"
                        placeholder="Debt name (e.g. Sapphire Card)"
                        value={d.name}
                        onChange={(e) =>
                          setDebts((prev) => prev.map((x) => (x.key === d.key ? { ...x, name: e.target.value } : x)))
                        }
                        className="bg-background/60 border border-border rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/30"
                      />
                      <input
                        type="text"
                        placeholder="Lender (optional)"
                        value={d.institution}
                        onChange={(e) =>
                          setDebts((prev) => prev.map((x) => (x.key === d.key ? { ...x, institution: e.target.value } : x)))
                        }
                        className="bg-background/60 border border-border rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/30"
                      />
                      <select
                        value={d.type}
                        onChange={(e) =>
                          setDebts((prev) =>
                            prev.map((x) => (x.key === d.key ? { ...x, type: e.target.value as 'credit_card' | 'loan' } : x)),
                          )
                        }
                        className="bg-background/60 border border-border rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/30"
                      >
                        <option value="credit_card">Credit Card</option>
                        <option value="loan">Loan</option>
                      </select>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">$</span>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          placeholder="0.00"
                          value={d.balance}
                          onChange={(e) =>
                            setDebts((prev) => prev.map((x) => (x.key === d.key ? { ...x, balance: e.target.value } : x)))
                          }
                          className="w-full bg-background/60 border border-border rounded-lg pl-7 pr-3 py-2 text-sm font-mono tabular-nums outline-none focus:ring-2 focus:ring-primary/30"
                        />
                      </div>
                      <div className="min-w-[92px] text-right">
                        {prevItem ? (
                          <div className="flex flex-col items-end gap-0.5">
                            <DeltaPill delta={delta} invertSentiment compact />
                            <span className="text-[10px] text-muted-foreground font-mono">
                              prev {formatCurrency(prevItem.amount)}
                            </span>
                          </div>
                        ) : (
                          <span className="text-[10px] text-muted-foreground">New</span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setDebts((prev) => prev.filter((x) => x.key !== d.key))}
                        className="p-2 text-muted-foreground hover:text-coral transition-colors"
                        title="Remove from check-in"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
          </section>

          {/* Section 4: Savings & Debt Payoff Goals (Redesigned!) */}
          <section className="bg-card rounded-2xl border border-border p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-amber-accent/12 flex items-center justify-center">
                  <Target className="w-4 h-4 text-amber-accent" />
                </div>
                <div>
                  <h2 className="font-semibold text-sm">4. Savings & Payoff Goals</h2>
                  <p className="text-xs text-muted-foreground">
                    Update savings balances or tap quick-add. Linked card payoff goals update automatically from Section 3.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Link
                  to="/goals"
                  className="text-xs font-medium text-muted-foreground hover:text-foreground px-2.5 py-1.5"
                >
                  Manage Goals &rarr;
                </Link>
                <button
                  type="button"
                  onClick={() =>
                    setGoals((prev) => [
                      ...prev,
                      {
                        key: uid(),
                        name: '',
                        type: 'savings',
                        debtScope: 'custom',
                        linkedAccountId: null,
                        linkedAccountName: null,
                        targetAmount: '',
                        currentAmount: '0',
                        weeklyContribution: '',
                        deadline: '',
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-secondary hover:bg-secondary/80 text-foreground transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Goal
                </button>
              </div>
            </div>

            {goals.length === 0 ? (
              <p className="text-xs text-muted-foreground bg-secondary/25 border border-dashed border-border rounded-xl p-4">
                No goals yet. Add a savings goal here or set up a card-linked payoff goal on the Goals page.
              </p>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                {goals.map((g) => {
                  const resolved = resolveGoalAmounts(g)
                  const progress = resolved.target > 0 ? Math.min(100, (resolved.current / resolved.target) * 100) : 0
                  const prevItem = previousCheckin?.items.find(
                    (i) => i.itemType === 'goal' && (g.id ? i.refId === g.id : i.label.toLowerCase() === g.name.toLowerCase()),
                  )
                  const delta = prevItem ? resolved.current - prevItem.amount : null
                  const isDebt = g.type === 'debt_payoff'
                  const weeklyVal = Math.max(0, num(g.weeklyContribution))

                  return (
                    <div
                      key={g.key}
                      className="rounded-2xl bg-secondary/25 border border-border/70 p-4 space-y-3.5"
                    >
                      {/* Top row: Icon + name + badges + remove */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 flex-1 min-w-0">
                          <div
                            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                              isDebt ? 'bg-coral/12 text-coral' : 'bg-primary/12 text-primary'
                            }`}
                          >
                            {isDebt ? <CreditCard className="w-4 h-4" /> : <PiggyBank className="w-4 h-4" />}
                          </div>
                          <div className="flex-1 min-w-0">
                            <input
                              type="text"
                              placeholder="Goal name (e.g. Emergency Fund)"
                              value={g.name}
                              onChange={(e) =>
                                setGoals((prev) => prev.map((x) => (x.key === g.key ? { ...x, name: e.target.value } : x)))
                              }
                              className="w-full bg-transparent text-sm font-semibold outline-none border-b border-transparent focus:border-primary/50 pb-0.5 placeholder:text-muted-foreground/60"
                            />
                            <div className="flex flex-wrap items-center gap-1.5 mt-1">
                              <span
                                className={`text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded ${
                                  isDebt ? 'bg-coral/12 text-coral' : 'bg-primary/12 text-primary'
                                }`}
                              >
                                {isDebt ? 'Debt Payoff' : 'Savings'}
                              </span>
                              {resolved.isLinked && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded bg-secondary text-muted-foreground">
                                  <Link2 className="w-2.5 h-2.5" />
                                  {g.debtScope === 'all_credit_cards'
                                    ? 'All Credit Cards'
                                    : g.linkedAccountName ||
                                      creditCards.find((c) => c.id === g.linkedAccountId)?.name ||
                                      'Linked Card'}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setGoals((prev) => prev.filter((x) => x.key !== g.key))}
                          className="p-1.5 rounded-lg text-muted-foreground hover:text-coral hover:bg-coral/10 transition-colors shrink-0"
                          title="Remove from check-in"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {/* Progress bar + previous delta */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-mono font-semibold tabular-nums">
                            {formatCurrency(resolved.current)}{' '}
                            <span className="font-sans font-normal text-muted-foreground">
                              {isDebt ? 'paid off' : 'saved'} of {formatCurrency(resolved.target)}
                            </span>
                          </span>
                          <span className="font-mono text-[11px] font-semibold text-muted-foreground">
                            {progress.toFixed(0)}%
                          </span>
                        </div>
                        <div className="h-2 bg-background/70 rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${progress}%`,
                              background: isDebt
                                ? 'linear-gradient(90deg, #f87171, #fb923c)'
                                : 'linear-gradient(90deg, oklch(0.74 0.18 163), oklch(0.72 0.15 185))',
                            }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[10px]">
                          {prevItem ? (
                            <span className="text-muted-foreground font-mono">
                              Last week: {formatCurrency(prevItem.amount)}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">New goal</span>
                          )}
                          {prevItem && <DeltaPill delta={delta} compact />}
                        </div>
                      </div>

                      {/* Clean Labeled Inputs */}
                      {resolved.isLinked ? (
                        <div className="rounded-xl bg-background/50 border border-border/70 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                          <span className="text-muted-foreground">
                            Auto-tracked from debt balances above
                          </span>
                          <span className="font-mono font-bold text-coral tabular-nums">
                            {formatCurrency(resolved.owed ?? 0)} owed
                          </span>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <div className="grid grid-cols-3 gap-2.5">
                            <div>
                              <label className="text-[10px] font-medium text-muted-foreground block mb-1">
                                {isDebt ? 'Paid Off' : 'Current Saved'}
                              </label>
                              <div className="relative">
                                <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">$</span>
                                <input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  placeholder="0"
                                  value={g.currentAmount}
                                  onChange={(e) =>
                                    setGoals((prev) =>
                                      prev.map((x) => (x.key === g.key ? { ...x, currentAmount: e.target.value } : x)),
                                    )
                                  }
                                  className="w-full bg-background/70 border border-border rounded-lg pl-6 pr-2 py-2 text-sm font-mono tabular-nums outline-none focus:ring-2 focus:ring-primary/30"
                                />
                              </div>
                            </div>
                            <div>
                              <label className="text-[10px] font-medium text-muted-foreground block mb-1">
                                Target Goal
                              </label>
                              <div className="relative">
                                <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">$</span>
                                <input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  placeholder="0"
                                  value={g.targetAmount}
                                  onChange={(e) =>
                                    setGoals((prev) =>
                                      prev.map((x) => (x.key === g.key ? { ...x, targetAmount: e.target.value } : x)),
                                    )
                                  }
                                  className="w-full bg-background/70 border border-border rounded-lg pl-6 pr-2 py-2 text-sm font-mono tabular-nums outline-none focus:ring-2 focus:ring-primary/30"
                                />
                              </div>
                            </div>
                            <div>
                              <label className="text-[10px] font-medium text-muted-foreground block mb-1">
                                Weekly Target
                              </label>
                              <div className="relative">
                                <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">$</span>
                                <input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  placeholder="0"
                                  value={g.weeklyContribution}
                                  onChange={(e) =>
                                    setGoals((prev) =>
                                      prev.map((x) => (x.key === g.key ? { ...x, weeklyContribution: e.target.value } : x)),
                                    )
                                  }
                                  className="w-full bg-background/70 border border-border rounded-lg pl-6 pr-2 py-2 text-sm font-mono tabular-nums outline-none focus:ring-2 focus:ring-primary/30"
                                />
                              </div>
                            </div>
                          </div>

                          {weeklyVal > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setGoals((prev) =>
                                  prev.map((x) =>
                                    x.key === g.key
                                      ? { ...x, currentAmount: String((num(x.currentAmount) + weeklyVal).toFixed(2)) }
                                      : x,
                                  ),
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-lg bg-primary/10 text-primary hover:bg-primary/18 px-2.5 py-1 text-[11px] font-semibold transition-colors"
                            >
                              <Plus className="w-3 h-3" />
                              Add weekly target ({formatCurrency(weeklyVal)})
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </section>

          {/* Section 5: Bills & Subscriptions Due Around This Week (Checklist!) */}
          <section className="bg-card rounded-2xl border border-border p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-chart-3/12 flex items-center justify-center">
                  <Repeat className="w-4 h-4 text-chart-3" />
                </div>
                <div>
                  <h2 className="font-semibold text-sm">5. Bills & Subscriptions Due</h2>
                  <p className="text-xs text-muted-foreground">
                    Check off anything you paid so its next due date advances automatically. Adjust the amount if it differed.
                  </p>
                </div>
              </div>
              <Link
                to="/subscriptions"
                className="text-xs font-semibold text-primary hover:underline self-start sm:self-auto"
              >
                Manage Subscriptions &rarr;
              </Link>
            </div>

            {dueSubscriptions.length === 0 ? (
              <div className="rounded-xl bg-secondary/25 border border-dashed border-border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />
                  {allSubscriptions.length === 0
                    ? 'No subscriptions or bills set up yet.'
                    : `All caught up! Nothing due within the next 7 days (${laterSubscriptionsCount} scheduled later).`}
                </span>
                <Link to="/subscriptions" className="text-primary font-semibold hover:underline shrink-0">
                  {allSubscriptions.length === 0 ? 'Add Subscriptions' : 'View Calendar'}
                </Link>
              </div>
            ) : (
              <div className="space-y-2.5">
                {dueSubscriptions.map(({ sub, daysRelative }) => {
                  const st = billChecks[sub.id] ?? {
                    paid: false,
                    paidAmount: String(sub.amount),
                    deductFromBalance: false,
                  }
                  const isOverdue = daysRelative < 0
                  const isToday = daysRelative === 0

                  return (
                    <div
                      key={sub.id}
                      className={`rounded-xl border p-4 transition-all ${
                        st.paid
                          ? 'bg-primary/[0.04] border-primary/30'
                          : isOverdue
                            ? 'bg-coral/[0.04] border-coral/30'
                            : isToday
                              ? 'bg-amber-accent/[0.05] border-amber-accent/30'
                              : 'bg-secondary/25 border-border/70'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <label className="flex items-start gap-3 cursor-pointer flex-1 min-w-0">
                          <input
                            type="checkbox"
                            checked={st.paid}
                            onChange={(e) =>
                              setBillChecks((prev) => ({
                                ...prev,
                                [sub.id]: { ...st, paid: e.target.checked },
                              }))
                            }
                            className="w-4.5 h-4.5 mt-0.5 accent-emerald-400 rounded shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className={`text-sm font-semibold ${st.paid ? 'line-through text-muted-foreground' : ''}`}>
                                {sub.name}
                              </p>
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                  st.paid
                                    ? 'bg-primary/15 text-primary'
                                    : isOverdue
                                      ? 'bg-coral/15 text-coral'
                                      : isToday
                                        ? 'bg-amber-accent/15 text-amber-accent'
                                        : 'bg-secondary text-muted-foreground'
                                }`}
                              >
                                <Clock className="w-2.5 h-2.5" />
                                {st.paid ? 'Paid!' : `${formatDueRelative(daysRelative)} · Paid?`}
                              </span>
                            </div>
                            <p className="text-[11px] text-muted-foreground mt-0.5">
                              {sub.category} &middot; Scheduled {formatFullDate(sub.nextBillingDate)} &middot; Expected {formatCurrency(sub.amount)}
                            </p>
                          </div>
                        </label>

                        {!st.paid && (
                          <span className="font-mono font-bold text-sm tabular-nums self-end sm:self-center">
                            {formatCurrency(sub.amount)}
                          </span>
                        )}
                      </div>

                      {st.paid && (
                        <div className="mt-3 pt-3 border-t border-border/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5">
                            <label className="text-xs text-muted-foreground whitespace-nowrap">Amount paid</label>
                            <div className="relative w-32">
                              <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">$</span>
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={st.paidAmount}
                                onChange={(e) =>
                                  setBillChecks((prev) => ({
                                    ...prev,
                                    [sub.id]: { ...st, paidAmount: e.target.value },
                                  }))
                                }
                                className="w-full bg-background/70 border border-border rounded-lg pl-6 pr-2.5 py-1.5 text-sm font-mono tabular-nums outline-none focus:ring-2 focus:ring-primary/30"
                              />
                            </div>
                          </div>

                          <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                            <input
                              type="checkbox"
                              checked={st.deductFromBalance}
                              onChange={(e) =>
                                setBillChecks((prev) => ({
                                  ...prev,
                                  [sub.id]: { ...st, deductFromBalance: e.target.checked },
                                }))
                              }
                              className="w-3.5 h-3.5 accent-emerald-400 rounded"
                            />
                            <span>Subtract from bank balance entered above</span>
                          </label>
                        </div>
                      )}
                    </div>
                  )
                })}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/60 text-xs">
                  <span className="text-muted-foreground">
                    Marked paid:{' '}
                    <strong className="text-primary font-mono">{formatCurrency(live.paidBillsTotal)}</strong>
                    {live.billDeduction > 0 && (
                      <span className="text-amber-accent ml-2">
                        (−{formatCurrency(live.billDeduction)} from bank total)
                      </span>
                    )}
                  </span>
                  <span className="text-muted-foreground">
                    Still unpaid:{' '}
                    <strong className="text-foreground font-mono">{formatCurrency(live.unpaidDueTotal)}</strong>
                  </span>
                </div>
              </div>
            )}
          </section>

          {/* Notes */}
          <section className="bg-card rounded-2xl border border-border p-5 sm:p-6">
            <label className="text-xs font-semibold block mb-2">Weekly Notes (optional)</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., Bought car tires ($420), paid extra toward Visa..."
              className="w-full bg-secondary/40 border border-border rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/30 resize-none"
            />
          </section>

          {/* Sticky Live Comparison Bar */}
          <div className="sticky bottom-4 z-20 rounded-2xl bg-card/95 backdrop-blur-md border border-primary/25 shadow-2xl shadow-black/40 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-5 flex-1">
              <div>
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">
                  {live.billDeduction > 0 ? 'Adj. Bank Cash' : 'Bank Cash'}
                </p>
                <p className="text-sm sm:text-base font-bold font-mono tabular-nums">{formatCurrency(live.bankTotal)}</p>
                {live.bankDelta !== null && <DeltaPill delta={live.bankDelta} compact />}
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Total Debt</p>
                <p className="text-sm sm:text-base font-bold font-mono tabular-nums text-coral">{formatCurrency(live.debtTotal)}</p>
                {live.debtDelta !== null && <DeltaPill delta={live.debtDelta} invertSentiment compact />}
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Net Worth</p>
                <p className="text-sm sm:text-base font-bold font-mono tabular-nums text-primary">{formatCurrency(live.netWorth)}</p>
                {live.nwDelta !== null && <DeltaPill delta={live.nwDelta} compact />}
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">
                  {live.impliedSpending !== null ? 'Est. Spent' : 'Unpaid Bills'}
                </p>
                <p className="text-sm sm:text-base font-bold font-mono tabular-nums">
                  {live.impliedSpending !== null
                    ? formatCurrency(live.impliedSpending)
                    : formatCurrency(live.unpaidDueTotal)}
                </p>
                <p className="text-[10px] text-muted-foreground font-mono">
                  {live.impliedSpending !== null
                    ? `pay ${formatCurrency(live.payReceived)}`
                    : `paid ${formatCurrency(live.paidBillsTotal)}`}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleSubmit()}
              disabled={submitting}
              className="inline-flex items-center justify-center gap-2 bg-primary text-primary-foreground px-6 py-3 rounded-xl font-bold text-sm hover:opacity-90 transition-all active:scale-[0.98] disabled:opacity-50 shrink-0"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <ClipboardCheck className="w-4 h-4" />}
              {submitting ? 'Saving...' : 'Save Weekly Check-In'}
            </button>
          </div>
        </div>
      ) : (
        /* History Tab */
        <div className="space-y-3">
          {history.length === 0 ? (
            <div className="rounded-2xl border border-border bg-card p-10 text-center">
              <History className="w-8 h-8 text-muted-foreground/40 mx-auto mb-3" />
              <p className="text-sm font-medium">No check-ins recorded yet</p>
              <p className="text-xs text-muted-foreground mt-1">
                Complete your first weekly check-in to start building your comparison history.
              </p>
              <button
                onClick={() => setTab('entry')}
                className="mt-4 inline-flex items-center gap-1.5 bg-primary text-primary-foreground px-4 py-2 rounded-xl text-xs font-semibold"
              >
                Start Check-In
              </button>
            </div>
          ) : (
            history.map((entry) => {
              const cmp = entry.comparison
              const expanded = expandedId === entry.id
              return (
                <div key={entry.id} className="bg-card rounded-2xl border border-border overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setExpandedId(expanded ? null : entry.id)}
                    className="w-full p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-left hover:bg-secondary/20 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-[180px]">
                      <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                        <Calendar className="w-4 h-4 text-primary" />
                      </div>
                      <div>
                        <p className="text-sm font-bold">{formatFullDate(entry.checkinDate)}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {entry.gotPaidThisWeek
                            ? `Paid ${formatCurrency(entry.payAmount)} (${entry.payFrequency})`
                            : `Off-pay week (${entry.payFrequency})`}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 flex-1">
                      <div>
                        <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Bank Cash</p>
                        <p className="text-sm font-bold font-mono tabular-nums">{formatCurrency(entry.totalBankBalance)}</p>
                        {cmp && <DeltaPill delta={cmp.bankBalanceDelta} compact />}
                      </div>
                      <div>
                        <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Debt</p>
                        <p className="text-sm font-bold font-mono tabular-nums text-coral">{formatCurrency(entry.totalDebt)}</p>
                        {cmp && <DeltaPill delta={cmp.debtDelta} invertSentiment compact />}
                      </div>
                      <div>
                        <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Net Worth</p>
                        <p className="text-sm font-bold font-mono tabular-nums text-primary">{formatCurrency(entry.netWorth)}</p>
                        {cmp && <DeltaPill delta={cmp.netWorthDelta} compact />}
                      </div>
                      <div>
                        <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                          {cmp ? 'Est. Spent' : 'Baseline'}
                        </p>
                        <p className="text-sm font-bold font-mono tabular-nums">
                          {cmp ? formatCurrency(cmp.impliedSpending) : '—'}
                        </p>
                        <p className="text-[10px] text-muted-foreground font-mono">
                          Subs {formatCurrency(entry.totalSubscriptionsMonthly)}/mo
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-end lg:self-center">
                      {expanded ? (
                        <ChevronUp className="w-4 h-4 text-muted-foreground" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-muted-foreground" />
                      )}
                    </div>
                  </button>

                  {expanded && (
                    <div className="border-t border-border p-4 sm:p-5 space-y-4 bg-secondary/10">
                      {entry.notes && (
                        <div className="rounded-xl bg-background/50 border border-border px-3.5 py-2.5 text-xs text-muted-foreground">
                          <strong className="text-foreground">Notes:</strong> {entry.notes}
                        </div>
                      )}

                      {cmp ? (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <DiffGroupCard title="Bank Accounts" diffs={cmp.items.bankAccounts} />
                          <DiffGroupCard title="Debts" diffs={cmp.items.debts} invertSentiment />
                          <DiffGroupCard title="Goals" diffs={cmp.items.goals} />
                          <DiffGroupCard title="Subscriptions & Bills" diffs={cmp.items.subscriptions} invertSentiment />
                        </div>
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          This is your earliest check-in (baseline snapshot). {entry.items.length} line items captured.
                        </p>
                      )}

                      <div className="flex items-center justify-between pt-2 border-t border-border/60">
                        <span className="text-[11px] text-muted-foreground">
                          Week of {formatShortDate(entry.weekStart)} · {entry.items.length} items logged
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleDeleteHistoryItem(entry.id)}
                          className="inline-flex items-center gap-1.5 text-xs text-coral hover:opacity-80 font-medium"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete entry
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )
            })
          )}
        </div>
      )}
    </div>
  )
}

function SummaryDeltaTile({
  label,
  value,
  delta,
  pct,
  invertSentiment,
}: {
  label: string
  value: string
  delta: number
  pct?: number | null
  invertSentiment?: boolean
}) {
  return (
    <div className="rounded-xl border border-border bg-secondary/25 p-3.5 space-y-1.5">
      <p className="text-[11px] text-muted-foreground font-medium">{label}</p>
      <p className="text-lg font-bold font-mono tabular-nums">{value}</p>
      <DeltaPill delta={delta} percent={pct} invertSentiment={invertSentiment} compact />
    </div>
  )
}

function DiffGroupCard({
  title,
  diffs,
  invertSentiment,
}: {
  title: string
  diffs: CheckinItemDiff[]
  invertSentiment?: boolean
}) {
  return (
    <div className="rounded-xl border border-border bg-background/40 p-3.5 space-y-2">
      <p className="text-xs font-semibold text-muted-foreground">{title}</p>
      {diffs.length === 0 ? (
        <p className="text-[11px] text-muted-foreground/70">None logged</p>
      ) : (
        <div className="space-y-1.5">
          {diffs.map((item) => (
            <div key={item.key} className="flex items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <p className="font-medium truncate">{item.label}</p>
                {item.previousAmount !== null && (
                  <p className="text-[10px] text-muted-foreground font-mono">
                    {formatCurrency(item.previousAmount)} → {formatCurrency(item.currentAmount)}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {item.previousAmount === null && (
                  <span className="font-mono text-xs font-semibold">{formatCurrency(item.currentAmount)}</span>
                )}
                <DeltaPill
                  delta={item.delta}
                  isNew={item.status === 'new'}
                  invertSentiment={invertSentiment}
                  compact
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
