import { createFileRoute } from '@tanstack/react-router'
import { useCallback, useEffect, useMemo, useState } from 'react'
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
  ToggleLeft,
  ToggleRight,
  X,
  Loader2,
  Unplug,
} from 'lucide-react'
import { formatCurrency, timeAgo } from '../../lib/mock-data'
import {
  createAccount,
  disconnectTeller,
  fetchAccounts,
  getTellerConfig,
  getTellerStatus,
  saveTellerEnrollment,
} from '../../api'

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

declare global {
  interface Window {
    TellerConnect?: {
      setup: (config: Record<string, unknown>) => { open: () => void }
    }
  }
}

export const Route = createFileRoute('/_app/accounts')({
  component: AccountsPage,
})

async function ensureTellerScriptLoaded() {
  if (typeof window === 'undefined') return
  if (window.TellerConnect) return

  await new Promise<void>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://cdn.teller.io/connect/connect.js'
    script.async = false
    script.onload = () => resolve()
    script.onerror = () => reject(new Error('Failed to load Teller Connect script'))
    document.body.appendChild(script)
  })
}

function AccountsPage() {
  const [manualMode, setManualMode] = useState(false)
  const [showLinkModal, setShowLinkModal] = useState(false)
  const [showManualModal, setShowManualModal] = useState(false)
  const [loading, setLoading] = useState(true)
  const [accounts, setAccounts] = useState<Account[]>([])
  const [isConnected, setIsConnected] = useState(false)
  const [linkedBanks, setLinkedBanks] = useState(0)
  const [maxLinkedBanks, setMaxLinkedBanks] = useState(5)
  const [error, setError] = useState<string | null>(null)

  const refreshData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [status, accountList] = await Promise.all([getTellerStatus(), fetchAccounts()])
      setIsConnected(status.connected)
      setLinkedBanks(Number(status.linkedBanks ?? 0))
      setMaxLinkedBanks(Number(status.maxLinkedBanks ?? 5))
      setAccounts(accountList as Account[])
    } catch (err: any) {
      setError(String(err?.message ?? err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refreshData()
  }, [refreshData])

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

  async function handleDisconnect() {
    await disconnectTeller()
    await refreshData()
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 animate-fade-in-up">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Accounts</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Manage your linked bank and debt accounts
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            Linked banks: {linkedBanks}/{maxLinkedBanks} (one bank can include multiple accounts)
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => setManualMode(!manualMode)}
            className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium border border-border hover:bg-secondary/50 transition-colors"
          >
            {manualMode ? (
              <ToggleRight className="w-4 h-4 text-primary" />
            ) : (
              <ToggleLeft className="w-4 h-4 text-muted-foreground" />
            )}
            Manual Mode {manualMode ? 'On' : 'Off'}
          </button>

          {isConnected && !manualMode && (
            <button
              onClick={handleDisconnect}
              className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium border border-border hover:bg-secondary/50 transition-colors"
            >
              <Unplug className="w-3.5 h-3.5" />
              Disconnect
            </button>
          )}

          <button
            onClick={() => (manualMode ? setShowManualModal(true) : setShowLinkModal(true))}
            disabled={!manualMode && linkedBanks >= maxLinkedBanks}
            className="flex items-center gap-2 bg-primary text-primary-foreground px-4 py-2 rounded-xl text-xs font-semibold hover:opacity-90 transition-opacity active:scale-[0.98]"
          >
            <Plus className="w-3.5 h-3.5" />
            {manualMode ? 'Add Account' : isConnected ? 'Add Bank' : 'Link Account'}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-coral/30 bg-coral/5 px-4 py-3 text-xs text-coral">
          {error}
        </div>
      )}

      {!manualMode && linkedBanks >= maxLinkedBanks && (
        <div className="rounded-xl border border-border bg-card px-4 py-3 text-xs text-muted-foreground">
          You’ve reached the linked bank limit ({maxLinkedBanks}). Existing linked banks can still include multiple accounts.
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
          Loading real account data...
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
                <EmptyCard message="No bank accounts yet. Connect Teller to pull live balances." />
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
                <EmptyCard message="No debt accounts detected yet." />
              )}
            </div>
          </section>
        </>
      )}

      {showLinkModal && (
        <TellerConnectModal
          onClose={() => setShowLinkModal(false)}
          onConnected={async () => {
            await refreshData()
            setShowLinkModal(false)
          }}
        />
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

function TellerConnectModal({
  onClose,
  onConnected,
}: {
  onClose: () => void
  onConnected: () => Promise<void>
}) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function launchTellerConnect() {
    setLoading(true)
    setError(null)
    try {
      const config = await getTellerConfig()
      if (!config.configured) {
        throw new Error('Missing TELLER_APPLICATION_ID in environment configuration.')
      }

      await ensureTellerScriptLoaded()
      const client = window.TellerConnect?.setup({
        applicationId: config.applicationId,
        environment: config.environment,
        products: config.products,
        onSuccess: async (enrollment: any) => {
          const accessToken =
            enrollment?.accessToken ??
            enrollment?.access_token ??
            enrollment?.token ??
            ''
          await saveTellerEnrollment(String(accessToken), enrollment)
          await onConnected()
          setLoading(false)
        },
        onExit: () => {
          setLoading(false)
        },
      })

      if (!client) throw new Error('Teller Connect is unavailable in this browser.')
      client.open()
    } catch (err: any) {
      setError(String(err?.message ?? err))
      setLoading(false)
    }
  }

  return (
    <Modal onClose={onClose} title="Link Bank Account">
      <div className="space-y-4">
        <p className="text-xs text-muted-foreground leading-relaxed">
          Connect directly to your bank through Teller. After you finish Teller Connect, Spendful will
          immediately pull live account balances and transactions.
        </p>
        <button
          onClick={() => void launchTellerConnect()}
          disabled={loading}
          className="w-full bg-primary text-primary-foreground py-3 rounded-xl font-semibold text-sm hover:opacity-90 transition-opacity flex items-center justify-center gap-2 disabled:opacity-50"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
          {loading ? 'Opening Teller Connect...' : 'Open Teller Connect'}
        </button>
        {error && <p className="text-xs text-coral">{error}</p>}
      </div>
    </Modal>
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
