import { createFileRoute, Link } from '@tanstack/react-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Lightbulb,
  AlertTriangle,
  CheckCircle2,
  Info,
  Loader2,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Check,
  X,
  RotateCcw,
  Layers,
  List,
  Wallet,
  Repeat,
  CreditCard,
  TrendingUp,
  Shield,
  Target,
  Calendar,
  Sparkles,
  CheckCheck,
  Lock,
} from 'lucide-react'
import {
  bulkSetInsightStatus,
  fetchInsightsDashboard,
  fetchPlannerRecommendation,
  setInsightStatus,
  type Insight,
  type InsightAckStatus,
  type InsightCategory,
  type InsightsDashboardResponse,
  type PlannerRecommendation,
} from '../../api'
import { formatCurrency } from '../../lib/format'

export const Route = createFileRoute('/_app/insights')({
  component: InsightsPage,
})

const CATEGORY_META: Record<
  InsightCategory,
  { label: string; icon: React.ComponentType<{ className?: string }> }
> = {
  subscriptions: { label: 'Subscriptions', icon: Repeat },
  debt: { label: 'Debt', icon: CreditCard },
  cashflow: { label: 'Cashflow', icon: TrendingUp },
  runway: { label: 'Runway', icon: Shield },
  goals: { label: 'Goals', icon: Target },
  cadence: { label: 'Check-In', icon: Calendar },
}

const TYPE_STYLES = {
  alert: {
    border: 'border-coral/35',
    bg: 'bg-coral/[0.05]',
    iconBg: 'bg-coral/15 text-coral',
    badge: 'bg-coral/15 text-coral',
    label: 'Action Needed',
    Icon: AlertTriangle,
  },
  warning: {
    border: 'border-amber-accent/35',
    bg: 'bg-amber-accent/[0.05]',
    iconBg: 'bg-amber-accent/15 text-amber-accent',
    badge: 'bg-amber-accent/15 text-amber-accent',
    label: 'Watch',
    Icon: Info,
  },
  success: {
    border: 'border-primary/35',
    bg: 'bg-primary/[0.05]',
    iconBg: 'bg-primary/15 text-primary',
    badge: 'bg-primary/15 text-primary',
    label: 'Win',
    Icon: CheckCircle2,
  },
  info: {
    border: 'border-chart-3/35',
    bg: 'bg-chart-3/[0.05]',
    iconBg: 'bg-chart-3/15 text-chart-3',
    badge: 'bg-chart-3/15 text-chart-3',
    label: 'Note',
    Icon: Lightbulb,
  },
} as const

