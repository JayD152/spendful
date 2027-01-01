import { createFileRoute, Link } from '@tanstack/react-router'
import { useEffect, useMemo, useState } from 'react'
import {
  Landmark,
  CreditCard,
  PiggyBank,
  GraduationCap,
  Plus,
  Wallet,
  TrendingUp,
  TrendingDown,
  X,
  Loader2,
  Pencil,
  Trash2,
  ClipboardCheck,
} from 'lucide-react'
import {
  createAccount,
  deleteAccount,
  fetchAccounts,
  updateAccount,
  type AccountType,
  type AppAccount,
} from '../../api'
import { formatCurrency, formatFullDate } from '../../lib/format'

export const Route = createFileRoute('/_app/accounts')({
  component: AccountsPage,
})

function AccountsPage() {
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing] = useState<AppAccount | null>(null)
  const [loading, setLoading] = useState(true)
  const [accounts, setAccounts] = useState<AppAccount[]>([])
  const [error, setError] = useState<string | null>(null)

  async function refreshData() {
    setLoading(true)
    setError(null)
    try {
      const accountList = await fetchAccounts()
      setAccounts(accountList)
    } catch (err: any) {
      setError(String(err?.response?.data?.error ?? err?.message ?? err))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void refreshData()
  }, [])

  const bankAccounts = useMemo(
    () => accounts.filter((a) => a.type === 'checking' || a.type === 'savings'),
    [accounts],
  )
  const debtAccounts = useMemo(
    () => accounts.filter((a) => a.type === 'credit_card' || a.type === 'loan'),
    [accounts],
  )
  const creditCardAccounts = useMemo(
    () => accounts.filter((a) => a.type === 'credit_card'),
    [accounts],
  )

  const totalAssets = bankAccounts.reduce((sum, a) => sum + a.balance, 0)
  const totalDebt = debtAccounts.reduce((sum, a) => sum + Math.abs(a.balance), 0)
  const netWorth = totalAssets - totalDebt
  const totalCreditUsed = creditCardAccounts.reduce((sum, a) => sum + Math.max(0, a.balance), 0)
  const totalCreditLimit = creditCardAccounts.reduce((sum, a) => sum + (a.maxLimit ?? 0), 0)
  const utilizationPct = totalCreditLimit > 0 ? (totalCreditUsed / totalCreditLimit) * 100 : null

  async function handleDelete(id: number) {
    await deleteAccount(id)
    await refreshData()
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 animate-fade-in-up">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Accounts & Debt</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Manually track your bank accounts, credit cards, and loans
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <Link
            to="/check-in"
            className="flex items-center gap-1.5 border border-border bg-card hover:bg-secondary/50 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-colors"
          >
            <ClipboardCheck className="w-3.5 h-3.5 text-primary" />
            Weekly Check-In
          </Link>
          <button
            onClick={() => {
              setEditing(null)
              setShowModal(true)
            }}
            className="flex items-center gap-2 bg-primary text-primary-foreground px-4 py-2.5 rounded-xl text-xs font-semibold hover:opacity-90 transition-opacity active:scale-[0.98]"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Account
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-coral/30 bg-coral/5 px-4 py-3 text-xs text-coral">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4 animate-fade-in-up stagger-1">
        <MetricCard
          title="Bank Cash"
          value={formatCurrency(totalAssets)}
          icon={<TrendingUp className="w-4 h-4 text-primary" />}
        />
        <MetricCard
          title="Total Debt"
          value={formatCurrency(totalDebt)}
          icon={<TrendingDown className="w-4 h-4 text-coral" />}
          danger
        />
        <MetricCard
          title="Net Worth"
          value={formatCurrency(netWorth)}
          icon={<Wallet className="w-4 h-4 text-amber-accent" />}
          danger={netWorth < 0}
        />
        <MetricCard
          title="Card Utilization"
          value={utilizationPct !== null ? `${utilizationPct.toFixed(1)}%` : 'N/A'}
          icon={<CreditCard className="w-4 h-4 text-coral" />}
          helperText={
            totalCreditLimit > 0
              ? `${formatCurrency(totalCreditUsed)} of ${formatCurrency(totalCreditLimit)}`
              : 'Add credit limits to calculate'
          }
          danger={utilizationPct !== null && utilizationPct >= 30}
        />
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin" />
          Loading accounts...
        </div>
      ) : (
        <>
          <section className="animate-fade-in-up stagger-2">
            <div className="flex items-center gap-2 mb-3">
              <Landmark className="w-4 h-4 text-primary" />
              <h2 className="font-semibold text-sm">Bank Accounts</h2>
              <span className="text-xs text-muted-foreground ml-1">({bankAccounts.length})</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {bankAccounts.map((account) => (
                <AccountCard
                  key={account.id}
                  account={account}
                  onEdit={() => {
                    setEditing(account)
                    setShowModal(true)
                  }}
                  onDelete={() => void handleDelete(account.id)}
                />
              ))}
              {bankAccounts.length === 0 && (
                <EmptyCard message="No bank accounts yet. Add checking or savings accounts to track your balances." />
              )}
            </div>
          </section>

          <section className="animate-fade-in-up stagger-3">
            <div className="flex items-center gap-2 mb-3">
              <CreditCard className="w-4 h-4 text-coral" />
              <h2 className="font-semibold text-sm">Debt Accounts</h2>
              <span className="text-xs text-muted-foreground ml-1">({debtAccounts.length})</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {debtAccounts.map((account) => (
                <AccountCard
                  key={account.id}
                  account={account}
                  isDebt
                  onEdit={() => {
                    setEditing(account)
                    setShowModal(true)
                  }}
                  onDelete={() => void handleDelete(account.id)}
                />
              ))}
              {debtAccounts.length === 0 && (
                <EmptyCard message="No debt accounts added yet." />
              )}
            </div>
          </section>
        </>
      )}

      {showModal && (
        <AccountModal
          initial={editing}
          onClose={() => {
            setShowModal(false)
            setEditing(null)
          }}
          onSaved={async () => {
            setShowModal(false)
            setEditing(null)
            await refreshData()
          }}
        />
      )}
    </div>
  )
}

