import axios from 'axios'

const api = axios.create({ baseURL: '/api' })

// ─── Auth ───────────────────────────────────────────────────────────────────

export async function getCurrentUser() {
  const res = await api.get('/auth/me')
  return res.data.user
}

export function beginGoogleSignIn() {
  window.location.href = '/api/auth/google'
}

export async function signOut() {
  await api.post('/auth/logout')
}

export async function fetchAdminUsers() {
  const res = await api.get('/admin/users')
  return res.data.users as Array<{
    id: number
    name: string
    email: string
    avatar: string | null
    isAdmin: boolean
  }>
}

export async function deleteAdminUser(id: number) {
  const res = await api.delete(`/admin/users/${id}`)
  return res.data as { deleted: boolean; id: number }
}

// ─── Accounts ───────────────────────────────────────────────────────────────

export async function fetchAccounts() {
  const res = await api.get('/accounts')
  if (res.data?.error) {
    throw new Error(String(res.data.error))
  }
  return res.data.accounts
}

export async function createAccount(data: {
  name: string
  institution: string
  type: string
  balance: number
  maxLimit?: number
  dueDay?: number
}) {
  const res = await api.post('/accounts', data)
  return res.data.account
}

export async function deleteAccount(id: string) {
  await api.delete(`/accounts/${id}`)
}

// ─── Transactions ───────────────────────────────────────────────────────────

export async function fetchTransactions(params?: {
  month?: string
  category?: string
  limit?: number
  offset?: number
}) {
  const res = await api.get('/transactions', { params })
  return res.data
}

export async function createTransaction(data: {
  description: string
  amount: number
  category: string
  date: string
  accountId: string
}) {
  const res = await api.post('/transactions', data)
  return res.data.transaction
}

// ─── Goals ──────────────────────────────────────────────────────────────────

export async function fetchGoals() {
  const res = await api.get('/goals')
  return res.data.goals
}

export async function createGoal(data: {
  name: string
  targetAmount: number
  currentAmount?: number
  monthlyContribution: number
  deadline: string
  type: 'savings' | 'debt_payoff'
}) {
  const res = await api.post('/goals', data)
  return res.data.goal
}

export async function updateGoal(id: string, data: Partial<{
  currentAmount: number
  monthlyContribution: number
  status: string
}>) {
  const res = await api.put(`/goals/${id}`, data)
  return res.data.goal
}

// ─── Insights ───────────────────────────────────────────────────────────────

export async function fetchInsights() {
  const res = await api.get('/insights')
  return res.data.insights
}

export async function markInsightRead(id: string) {
  await api.put(`/insights/${id}/read`)
}

// ─── Overview ───────────────────────────────────────────────────────────────

export async function fetchOverview(month?: string) {
  const res = await api.get('/overview', { params: { month } })
  return res.data
}

export async function fetchMonthlyHistory(months = 6) {
  const res = await api.get('/overview/history', { params: { months } })
  return res.data.history
}

export async function fetchCategoryBreakdown() {
  const res = await api.get('/overview/categories')
  return res.data.categories
}

// ─── Budget / Planning ─────────────────────────────────────────────────────

export async function fetchRecurringExpenses() {
  const res = await api.get('/budget/recurring')
  return res.data.recurringExpenses as Array<{
    id: string
    name: string
    category: string
    amount: number
    dueDay: number
    priority: 'fixed' | 'essential' | 'flexible'
  }>
}

export async function createRecurringExpense(data: {
  name: string
  category: string
  amount: number
  dueDay: number
  priority: 'fixed' | 'essential' | 'flexible'
}) {
  const res = await api.post('/budget/recurring', data)
  return res.data.recurringExpense
}

export async function deleteRecurringExpense(id: string) {
  await api.delete(`/budget/recurring/${id}`)
}

export async function fetchPlannerRecommendation(bankBalance?: number) {
  const res = await api.get('/planner/recommendation', {
    params: bankBalance !== undefined ? { bankBalance } : {},
  })
  return res.data as {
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
}
