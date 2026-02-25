import { createFileRoute } from '@tanstack/react-router'
import { useEffect, useMemo, useState } from 'react'
import {
  Search,
  Filter,
  Plus,
  AlertTriangle,
  ArrowUpRight,
  ArrowDownRight,
  ToggleLeft,
  ToggleRight,
  X,
  Download,
  Calendar,
  Loader2,
} from 'lucide-react'
import { formatCurrency, formatDate } from '../../lib/mock-data'
import { createTransaction, fetchAccounts, fetchTransactions } from '../../api'

export const Route = createFileRoute('/_app/transactions')({
  component: TransactionsPage,
})

const categories = [
  'All', 'Housing', 'Food & Dining', 'Shopping', 'Entertainment',
  'Transportation', 'Utilities', 'Subscriptions', 'Health', 'Debt Payment', 'Income',
]

type AppAccount = {
  id: string
  name: string
  institution: string
  mask: string
}

type AppTransaction = {
  id: string
  date: string
  description: string
  amount: number
  category: string
  accountId: string
  isLargeExpense?: boolean
  isManual?: boolean
}

function TransactionsPage() {
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedCategory, setSelectedCategory] = useState('All')
  const [manualMode, setManualMode] = useState(false)
  const [showAddModal, setShowAddModal] = useState(false)
  const [transactions, setTransactions] = useState<AppTransaction[]>([])
  const [accounts, setAccounts] = useState<AppAccount[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [newDescription, setNewDescription] = useState('')
  const [newAmount, setNewAmount] = useState('')
  const [newDate, setNewDate] = useState(new Date().toISOString().slice(0, 10))
  const [newCategory, setNewCategory] = useState('Other')
  const [newAccountId, setNewAccountId] = useState('')

  async function refreshData() {
    setLoading(true)
    setError(null)
    try {
      const [txResponse, accountList] = await Promise.all([
        fetchTransactions({ limit: 500 }),
        fetchAccounts(),
      ])
      setTransactions(txResponse.transactions as AppTransaction[])
      setAccounts(accountList as AppAccount[])
      if (!newAccountId && accountList.length > 0) {
        setNewAccountId(String(accountList[0].id))
      }
    } catch (err: any) {
      setError(String(err?.message ?? err))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void refreshData()
  }, [])

  const filtered = useMemo(() => transactions.filter((tx) => {
    const matchesSearch = tx.description.toLowerCase().includes(searchQuery.toLowerCase())
    const matchesCategory = selectedCategory === 'All' || tx.category === selectedCategory
    return matchesSearch && matchesCategory
  }), [transactions, searchQuery, selectedCategory])

  const totalIncome = filtered.filter(t => t.amount > 0).reduce((s, t) => s + t.amount, 0)
  const totalExpenses = filtered.filter(t => t.amount < 0).reduce((s, t) => s + Math.abs(t.amount), 0)

  const grouped = filtered.reduce((groups, tx) => {
    const date = tx.date
    if (!groups[date]) groups[date] = []
    groups[date]!.push(tx)
    return groups
  }, {} as Record<string, AppTransaction[]>)

  async function handleCreateManualTransaction() {
    if (!newDescription.trim() || !newAccountId) return
    await createTransaction({
      description: newDescription.trim(),
      amount: Number(newAmount || '0'),
      category: newCategory,
      date: newDate,
      accountId: newAccountId,
    })
    setShowAddModal(false)
    setNewDescription('')
    setNewAmount('')
    setNewDate(new Date().toISOString().slice(0, 10))
    setNewCategory('Other')
    await refreshData()
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 animate-fade-in-up">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Transactions</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {filtered.length} transactions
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
            Manual
          </button>
          {manualMode && (
            <button
              onClick={() => setShowAddModal(true)}
              className="flex items-center gap-2 bg-primary text-primary-foreground px-4 py-2 rounded-xl text-xs font-semibold hover:opacity-90 transition-opacity"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Transaction
            </button>
          )}
          <button className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium border border-border hover:bg-secondary/50 transition-colors text-muted-foreground">
            <Download className="w-3.5 h-3.5" />
            Export
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-coral/30 bg-coral/5 px-4 py-3 text-xs text-coral">
          {error}
        </div>
      )}

      {/* Summary */}
      <div className="grid grid-cols-2 gap-3 animate-fade-in-up stagger-1">
        <div className="bg-card rounded-2xl border border-border p-4">
          <div className="flex items-center gap-2 mb-2">
            <ArrowDownRight className="w-3.5 h-3.5 text-primary" />
            <span className="text-xs text-muted-foreground font-medium">Income</span>
          </div>
          <p className="text-xl font-bold tabular-nums text-primary">{formatCurrency(totalIncome)}</p>
        </div>
        <div className="bg-card rounded-2xl border border-border p-4">
          <div className="flex items-center gap-2 mb-2">
            <ArrowUpRight className="w-3.5 h-3.5 text-coral" />
            <span className="text-xs text-muted-foreground font-medium">Expenses</span>
          </div>
          <p className="text-xl font-bold tabular-nums text-coral">{formatCurrency(totalExpenses)}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="space-y-3 animate-fade-in-up stagger-2">
        {/* Search */}
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <input
            type="text"
            placeholder="Search transactions..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-card border border-border rounded-xl pl-10 pr-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/30 placeholder:text-muted-foreground/50"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Category pills */}
        <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
          {categories.map(cat => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all ${
                selectedCategory === cat
                  ? 'bg-primary/15 text-primary'
                  : 'bg-secondary/50 text-muted-foreground hover:text-foreground'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Transaction list */}
      <div className="space-y-5 animate-fade-in-up stagger-3">
        {loading && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading live transaction data...
          </div>
        )}
        {Object.entries(grouped).map(([date, transactions]) => (
          <div key={date}>
            <div className="flex items-center gap-2 mb-2 px-1">
              <Calendar className="w-3 h-3 text-muted-foreground" />
              <h3 className="text-xs font-medium text-muted-foreground">{formatDate(date)}</h3>
              <div className="flex-1 h-px bg-border" />
            </div>
            <div className="bg-card rounded-2xl border border-border divide-y divide-border overflow-hidden">
              {transactions.map(tx => {
                const account = accounts.find(a => String(a.id) === String(tx.accountId))
                const emoji = tx.category === 'Income' ? '💰' :
                  tx.category === 'Housing' ? '🏠' :
                  tx.category === 'Food & Dining' ? '🍽' :
                  tx.category === 'Shopping' ? '🛍' :
                  tx.category === 'Transportation' ? '🚗' :
                  tx.category === 'Utilities' ? '⚡' :
                  tx.category === 'Subscriptions' ? '📱' :
                  tx.category === 'Health' ? '💪' :
                  tx.category === 'Debt Payment' ? '💳' :
                  tx.category === 'Entertainment' ? '🎬' : '📦'

                return (
                  <div
                    key={tx.id}
                    className={`flex items-center gap-3 px-4 py-3 hover:bg-secondary/30 transition-colors ${
                      tx.isLargeExpense ? 'bg-coral/[0.03]' : ''
                    }`}
                  >
                    <div className="w-9 h-9 rounded-xl bg-secondary/60 flex items-center justify-center text-sm shrink-0">
                      {emoji}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium truncate">{tx.description}</p>
                        {tx.isLargeExpense && (
                          <span className="flex items-center gap-1 text-[10px] font-semibold text-coral bg-coral/10 px-1.5 py-0.5 rounded-md">
                            <AlertTriangle className="w-2.5 h-2.5" />
                            LARGE
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {tx.category}
                        {account && <> &middot; {account.institution} ••{account.mask}</>}
                        {tx.isManual && <> &middot; Manual</>}
                      </p>
                    </div>
                    <span className={`text-sm font-semibold tabular-nums shrink-0 ${
                      tx.amount > 0 ? 'text-primary' : ''
                    }`}>
                      {tx.amount > 0 ? '+' : ''}{formatCurrency(tx.amount)}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
        ))}
      </div>

      {filtered.length === 0 && (
        <div className="text-center py-16">
          <Filter className="w-8 h-8 text-muted-foreground/30 mx-auto mb-3" />
          <p className="text-sm text-muted-foreground">No transactions match your filters</p>
        </div>
      )}

      {/* Manual entry modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60" onClick={() => setShowAddModal(false)} />
          <div className="relative bg-card border border-border rounded-2xl p-6 w-full max-w-md animate-fade-in-up">
            <div className="flex items-center justify-between mb-5">
              <h2 className="font-semibold">Add Transaction</h2>
              <button onClick={() => setShowAddModal(false)} className="text-muted-foreground hover:text-foreground">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="text-xs font-medium text-muted-foreground block mb-1.5">Description</label>
                <input
                  type="text"
                  placeholder="e.g., Grocery shopping"
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  className="w-full bg-secondary/50 border border-border rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/30"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-muted-foreground block mb-1.5">Amount</label>
                  <input
                    type="number"
                    placeholder="0.00"
                    value={newAmount}
                    onChange={(e) => setNewAmount(e.target.value)}
                    className="w-full bg-secondary/50 border border-border rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/30"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground block mb-1.5">Date</label>
                  <input
                    type="date"
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                    className="w-full bg-secondary/50 border border-border rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/30"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-muted-foreground block mb-1.5">Category</label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    className="w-full bg-secondary/50 border border-border rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/30"
                  >
                    {categories.filter(c => c !== 'All').map(c => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground block mb-1.5">Account</label>
                  <select
                    value={newAccountId}
                    onChange={(e) => setNewAccountId(e.target.value)}
                    className="w-full bg-secondary/50 border border-border rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/30"
                  >
                    {accounts.map(a => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex items-center gap-2 text-xs text-muted-foreground bg-secondary/30 rounded-xl p-3">
                <Filter className="w-3.5 h-3.5 shrink-0" />
                <span>Manually entered transactions are marked separately from synced data.</span>
              </div>
              <button
                onClick={() => void handleCreateManualTransaction()}
                className="w-full bg-primary text-primary-foreground py-3 rounded-xl font-semibold text-sm hover:opacity-90 transition-opacity"
              >
                Add Transaction
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