function MetricCard({
  title,
  value,
  icon,
  helperText,
  danger,
}: {
  title: string
  value: string
  icon: React.ReactNode
  helperText?: string
  danger?: boolean
}) {
  return (
    <div className="bg-card rounded-2xl border border-border p-5">
      <div className="flex items-center gap-2 mb-3">
        <div className="w-7 h-7 rounded-lg bg-secondary/60 flex items-center justify-center">
          {icon}
        </div>
        <span className="text-xs text-muted-foreground font-medium">{title}</span>
      </div>
      <p className={`text-2xl font-bold font-mono tabular-nums ${danger ? 'text-coral' : 'text-primary'}`}>
        {value}
      </p>
      {helperText && <p className="text-[10px] text-muted-foreground mt-1.5">{helperText}</p>}
    </div>
  )
}

function EmptyCard({ message }: { message: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-border bg-card/60 p-5 text-xs text-muted-foreground">
      {message}
    </div>
  )
}

function AccountCard({
  account,
  isDebt,
  onEdit,
  onDelete,
}: {
  account: AppAccount
  isDebt?: boolean
  onEdit: () => void
  onDelete: () => void
}) {
  const iconMap = {
    checking: Landmark,
    savings: PiggyBank,
    credit_card: CreditCard,
    loan: GraduationCap,
  }
  const Icon = iconMap[account.type]
  const utilization =
    account.type === 'credit_card' && account.maxLimit && account.maxLimit > 0
      ? Math.min((account.balance / account.maxLimit) * 100, 999)
      : null

  return (
    <div className="bg-card rounded-2xl border border-border p-4 sm:p-5 card-hover group">
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              isDebt ? 'bg-coral/10' : 'bg-primary/10'
            }`}
          >
            <Icon className={`w-4.5 h-4.5 ${isDebt ? 'text-coral' : 'text-primary'}`} />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold truncate">{account.name}</p>
            <p className="text-xs text-muted-foreground truncate">
              {account.institution}
              {account.mask ? ` · ••${account.mask}` : ''}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={onEdit}
            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary/60 transition-colors"
            title="Edit account"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onDelete}
            className="p-1.5 rounded-lg text-muted-foreground hover:text-coral hover:bg-coral/10 transition-colors"
            title="Delete account"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <p className={`text-xl font-bold font-mono tabular-nums ${isDebt ? 'text-coral' : ''}`}>
        {formatCurrency(account.balance)}
        {isDebt && (
          <span className="text-[11px] font-sans font-normal text-muted-foreground ml-1.5">owed</span>
        )}
      </p>

      {account.type === 'credit_card' && (
        <div className="mt-2.5 space-y-1.5">
          <div className="flex items-center justify-between text-[10px] text-muted-foreground">
            <span>
              Limit: {account.maxLimit && account.maxLimit > 0 ? formatCurrency(account.maxLimit) : 'Not set'}
            </span>
            <span>{utilization !== null ? `${utilization.toFixed(1)}% used` : ''}</span>
          </div>
          {account.dueDay && (
            <p className="text-[10px] text-muted-foreground">Due monthly on day {account.dueDay}</p>
          )}
          {utilization !== null && (
            <div className="h-1.5 bg-secondary rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full ${utilization >= 30 ? 'bg-coral' : 'bg-primary'}`}
                style={{ width: `${Math.min(utilization, 100)}%` }}
              />
            </div>
          )}
        </div>
      )}

      <p className="text-[10px] text-muted-foreground mt-2.5">
        Updated {formatFullDate(account.updatedAt)}
      </p>
    </div>
  )
}

