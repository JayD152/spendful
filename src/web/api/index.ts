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

// ─── Teller ─────────────────────────────────────────────────────────────────

export async function getTellerConfig() {
  const res = await api.get('/teller/config')
  return res.data as {
    applicationId: string
    environment: 'sandbox' | 'development' | 'production'
    products: string[]
    configured: boolean
  }
}

export async function getTellerStatus() {
  const res = await api.get('/teller/status')
  return res.data as {
    connected: boolean
    hasEnrollment: boolean
    linkedBanks: number
    maxLinkedBanks: number
    environment: string
    configured: boolean
    rateLimitedUntil?: number | null
  }
}

export async function saveTellerEnrollment(accessToken: string, enrollment: unknown) {
  const res = await api.post('/teller/enrollment', { accessToken, enrollment })
  return res.data
}

export async function disconnectTeller() {
  const res = await api.post('/teller/disconnect')
  return res.data
}

export async function fetchTellerAccounts() {
  const res = await api.get('/teller/accounts')
  return res.data.accounts
}

export async function fetchTellerTransactions(accountId: string) {
  const res = await api.get(`/teller/accounts/${accountId}/transactions`)
  return res.data.transactions
}

export async function fetchTellerBalances(accountId: string) {
  const res = await api.get(`/teller/accounts/${accountId}/balances`)
  return res.data.balances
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
