import { createFileRoute } from '@tanstack/react-router'
import { useEffect, useMemo, useState } from 'react'
import {
  Repeat,
  Plus,
  Trash2,
  Pencil,
  Calendar,
  Loader2,
  X,
  Pause,
  Play,
  Receipt,
  Clock,
} from 'lucide-react'
import {
  createSubscription,
  deleteSubscription,
  fetchSubscriptions,
  updateSubscription,
  type AppSubscription,
  type BillingCycle,
  type SubscriptionKind,
} from '../../api'
import { formatCurrency, formatFullDate, formatRelativeDays, todayIso } from '../../lib/format'

export const Route = createFileRoute('/_app/subscriptions')({
  component: SubscriptionsPage,
})

const categories = [
  'Subscriptions',
  'Streaming',
  'Housing',
  'Utilities',
  'Phone & Internet',
  'Insurance',
  'Health & Fitness',
  'Software',
  'Other',
]

function SubscriptionsPage() {
  const [subscriptions, setSubscriptions] = useState<AppSubscription[]>([])
  const [summary, setSummary] = useState({
    activeCount: 0,
    monthlyTotal: 0,
    weeklyTotal: 0,
    dueNext7Days: 0,
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<'all' | 'subscription' | 'bill'>('all')
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing] = useState<AppSubscription | null>(null)

  async function refresh() {
    setLoading(true)
    setError(null)
    try {
      const data = await fetchSubscriptions()
      setSubscriptions(data.subscriptions)
      setSummary(data.summary)
    } catch (err: any) {
      setError(String(err?.response?.data?.error ?? err?.message ?? err))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void refresh()
  }, [])

  const filtered = useMemo(
    () => subscriptions.filter((s) => filter === 'all' || s.kind === filter),
    [subscriptions, filter],
  )

  const upcoming7 = useMemo(
    () => subscriptions.filter((s) => s.isActive && s.daysUntilNext <= 7),
    [subscriptions],
  )

  async function handleToggleActive(sub: AppSubscription) {
    await updateSubscription(sub.id, { isActive: !sub.isActive })
    await refresh()
  }

  async function handleDelete(id: number) {
    await deleteSubscription(id)
    await refresh()
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 animate-fade-in-up">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2.5">
            <Repeat className="w-6 h-6 text-primary" />
            Subscriptions & Bills
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Track every recurring charge, its amount, and its billing date.
          </p>
        </div>
        <button
          onClick={() => {
            setEditing(null)
            setShowModal(true)
          }}
          className="inline-flex items-center gap-2 bg-primary text-primary-foreground px-4 py-2.5 rounded-xl text-xs font-semibold hover:opacity-90 transition-opacity active:scale-[0.98]"
        >
          <Plus className="w-4 h-4" />
          Add Subscription
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-coral/30 bg-coral/5 px-4 py-3 text-xs text-coral">
          {error}
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 animate-fade-in-up stagger-1">
        <div className="bg-card rounded-2xl border border-border p-5">
          <p className="text-xs text-muted-foreground font-medium">Monthly Total</p>
          <p className="text-2xl font-bold font-mono tabular-nums mt-2">
            {formatCurrency(summary.monthlyTotal)}
          </p>
          <p className="text-[11px] text-muted-foreground mt-1">
            {summary.activeCount} active recurring
          </p>
        </div>
        <div className="bg-card rounded-2xl border border-border p-5">
          <p className="text-xs text-muted-foreground font-medium">Weekly Cost</p>
          <p className="text-2xl font-bold font-mono tabular-nums mt-2 text-amber-accent">
            {formatCurrency(summary.weeklyTotal)}
          </p>
          <p className="text-[11px] text-muted-foreground mt-1">Set aside each week</p>
        </div>
        <div className="bg-card rounded-2xl border border-border p-5">
          <p className="text-xs text-muted-foreground font-medium">Due Next 7 Days</p>
          <p className="text-2xl font-bold font-mono tabular-nums mt-2 text-coral">
            {formatCurrency(summary.dueNext7Days)}
          </p>
          <p className="text-[11px] text-muted-foreground mt-1">
            {upcoming7.length} upcoming charge{upcoming7.length === 1 ? '' : 's'}
          </p>
        </div>
        <div className="bg-card rounded-2xl border border-border p-5">
          <p className="text-xs text-muted-foreground font-medium">Yearly Projection</p>
          <p className="text-2xl font-bold font-mono tabular-nums mt-2 text-chart-3">
            {formatCurrency(summary.monthlyTotal * 12)}
          </p>
          <p className="text-[11px] text-muted-foreground mt-1">Active items only</p>
        </div>
      </div>

      {/* Upcoming Alert Strip */}
      {upcoming7.length > 0 && (
        <div className="rounded-2xl border border-amber-accent/25 bg-amber-accent/[0.05] p-4 sm:p-5 animate-fade-in-up stagger-2">
          <div className="flex items-center gap-2 mb-3">
            <Clock className="w-4 h-4 text-amber-accent" />
            <h2 className="text-xs font-semibold uppercase tracking-wider text-amber-accent">
              Coming up in the next 7 days
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {upcoming7.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between gap-2 rounded-xl bg-background/60 border border-border px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">{s.name}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {formatFullDate(s.effectiveNextDate)} &middot; {formatRelativeDays(s.daysUntilNext)}
                  </p>
                </div>
                <span className="font-mono font-bold text-sm text-amber-accent tabular-nums">
                  {formatCurrency(s.amount)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filter Pills */}
      <div className="flex items-center gap-2">
        {(
          [
            { key: 'all', label: 'All' },
            { key: 'subscription', label: 'Subscriptions' },
            { key: 'bill', label: 'Bills' },
          ] as const
        ).map((item) => (
          <button
            key={item.key}
            onClick={() => setFilter(item.key)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
              filter === item.key
                ? 'bg-primary/15 text-primary'
                : 'bg-secondary/50 text-muted-foreground hover:text-foreground'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* List */}
      {loading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground py-8">
          <Loader2 className="w-4 h-4 animate-spin" />
          Loading subscriptions...
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-card rounded-2xl border border-border p-10 text-center">
          <Repeat className="w-8 h-8 text-muted-foreground/35 mx-auto mb-3" />
          <p className="text-sm font-medium">No subscriptions or bills yet</p>
          <p className="text-xs text-muted-foreground mt-1">
            Add your recurring services and due dates so they automatically roll into your weekly check-ins.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {filtered.map((sub) => {
            const soon = sub.isActive && sub.daysUntilNext <= 7
            return (
              <div
                key={sub.id}
                className={`bg-card rounded-2xl border p-5 flex flex-col gap-3 card-hover ${
                  soon ? 'border-amber-accent/35' : 'border-border'
                } ${!sub.isActive ? 'opacity-55' : ''}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        sub.kind === 'bill' ? 'bg-coral/12 text-coral' : 'bg-chart-3/12 text-chart-3'
                      }`}
                    >
                      {sub.kind === 'bill' ? (
                        <Receipt className="w-4 h-4" />
                      ) : (
                        <Repeat className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold truncate">{sub.name}</p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        {sub.category} &middot; {sub.billingCycle}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => void handleToggleActive(sub)}
                      className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary/60 transition-colors"
                      title={sub.isActive ? 'Pause' : 'Resume'}
                    >
                      {sub.isActive ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      onClick={() => {
                        setEditing(sub)
                        setShowModal(true)
                      }}
                      className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary/60 transition-colors"
                      title="Edit"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => void handleDelete(sub.id)}
                      className="p-1.5 rounded-lg text-muted-foreground hover:text-coral hover:bg-coral/10 transition-colors"
                      title="Delete"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-xl font-bold font-mono tabular-nums">
                    {formatCurrency(sub.amount)}
                    <span className="text-xs font-sans font-normal text-muted-foreground ml-1">
                      /{sub.billingCycle === 'weekly' ? 'wk' : sub.billingCycle === 'yearly' ? 'yr' : 'mo'}
                    </span>
                  </p>
                  <span className="text-[11px] font-mono text-muted-foreground">
                    {formatCurrency(sub.weeklyAmount)}/wk
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-border/60 text-[11px]">
                  <span className="flex items-center gap-1.5 text-muted-foreground">
                    <Calendar className="w-3 h-3" />
                    Next: {formatFullDate(sub.effectiveNextDate)}
                  </span>
                  {sub.isActive ? (
                    <span
                      className={`px-2 py-0.5 rounded-full font-semibold ${
                        soon ? 'bg-amber-accent/15 text-amber-accent' : 'bg-secondary text-muted-foreground'
                      }`}
                    >
                      {formatRelativeDays(sub.daysUntilNext)}
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full bg-secondary text-muted-foreground font-semibold">
                      Paused
                    </span>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {showModal && (
        <SubscriptionModal
          initial={editing}
          onClose={() => setShowModal(false)}
          onSaved={async () => {
            setShowModal(false)
            setEditing(null)
            await refresh()
          }}
        />
      )}
    </div>
  )
}

function SubscriptionModal({
  initial,
  onClose,
  onSaved,
}: {
  initial: AppSubscription | null
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const [name, setName] = useState(initial?.name ?? '')
  const [amount, setAmount] = useState(initial ? String(initial.amount) : '')
  const [category, setCategory] = useState(initial?.category ?? 'Subscriptions')
  const [billingCycle, setBillingCycle] = useState<BillingCycle>(initial?.billingCycle ?? 'monthly')
  const [kind, setKind] = useState<SubscriptionKind>(initial?.kind ?? 'subscription')
  const [nextBillingDate, setNextBillingDate] = useState(initial?.nextBillingDate ?? todayIso())
  const [saving, setSaving] = useState(false)

  async function handleSubmit() {
    if (!name.trim()) return
    const parsedAmount = Number(amount || '0')
    if (!Number.isFinite(parsedAmount) || parsedAmount < 0) return

    setSaving(true)
    try {
      if (initial) {
        await updateSubscription(initial.id, {
          name: name.trim(),
          amount: parsedAmount,
          category,
          billingCycle,
          kind,
          nextBillingDate,
        })
      } else {
        await createSubscription({
          name: name.trim(),
          amount: parsedAmount,
          category,
          billingCycle,
          kind,
          nextBillingDate,
        })
      }
      await onSaved()
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-xs" onClick={onClose} />
      <div className="relative bg-card border border-border rounded-2xl p-6 w-full max-w-md animate-fade-in-up">
        <div className="flex items-center justify-between mb-5">
          <h2 className="font-bold">{initial ? 'Edit Recurring Charge' : 'Add Subscription or Bill'}</h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {(['subscription', 'bill'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKind(k)}
                className={`py-2.5 rounded-xl text-xs font-semibold capitalize border transition-all ${
                  kind === k
                    ? 'border-primary bg-primary/10 text-primary'
                    : 'border-border bg-secondary/30 text-muted-foreground'
                }`}
              >
                {k === 'bill' ? 'Recurring Bill' : 'Subscription'}
              </button>
            ))}
          </div>

          <div>
            <label className="text-xs font-medium text-muted-foreground block mb-1.5">Name</label>
            <input
              type="text"
              placeholder="e.g., Netflix, Rent, Phone Bill"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full bg-secondary/50 border border-border rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/30"
              autoFocus
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-muted-foreground block mb-1.5">Amount</label>
              <input
                type="number"
                min="0"
                step="0.01"
                placeholder="15.99"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full bg-secondary/50 border border-border rounded-xl px-3 py-2.5 text-sm font-mono tabular-nums outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground block mb-1.5">Cycle</label>
              <select
                value={billingCycle}
                onChange={(e) => setBillingCycle(e.target.value as BillingCycle)}
                className="w-full bg-secondary/50 border border-border rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/30"
              >
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="yearly">Yearly</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-muted-foreground block mb-1.5">Billing Date</label>
              <input
                type="date"
                value={nextBillingDate}
                onChange={(e) => setNextBillingDate(e.target.value)}
                className="w-full bg-secondary/50 border border-border rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground block mb-1.5">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full bg-secondary/50 border border-border rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/30"
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleSubmit()}
            disabled={!name.trim() || saving}
            className="w-full bg-primary text-primary-foreground py-3 rounded-xl font-bold text-sm hover:opacity-90 transition-opacity disabled:opacity-40"
          >
            {saving ? 'Saving...' : initial ? 'Save Changes' : 'Add Recurring Charge'}
          </button>
        </div>
      </div>
    </div>
  )
}