function AccountModal({
  initial,
  onClose,
  onSaved,
}: {
  initial: AppAccount | null
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const [name, setName] = useState(initial?.name ?? '')
  const [institution, setInstitution] = useState(initial?.institution ?? '')
  const [type, setType] = useState<AccountType>(initial?.type ?? 'checking')
  const [balance, setBalance] = useState(initial ? String(initial.balance) : '')
  const [maxLimit, setMaxLimit] = useState(initial?.maxLimit ? String(initial.maxLimit) : '')
  const [dueDay, setDueDay] = useState(initial?.dueDay ? String(initial.dueDay) : '')
  const [mask, setMask] = useState(initial?.mask ?? '')
  const [formError, setFormError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const isDebt = type === 'credit_card' || type === 'loan'

  async function handleSubmit() {
    if (!name.trim()) return
    const parsedMaxLimit = Number(maxLimit || '0')
    const parsedDueDay = Number(dueDay || '0')
    if (type === 'credit_card' && maxLimit && (!Number.isFinite(parsedMaxLimit) || parsedMaxLimit <= 0)) {
      setFormError('Max limit must be greater than 0.')
      return
    }
    if (type === 'credit_card' && dueDay && (!Number.isInteger(parsedDueDay) || parsedDueDay < 1 || parsedDueDay > 31)) {
      setFormError('Due day must be between 1 and 31.')
      return
    }

    setFormError(null)
    setLoading(true)
    try {
      const payload = {
        name: name.trim(),
        institution: institution.trim() || 'Personal',
        type,
        balance: Number(balance || '0'),
        maxLimit: type === 'credit_card' && parsedMaxLimit > 0 ? parsedMaxLimit : undefined,
        dueDay: type === 'credit_card' && parsedDueDay >= 1 ? parsedDueDay : undefined,
        mask: mask.trim() || undefined,
      }
      if (initial) {
        await updateAccount(initial.id, {
          ...payload,
          maxLimit: payload.maxLimit ?? null,
          dueDay: payload.dueDay ?? null,
        })
      } else {
        await createAccount(payload)
      }
      await onSaved()
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-xs" onClick={onClose} />
      <div className="relative bg-card border border-border rounded-2xl p-6 w-full max-w-md animate-fade-in-up">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-bold">{initial ? 'Edit Account' : 'Add Account'}</h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-4">
          <div>
            <label className="text-xs font-medium text-muted-foreground block mb-1.5">Account Name</label>
            <input
              type="text"
              placeholder="e.g., Main Checking, Visa Card"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full bg-secondary/50 border border-border rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/30"
              autoFocus
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-muted-foreground block mb-1.5">Institution</label>
              <input
                type="text"
                placeholder="e.g., Chase, Ally"
                value={institution}
                onChange={(e) => setInstitution(e.target.value)}
                className="w-full bg-secondary/50 border border-border rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground block mb-1.5">Last 4 (optional)</label>
              <input
                type="text"
                maxLength={4}
                placeholder="4829"
                value={mask}
                onChange={(e) => setMask(e.target.value)}
                className="w-full bg-secondary/50 border border-border rounded-xl px-3 py-2.5 text-sm font-mono outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-muted-foreground block mb-1.5">Type</label>
              <select
                value={type}
                onChange={(e) => {
                  setType(e.target.value as AccountType)
                  setFormError(null)
                }}
                className="w-full bg-secondary/50 border border-border rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/30"
              >
                <option value="checking">Checking</option>
                <option value="savings">Savings</option>
                <option value="credit_card">Credit Card</option>
                <option value="loan">Loan</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground block mb-1.5">
                {isDebt ? 'Amount Owed' : 'Current Balance'}
              </label>
              <input
                type="number"
                step="0.01"
                placeholder="0.00"
                value={balance}
                onChange={(e) => setBalance(e.target.value)}
                className="w-full bg-secondary/50 border border-border rounded-xl px-3 py-2.5 text-sm font-mono tabular-nums outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
          </div>

          {type === 'credit_card' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-muted-foreground block mb-1.5">
                  Credit Limit (optional)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="5000"
                  value={maxLimit}
                  onChange={(e) => setMaxLimit(e.target.value)}
                  className="w-full bg-secondary/50 border border-border rounded-xl px-3 py-2.5 text-sm font-mono tabular-nums outline-none focus:ring-2 focus:ring-primary/30"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground block mb-1.5">
                  Due Day (1–31)
                </label>
                <input
                  type="number"
                  min="1"
                  max="31"
                  placeholder="25"
                  value={dueDay}
                  onChange={(e) => setDueDay(e.target.value)}
                  className="w-full bg-secondary/50 border border-border rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/30"
                />
              </div>
            </div>
          )}

          {formError && <p className="text-xs text-coral">{formError}</p>}

          <button
            onClick={() => void handleSubmit()}
            disabled={!name.trim() || loading}
            className="w-full bg-primary text-primary-foreground py-3 rounded-xl font-bold text-sm hover:opacity-90 transition-opacity disabled:opacity-40"
          >
            {loading ? 'Saving...' : initial ? 'Save Changes' : 'Add Account'}
          </button>
        </div>
      </div>
    </div>
  )
}
