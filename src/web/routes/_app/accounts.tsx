import { createFileRoute } from '@tanstack/react-router'
import { useEffect, useMemo, useState } from 'react'
import {
  Landmark,
  CreditCard,
  PiggyBank,
  GraduationCap,
  Plus,
  RefreshCw,
  Wallet,
  TrendingUp,
  TrendingDown,
  X,
  Loader2,
} from 'lucide-react'
import { formatCurrency, timeAgo } from '../../lib/mock-data'
import { createAccount, fetchAccounts } from '../../api'

type AccountType = 'checking' | 'savings' | 'credit_card' | 'loan'

type Account = {
  id: string
  name: string
  institution: string
  type: AccountType
  balance: number
  mask: string
  lastSynced: string
  isManual?: boolean
}

export const Route = createFileRoute('/_app/accounts')({
  component: AccountsPage,
})

function AccountsPage() {
  const [showManualModal, setShowManualModal] = useState(false)
  const [loading, setLoading] = useState(true)
  const [accounts, setAccounts] = useState<Account[]>([])
  const [error, setError] = useState<string | null>(null)

  async function refreshData() {
    setLoading(true)
    setError(null)
    try {
      const accountList = await fetchAccounts()
      setAccounts(accountList as Account[])
    } catch (err: any) {
      setError(String(err?.message ?? err))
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

  const totalAssets = bankAccounts.reduce((sum, a) => sum + a.balance, 0)
  const totalDebt = debtAccounts.reduce((sum, a) => sum + Math.abs(a.balance), 0)
  const netWorth = totalAssets - totalDebt

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 animate-fade-in-up">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Accounts</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Manage your manual bank and debt accounts
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => setShowManualModal(true)}
            className="flex items-center gap-2 bg-primary text-primary-foreground px-4 py-2 rounded-xl text-xs font-semibold hover:opacity-90 transition-opacity active:scale-[0.98]"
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

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 animate-fade-in-up stagger-1">
        <MetricCard title="Total Assets" value={formatCurrency(totalAssets)} icon={<TrendingUp className="w-4 h-4 text-primary" />} />
        <MetricCard title="Total Debt" value={formatCurrency(totalDebt)} icon={<TrendingDown className="w-4 h-4 text-coral" />} danger />
        <MetricCard
          title="Net Worth"
          value={formatCurrency(netWorth)}
          icon={<Wallet className="w-4 h-4 text-amber-accent" />}
          danger={netWorth < 0}
        />
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin" />
          Loading account data...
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
                <AccountCard key={account.id} account={account} onRefresh={refreshData} />
              ))}
              {bankAccounts.length === 0 && (
                <EmptyCard message="No bank accounts yet. Add a manual account to get started." />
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
                <AccountCard key={account.id} account={account} isDebt onRefresh={refreshData} />
              ))}
              {debtAccounts.length === 0 && (
                <EmptyCard message="No debt accounts yet." />
              )}
            </div>
          </section>
        </>
      )}

      {showManualModal && (
        <ManualAccountModal
          onClose={() => setShowManualModal(false)}
          onCreated={async () => {
            await refreshData()
            setShowManualModal(false)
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
  danger,
}: {
  title: string
  value: string
  icon: React.ReactNode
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
      <p className={`text-2xl font-bold tabular-nums ${danger ? 'text-coral' : 'text-primary'}`}>
        {value}
      </p>
    </div>
  )
}

function EmptyCard({ message }: { message: string }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-5 text-xs text-muted-foreground">
      {message}
    </div>
  )
}

function AccountCard({
  account,
  isDebt,
  onRefresh,
}: {
  account: Account
  isDebt?: boolean
  onRefresh: () => Promise<void>
}) {
  const iconMap = {
    checking: Landmark,
    savings: PiggyBank,
    credit_card: CreditCard,
    loan: GraduationCap,
  }
  const Icon = iconMap[account.type]

  return (
    <div className="bg-card rounded-2xl border border-border p-4 sm:p-5 card-hover group">
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-3">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center ${
              isDebt ? 'bg-coral/10' : 'bg-primary/10'
            }`}
          >
            <Icon className={`w-4.5 h-4.5 ${isDebt ? 'text-coral' : 'text-primary'}`} />
          </div>
          <div>
            <p className="text-sm font-semibold">{account.name}</p>
            <p className="text-xs text-muted-foreground">
              {account.institution} &middot; ••{account.mask}
            </p>
          </div>
        </div>
        <button
          onClick={() => void onRefresh()}
          className="opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground hover:text-foreground"
          title="Refresh"
        >
          <RefreshCw className="w-3.5 h-3.5" />
        </button>
      </div>
      <p className={`text-xl font-bold tabular-nums ${isDebt ? 'text-coral' : ''}`}>
        {formatCurrency(account.balance)}
      </p>
      <p className="text-[10px] text-muted-foreground mt-1.5">Synced {timeAgo(account.lastSynced)}</p>
      {account.isManual && (
        <span className="mt-2 inline-block rounded-md bg-secondary px-2 py-1 text-[10px] text-muted-foreground">
          Manual
        </span>
      )}
    </div>
  )
}

function Modal({
  children,
  onClose,
  title,
}: {
  children: React.ReactNode
  onClose: () => void
  title: string
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative bg-card border border-border rounded-2xl p-6 w-full max-w-md animate-fade-in-up">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-semibold">{title}</h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

function ManualAccountModal({
  onClose,
  onCreated,
}: {
  onClose: () => void
  onCreated: () => Promise<void>
}) {
  const [name, setName] = useState('')
  const [institution, setInstitution] = useState('')
  const [type, setType] = useState<AccountType>('checking')
  const [balance, setBalance] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit() {
    if (!name.trim() || !institution.trim()) return
    setLoading(true)
    await createAccount({
      name: name.trim(),
      institution: institution.trim(),
      type,
      balance: Number(balance || '0'),
    })
    await onCreated()
    setLoading(false)
  }

  return (
    <Modal onClose={onClose} title="Add Manual Account">
      <div className="space-y-4 py-2">
        <div>
          <label className="text-xs font-medium text-muted-foreground block mb-1.5">Account Name</label>
          <input
            type="text"
            placeholder="e.g., Chase Checking"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full bg-secondary/50 border border-border rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/30"
            autoFocus
          />
        </div>
        <div>
          <label className="text-xs font-medium text-muted-foreground block mb-1.5">Institution</label>
          <input
            type="text"
            placeholder="e.g., Local Credit Union"
            value={institution}
            onChange={(e) => setInstitution(e.target.value)}
            className="w-full bg-secondary/50 border border-border rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-medium text-muted-foreground block mb-1.5">Type</label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as AccountType)}
              className="w-full bg-secondary/50 border border-border rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/30"
            >
              <option value="checking">Checking</option>
              <option value="savings">Savings</option>
              <option value="credit_card">Credit Card</option>
              <option value="loan">Loan</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground block mb-1.5">Balance</label>
            <input
              type="number"
              placeholder="0.00"
              value={balance}
              onChange={(e) => setBalance(e.target.value)}
              className="w-full bg-secondary/50 border border-border rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>
        </div>
        <button
          onClick={() => void handleSubmit()}
          disabled={!name.trim() || !institution.trim() || loading}
          className="w-full bg-primary text-primary-foreground py-3 rounded-xl font-semibold text-sm hover:opacity-90 transition-opacity mt-2 disabled:opacity-40"
        >
          {loading ? 'Adding...' : 'Add Account'}
        </button>
      </div>
    </Modal>
  )
}