function InsightsPage() {
  const [view, setView] = useState<'deck' | 'all' | 'plan'>('deck')
  const [statusFilter, setStatusFilter] = useState<InsightAckStatus>('active')
  const [categoryFilter, setCategoryFilter] = useState<'all' | InsightCategory>('all')

  const [data, setData] = useState<InsightsDashboardResponse | null>(null)
  const [plan, setPlan] = useState<PlannerRecommendation | null>(null)
  const [plannerBankBalance, setPlannerBankBalance] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const [deckIndex, setDeckIndex] = useState(0)
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set())

  const loadData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [dashboard, pl] = await Promise.all([
        fetchInsightsDashboard(),
        fetchPlannerRecommendation(),
      ])
      setData(dashboard)
      setPlan(pl)
      setPlannerBankBalance(String(pl.bankBalance))
    } catch (err: any) {
      setError(String(err?.response?.data?.error ?? err?.message ?? err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const allInsights = data?.insights ?? []

  const activeDeck = useMemo(
    () =>
      allInsights.filter(
        (i) => i.status === 'active' && (categoryFilter === 'all' || i.category === categoryFilter),
      ),
    [allInsights, categoryFilter],
  )

  useEffect(() => {
    if (deckIndex >= activeDeck.length && activeDeck.length > 0) {
      setDeckIndex(activeDeck.length - 1)
    } else if (activeDeck.length === 0 && deckIndex !== 0) {
      setDeckIndex(0)
    }
  }, [activeDeck.length, deckIndex])

  const filteredList = useMemo(
    () =>
      allInsights.filter(
        (i) => i.status === statusFilter && (categoryFilter === 'all' || i.category === categoryFilter),
      ),
    [allInsights, statusFilter, categoryFilter],
  )

  const acknowledgedLocked = useMemo(
    () => allInsights.filter((i) => i.status === 'acknowledged' && !i.canDismiss),
    [allInsights],
  )

  async function updateStatus(id: string, nextStatus: InsightAckStatus) {
    setBusyId(id)
    // Optimistic update for snappy swiping
    setData((prev) => {
      if (!prev) return prev
      const nextInsights = prev.insights.map((i) => {
        if (i.id !== id) return i
        const safeStatus: InsightAckStatus =
          nextStatus === 'dismissed' && !i.canDismiss ? 'acknowledged' : nextStatus
        return { ...i, status: safeStatus }
      })
      return {
        ...prev,
        insights: nextInsights,
        summary: {
          total: nextInsights.length,
          active: nextInsights.filter((i) => i.status === 'active').length,
          acknowledged: nextInsights.filter((i) => i.status === 'acknowledged').length,
          dismissed: nextInsights.filter((i) => i.status === 'dismissed').length,
          alerts: nextInsights.filter((i) => i.status === 'active' && i.type === 'alert').length,
          locked: nextInsights.filter((i) => !i.canDismiss).length,
        },
      }
    })
    try {
      await setInsightStatus(id, nextStatus)
    } catch (err: any) {
      setError(String(err?.response?.data?.error ?? err?.message ?? err))
      await loadData()
    } finally {
      setBusyId(null)
    }
  }

  async function handleAcknowledgeAllActive() {
    const keys = activeDeck.map((i) => i.id)
    if (keys.length === 0) return
    setBusyId('__all__')
    try {
      await bulkSetInsightStatus(keys, 'acknowledged')
      await loadData()
    } finally {
      setBusyId(null)
    }
  }

  function toggleExpand(id: string) {
    setExpandedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function handleRecalculatePlan() {
    const parsed = Number(plannerBankBalance)
    const override = Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined
    const nextPlan = await fetchPlannerRecommendation(override)
    setPlan(nextPlan)
  }

  const categoryCounts = useMemo(() => {
    const map = new Map<InsightCategory, number>()
    for (const i of allInsights) {
      if (view === 'deck' ? i.status === 'active' : i.status === statusFilter) {
        map.set(i.category, (map.get(i.category) ?? 0) + 1)
      }
    }
    return map
  }, [allInsights, view, statusFilter])

  const health = data?.health
  const summary = data?.summary

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 animate-fade-in-up">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2.5">
            <Lightbulb className="w-6 h-6 text-amber-accent" />
            Insights Dashboard
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Deep dives across subscriptions, debt, cashflow, runway, and goals. Swipe cards to clear or acknowledge.
          </p>
        </div>

        {/* View switcher */}
        <div className="flex items-center gap-1 bg-card border border-border rounded-xl p-1 self-start sm:self-auto">
          <button
            onClick={() => setView('deck')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              view === 'deck' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Focus Deck
            {summary && summary.active > 0 && (
              <span className={`px-1.5 rounded-full text-[10px] ${view === 'deck' ? 'bg-black/20' : 'bg-secondary'}`}>
                {summary.active}
              </span>
            )}
          </button>
          <button
            onClick={() => setView('all')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              view === 'all' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <List className="w-3.5 h-3.5" />
            All ({summary?.total ?? 0})
          </button>
          <button
            onClick={() => setView('plan')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              view === 'plan' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Wallet className="w-3.5 h-3.5" />
            Weekly Plan
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-coral/30 bg-coral/5 px-4 py-3 text-xs text-coral">
          {error}
        </div>
      )}

      {/* Health Score Banner */}
      {health && (
        <div className="bg-card rounded-2xl border border-border p-5 sm:p-6 animate-fade-in-up stagger-1">
          <div className="flex flex-col md:flex-row md:items-center gap-6">
            <div className="relative w-24 h-24 shrink-0">
              <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
                <circle cx="50" cy="50" r="42" fill="none" stroke="oklch(0.21 0.01 265)" strokeWidth="7" />
                <circle
                  cx="50"
                  cy="50"
                  r="42"
                  fill="none"
                  stroke={
                    health.score >= 80
                      ? 'oklch(0.74 0.18 163)'
                      : health.score >= 60
                        ? 'oklch(0.80 0.13 80)'
                        : 'oklch(0.63 0.22 25)'
                  }
                  strokeWidth="7"
                  strokeLinecap="round"
                  strokeDasharray={`${health.score * 2.64} ${264 - health.score * 2.64}`}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-2xl font-bold font-mono">{health.score}</span>
                <span className="text-[10px] text-muted-foreground font-semibold">{health.label}</span>
              </div>
            </div>

            <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {health.factors.map((f) => (
                <div key={f.label} className="rounded-xl bg-secondary/30 border border-border/60 p-3">
                  <div className="flex items-center gap-1.5 mb-1">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        f.status === 'good'
                          ? 'bg-primary'
                          : f.status === 'warn'
                            ? 'bg-amber-accent'
                            : 'bg-coral'
                      }`}
                    />
                    <span className="text-[11px] font-medium text-muted-foreground">{f.label}</span>
                  </div>
                  <p className="text-xs font-semibold font-mono">{f.detail}</p>
                </div>
              ))}
            </div>
          </div>

          {summary && (
            <div className="mt-4 pt-3 border-t border-border/60 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <div className="flex flex-wrap items-center gap-4">
                <span>
                  <strong className="text-foreground font-mono">{summary.active}</strong> active
                </span>
                {summary.alerts > 0 && (
                  <span className="text-coral">
                    <strong className="font-mono">{summary.alerts}</strong> urgent alert{summary.alerts === 1 ? '' : 's'}
                  </span>
                )}
                <span>
                  <strong className="text-primary font-mono">{summary.acknowledged}</strong> acknowledged
                </span>
                <span>
                  <strong className="font-mono">{summary.dismissed}</strong> cleared
                </span>
              </div>
              {summary.active > 0 && (
                <button
                  onClick={() => void handleAcknowledgeAllActive()}
                  disabled={busyId === '__all__'}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline disabled:opacity-50"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  Acknowledge all visible
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Category Filter Pills (shown in deck & all views) */}
      {view !== 'plan' && !loading && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            onClick={() => {
              setCategoryFilter('all')
              setDeckIndex(0)
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all ${
              categoryFilter === 'all'
                ? 'bg-primary/15 text-primary'
                : 'bg-secondary/50 text-muted-foreground hover:text-foreground'
            }`}
          >
            All Categories
          </button>
          {(Object.keys(CATEGORY_META) as InsightCategory[]).map((cat) => {
            const count = categoryCounts.get(cat) ?? 0
            const Icon = CATEGORY_META[cat].icon
            return (
              <button
                key={cat}
                onClick={() => {
                  setCategoryFilter(cat)
                  setDeckIndex(0)
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all ${
                  categoryFilter === cat
                    ? 'bg-primary/15 text-primary'
                    : 'bg-secondary/50 text-muted-foreground hover:text-foreground'
                } ${count === 0 ? 'opacity-45' : ''}`}
              >
                <Icon className="w-3.5 h-3.5" />
                {CATEGORY_META[cat].label}
                {count > 0 && <span className="font-mono opacity-70">({count})</span>}
              </button>
            )
          })}
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground py-12 justify-center">
          <Loader2 className="w-4 h-4 animate-spin" />
          Analyzing your finances...
        </div>
      ) : view === 'deck' ? (
        /* ── SWIPEABLE FOCUS DECK ── */
        activeDeck.length === 0 ? (
          <div className="space-y-5 max-w-2xl mx-auto">
            <div className="bg-card rounded-2xl border border-primary/25 p-10 text-center">
              <div className="w-12 h-12 rounded-2xl bg-primary/15 flex items-center justify-center mx-auto mb-4">
                <Sparkles className="w-6 h-6 text-primary" />
              </div>
              <h2 className="text-lg font-bold">You’re all caught up</h2>
              <p className="text-xs text-muted-foreground mt-1.5 max-w-sm mx-auto">
                {categoryFilter === 'all'
                  ? 'Every new insight has been acknowledged. Urgent items you acknowledged stay visible below until resolved.'
                  : `No active ${CATEGORY_META[categoryFilter].label.toLowerCase()} insights right now.`}
              </p>
              <div className="flex items-center justify-center gap-2.5 mt-5">
                {categoryFilter !== 'all' && (
                  <button
                    onClick={() => setCategoryFilter('all')}
                    className="px-4 py-2 rounded-xl border border-border text-xs font-semibold hover:bg-secondary/50"
                  >
                    Show All Categories
                  </button>
                )}
                <button
                  onClick={() => {
                    setStatusFilter('acknowledged')
                    setView('all')
                  }}
                  className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90"
                >
                  Review Acknowledged
                </button>
              </div>
            </div>

            {acknowledgedLocked.length > 0 && (
              <StillWatchingStrip
                items={acknowledgedLocked}
                expandedIds={expandedIds}
                busyId={busyId}
                onToggleExpand={toggleExpand}
                onSetStatus={(id, s) => void updateStatus(id, s)}
              />
            )}
          </div>
        ) : (
          <div className="space-y-6">
            <SwipeDeck
              cards={activeDeck}
              index={Math.min(deckIndex, activeDeck.length - 1)}
              onIndexChange={setDeckIndex}
              busyId={busyId}
              onAcknowledge={(id) => void updateStatus(id, 'acknowledged')}
              onDismiss={(id) => void updateStatus(id, 'dismissed')}
            />
            {acknowledgedLocked.length > 0 && (
              <div className="max-w-2xl mx-auto">
                <StillWatchingStrip
                  items={acknowledgedLocked}
                  expandedIds={expandedIds}
                  busyId={busyId}
                  onToggleExpand={toggleExpand}
                  onSetStatus={(id, s) => void updateStatus(id, s)}
                />
              </div>
            )}
          </div>
        )
      ) : view === 'all' ? (
        /* ── ALL INSIGHTS DEEP-DIVE LIST ── */
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            {(
              [
                { key: 'active', label: `Active (${summary?.active ?? 0})` },
                { key: 'acknowledged', label: `Acknowledged (${summary?.acknowledged ?? 0})` },
                { key: 'dismissed', label: `Cleared (${summary?.dismissed ?? 0})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                onClick={() => setStatusFilter(tab.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all border ${
                  statusFilter === tab.key
                    ? 'border-primary/40 bg-primary/10 text-primary'
                    : 'border-border bg-card text-muted-foreground hover:text-foreground'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {filteredList.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center text-sm text-muted-foreground">
              No {statusFilter} insights in this filter.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredList.map((insight) => (
                <InsightListRow
                  key={insight.id}
                  insight={insight}
                  expanded={expandedIds.has(insight.id)}
                  busy={busyId === insight.id}
                  onToggleExpand={() => toggleExpand(insight.id)}
                  onSetStatus={(s) => void updateStatus(insight.id, s)}
                />
              ))}
            </div>
          )}
        </div>
      ) : (
        /* ── WEEKLY ALLOCATION PLANNER ── */
        plan && (
          <div className="bg-card rounded-2xl border border-border p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div>
                <h2 className="font-semibold text-base">Weekly Allocation Planner</h2>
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
                  onClick={() => void handleRecalculatePlan()}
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
          </div>
        )
      )}
    </div>
  )
}

function SwipeDeck({
  cards,
  index,
  onIndexChange,
  busyId,
  onAcknowledge,
  onDismiss,
}: {
  cards: Insight[]
  index: number
  onIndexChange: (idx: number) => void
  busyId: string | null
  onAcknowledge: (id: string) => void
  onDismiss: (id: string) => void
}) {
  const card = cards[index]!
  const style = TYPE_STYLES[card.type]
  const CatIcon = CATEGORY_META[card.category].icon
  const TypeIcon = style.Icon

  const [dragX, setDragX] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [showDive, setShowDive] = useState(false)
  const startXRef = useRef(0)

  useEffect(() => {
    setShowDive(false)
    setDragX(0)
  }, [card.id])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.key === 'ArrowRight' && index < cards.length - 1) onIndexChange(index + 1)
      if (e.key === 'ArrowLeft' && index > 0) onIndexChange(index - 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [index, cards.length, onIndexChange])

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest('button, a')) return
    startXRef.current = e.clientX
    setDragging(true)
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragging) return
    setDragX(e.clientX - startXRef.current)
  }

  function handlePointerUp() {
    if (!dragging) return
    setDragging(false)
    if (dragX > 110) {
      onAcknowledge(card.id)
    } else if (dragX < -110 && card.canDismiss) {
      onDismiss(card.id)
    }
    setDragX(0)
  }

  const swipePct = Math.min(1, Math.abs(dragX) / 110)
  const tilt = dragX < 0 && !card.canDismiss ? dragX / 60 : dragX / 28

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <div className="flex items-center justify-between text-xs text-muted-foreground px-1">
        <span>
          Card <strong className="text-foreground font-mono">{index + 1}</strong> of{' '}
          <strong className="text-foreground font-mono">{cards.length}</strong>
        </span>
        <span className="hidden sm:inline">
          {card.canDismiss
            ? 'Drag right to acknowledge · Drag left to clear'
            : 'Urgent — drag right to acknowledge (cannot clear)'}
        </span>
      </div>

      {/* Stacked Card Frame */}
      <div className="relative pt-2">
        {cards.length > 1 && (
          <div className="absolute inset-x-4 top-0 bottom-3 rounded-3xl bg-card/50 border border-border/50 -z-10 scale-[0.97]" />
        )}

        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          style={{
            transform: `translateX(${dragX}px) rotate(${tilt}deg)`,
            transition: dragging ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
            touchAction: 'pan-y',
          }}
          className={`relative select-none cursor-grab active:cursor-grabbing rounded-3xl border p-6 sm:p-8 bg-card shadow-2xl shadow-black/30 ${style.border}`}
        >
          {/* Swipe stamp overlays */}
          {dragX > 25 && (
            <div
              style={{ opacity: swipePct }}
              className="pointer-events-none absolute top-5 right-5 rounded-xl border-2 border-primary bg-primary/15 text-primary px-3 py-1 text-xs font-bold tracking-widest uppercase"
            >
              Acknowledge
            </div>
          )}
          {dragX < -25 && (
            <div
              style={{ opacity: swipePct }}
              className={`pointer-events-none absolute top-5 left-5 rounded-xl border-2 px-3 py-1 text-xs font-bold tracking-widest uppercase flex items-center gap-1.5 ${
                card.canDismiss
                  ? 'border-coral bg-coral/15 text-coral'
                  : 'border-amber-accent bg-amber-accent/15 text-amber-accent'
              }`}
            >
              {card.canDismiss ? (
                'Clear'
              ) : (
                <>
                  <Lock className="w-3 h-3" />
                  Acknowledge Only
                </>
              )}
            </div>
          )}

          {/* Meta header */}
          <div className="flex items-start justify-between gap-4 mb-5">
            <div className="flex items-center gap-3">
              <div className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${style.iconBg}`}>
                <TypeIcon className="w-5 h-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider ${style.badge}`}>
                    {style.label}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground font-medium">
                    <CatIcon className="w-3 h-3" />
                    {CATEGORY_META[card.category].label}
                  </span>
                </div>
              </div>
            </div>

            {card.metric && (
              <span className="text-xl sm:text-2xl font-bold font-mono tabular-nums tracking-tight shrink-0">
                {card.metric}
              </span>
            )}
          </div>

          {/* Main Insight */}
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight leading-snug mb-3">
            {card.title}
          </h2>
          <p className="text-sm text-muted-foreground leading-relaxed mb-5">
            {card.description}
          </p>

          {/* Coaching recommendation */}
          {card.recommendation && (
            <div className="rounded-2xl bg-secondary/35 border border-border/70 px-4 py-3 mb-5">
              <p className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground mb-1">
                What to do next
              </p>
              <p className="text-xs sm:text-sm text-foreground/95 leading-relaxed">
                {card.recommendation}
              </p>
            </div>
          )}

          {/* Deep Dive Toggle */}
          {card.details.length > 0 && (
            <div className="mb-5">
              <button
                type="button"
                onClick={() => setShowDive((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
              >
                {showDive ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                {showDive ? 'Hide deep dive' : `Deep dive (${card.details.length} data points)`}
              </button>

              {showDive && (
                <div className="mt-3 rounded-2xl bg-background/50 border border-border divide-y divide-border/60 overflow-hidden">
                  {card.details.map((d, i) => (
                    <div key={i} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="font-medium truncate">{d.label}</p>
                        {d.note && <p className="text-[10px] text-muted-foreground truncate">{d.note}</p>}
                      </div>
                      <span className="font-mono font-semibold tabular-nums shrink-0">{d.value}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-border/60">
            <div className="flex items-center gap-2">
              {card.canDismiss ? (
                <button
                  type="button"
                  disabled={busyId === card.id}
                  onClick={() => onDismiss(card.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-border text-xs font-semibold text-muted-foreground hover:text-coral hover:border-coral/40 hover:bg-coral/8 transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                  Clear
                </button>
              ) : (
                <span
                  title="Urgent insights stay visible until the underlying issue is fixed."
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-amber-accent/30 bg-amber-accent/[0.06] text-[11px] font-semibold text-amber-accent"
                >
                  <Lock className="w-3 h-3" />
                  Stays visible
                </span>
              )}
              <button
                type="button"
                disabled={busyId === card.id}
                onClick={() => onAcknowledge(card.id)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold hover:opacity-90 transition-opacity"
              >
                <Check className="w-3.5 h-3.5" />
                Acknowledge
              </button>
            </div>

            {card.actionHref && card.actionLabel && (
              <Link
                to={card.actionHref as any}
                className="inline-flex items-center gap-1 text-xs font-semibold text-foreground hover:text-primary transition-colors"
              >
                {card.actionLabel}
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* Navigation bar */}
      <div className="flex items-center justify-between gap-3 pt-1">
        <button
          type="button"
          disabled={index <= 0}
          onClick={() => onIndexChange(Math.max(0, index - 1))}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-card border border-border text-xs font-semibold disabled:opacity-35 hover:bg-secondary/50 transition-colors"
        >
          <ChevronLeft className="w-4 h-4" />
          Previous
        </button>

        <div className="flex items-center gap-1.5">
          {cards.slice(0, 12).map((c, i) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onIndexChange(i)}
              aria-label={`Insight ${i + 1}`}
              className={`h-1.5 rounded-full transition-all ${
                i === index ? 'w-5 bg-primary' : 'w-1.5 bg-muted-foreground/30 hover:bg-muted-foreground/60'
              }`}
            />
          ))}
        </div>

        <button
          type="button"
          disabled={index >= cards.length - 1}
          onClick={() => onIndexChange(Math.min(cards.length - 1, index + 1))}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-card border border-border text-xs font-semibold disabled:opacity-35 hover:bg-secondary/50 transition-colors"
        >
          Next
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  )
}

function InsightListRow({
  insight,
  expanded,
  busy,
  onToggleExpand,
  onSetStatus,
}: {
  insight: Insight
  expanded: boolean
  busy: boolean
  onToggleExpand: () => void
  onSetStatus: (status: InsightAckStatus) => void
}) {
  const style = TYPE_STYLES[insight.type]
  const TypeIcon = style.Icon
  const CatIcon = CATEGORY_META[insight.category].icon

  return (
    <div className={`rounded-2xl border overflow-hidden transition-colors ${style.border} ${style.bg}`}>
      <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="flex items-start gap-3.5 flex-1 min-w-0">
          <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${style.iconBg}`}>
            <TypeIcon className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide ${style.badge}`}>
                {style.label}
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                <CatIcon className="w-3 h-3" />
                {CATEGORY_META[insight.category].label}
              </span>
              {insight.metric && (
                <span className="font-mono text-xs font-bold text-foreground">{insight.metric}</span>
              )}
            </div>
            <h3 className="text-sm font-bold text-foreground">{insight.title}</h3>
            <p className="text-xs text-muted-foreground leading-relaxed mt-1">{insight.description}</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-start">
          {(insight.details.length > 0 || insight.recommendation) && (
            <button
              type="button"
              onClick={onToggleExpand}
              className="px-2.5 py-1.5 rounded-lg border border-border bg-background/50 text-[11px] font-semibold hover:bg-secondary/60 flex items-center gap-1"
            >
              Dive
              {expanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>
          )}
          {insight.status === 'active' ? (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => onSetStatus('acknowledged')}
                title="Acknowledge"
                className="p-1.5 rounded-lg bg-primary/15 text-primary hover:bg-primary/25 transition-colors"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
              {insight.canDismiss ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onSetStatus('dismissed')}
                  title="Clear"
                  className="p-1.5 rounded-lg bg-secondary text-muted-foreground hover:text-coral hover:bg-coral/15 transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              ) : (
                <span
                  title="Urgent insight — cannot clear until resolved"
                  className="p-1.5 rounded-lg bg-amber-accent/10 text-amber-accent"
                >
                  <Lock className="w-3.5 h-3.5" />
                </span>
              )}
            </>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => onSetStatus('active')}
              title="Restore to active"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-secondary text-xs font-medium hover:text-foreground transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
              Restore
            </button>
          )}
        </div>
      </div>

      {expanded && (
        <div className="px-4 sm:px-5 pb-4 sm:pb-5 pt-3 border-t border-border/50 bg-background/30 space-y-3">
          {insight.recommendation && (
            <p className="text-xs text-foreground/90">
              <strong className="text-primary">Next step:</strong> {insight.recommendation}
            </p>
          )}
          {insight.details.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {insight.details.map((d, i) => (
                <div key={i} className="rounded-xl border border-border/60 bg-background/50 px-3 py-2">
                  <p className="text-[10px] text-muted-foreground truncate">{d.label}</p>
                  <p className="text-xs font-mono font-bold mt-0.5">{d.value}</p>
                  {d.note && <p className="text-[10px] text-muted-foreground truncate">{d.note}</p>}
                </div>
              ))}
            </div>
          )}
          {insight.actionHref && insight.actionLabel && (
            <Link
              to={insight.actionHref as any}
              className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
            >
              {insight.actionLabel}
              <ArrowRight className="w-3 h-3" />
            </Link>
          )}
        </div>
      )}
    </div>
  )
}

function StillWatchingStrip({
  items,
  expandedIds,
  busyId,
  onToggleExpand,
  onSetStatus,
}: {
  items: Insight[]
  expandedIds: Set<string>
  busyId: string | null
  onToggleExpand: (id: string) => void
  onSetStatus: (id: string, status: InsightAckStatus) => void
}) {
  return (
    <div className="space-y-2.5 pt-2">
      <div className="flex items-center justify-between px-1">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
          <Lock className="w-3 h-3 text-amber-accent" />
          Acknowledged · Still Watching ({items.length})
        </p>
        <span className="text-[10px] text-muted-foreground">
          Clears automatically once fixed
        </span>
      </div>
      <div className="space-y-2">
        {items.map((ins) => (
          <InsightListRow
            key={ins.id}
            insight={ins}
            expanded={expandedIds.has(ins.id)}
            busy={busyId === ins.id}
            onToggleExpand={() => onToggleExpand(ins.id)}
            onSetStatus={(s) => onSetStatus(ins.id, s)}
          />
        ))}
      </div>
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
