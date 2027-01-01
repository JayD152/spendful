import axios from 'axios'

const api = axios.create({ baseURL: '/api' })

// ─── Shared Types ───────────────────────────────────────────────────────────

export type AccountType = 'checking' | 'savings' | 'credit_card' | 'loan'
export type PayFrequency = 'weekly' | 'biweekly'
export type GoalType = 'savings' | 'debt_payoff'
export type GoalDebtScope = 'custom' | 'account' | 'all_credit_cards'
export type GoalStatus = 'on_track' | 'behind' | 'ahead'
export type BillingCycle = 'weekly' | 'monthly' | 'yearly'
export type SubscriptionKind = 'subscription' | 'bill'

export type PaySettings = {
  payAmount: number
  payFrequency: PayFrequency
  weeklyPayEquivalent: number
  nextPayDate: string | null
  checkinDay: number
}

export type CheckinSchedule = {
  checkinDay: number
  dayName: string
  mostRecentScheduledDate: string
  nextCheckinDate: string
  isCheckinDayToday: boolean
  isCheckinDue: boolean
  daysOverdue: number
  completedThisCycle: boolean
}

export type AppAccount = {
  id: number
  name: string
  institution: string
  type: AccountType
  balance: number
  maxLimit?: number
  dueDay?: number
  mask: string
  updatedAt: string
}

export type AppGoal = {
  id: number
  name: string
  targetAmount: number
  currentAmount: number
  weeklyContribution: number
  monthlyContribution: number
  deadline: string | null
  type: GoalType
  debtScope: GoalDebtScope
  linkedAccountId: number | null
  linkedAccountName: string | null
  currentDebtOwed: number | null
  status: GoalStatus
}

export type AppSubscription = {
  id: number
  name: string
  amount: number
  category: string
  billingDay: number
  nextBillingDate: string
  effectiveNextDate: string
  daysUntilNext: number
  rawDaysUntilDue: number
  billingCycle: BillingCycle
  kind: SubscriptionKind
  isActive: boolean
  monthlyAmount: number
  weeklyAmount: number
}

export type AppTransaction = {
  id: number
  date: string
  description: string
  amount: number
  category: string
  accountId: number | null
  isLargeExpense: boolean
}

export type CheckinItemDTO = {
  id: number
  itemType: 'bank_account' | 'debt' | 'goal' | 'subscription'
  refId: number | null
  label: string
  amount: number
  meta: Record<string, any>
}

export type CheckinItemDiff = {
  key: string
  itemType: 'bank_account' | 'debt' | 'goal' | 'subscription'
  refId: number | null
  label: string
  currentAmount: number
  previousAmount: number | null
  delta: number | null
  percentChange: number | null
  status: 'new' | 'up' | 'down' | 'unchanged'
  meta: Record<string, any>
}

export type WeeklyCheckin = {
  id: number
  weekStart: string
  checkinDate: string
  payAmount: number
  payFrequency: PayFrequency
  gotPaidThisWeek: boolean
  weeklyPayEquivalent: number
  totalBankBalance: number
  totalDebt: number
  totalSavingsGoalsCurrent: number
  totalSavingsGoalsTarget: number
  totalSubscriptionsMonthly: number
  totalSubscriptionsWeekly: number
  netWorth: number
  notes: string | null
  items: CheckinItemDTO[]
  createdAt: string
  comparison?: CheckinComparison | null
}

export type CheckinComparison = {
  previousCheckinId: number
  previousWeekStart: string
  previousCheckinDate: string
  daysBetween: number
  bankBalanceDelta: number
  bankBalancePct: number | null
  debtDelta: number
  debtPct: number | null
  netWorthDelta: number
  netWorthPct: number | null
  goalsCurrentDelta: number
  goalsTargetDelta: number
  payAmountDelta: number
  weeklyPayDelta: number
  subscriptionsMonthlyDelta: number
  subscriptionsWeeklyDelta: number
  payReceived: number
  impliedSpending: number
  impliedSavingsRate: number | null
  items: {
    bankAccounts: CheckinItemDiff[]
    debts: CheckinItemDiff[]
    goals: CheckinItemDiff[]
    subscriptions: CheckinItemDiff[]
  }
}

export type OverviewResponse = {
  totalAssets: number
  totalDebt: number
  netWorth: number
  paySettings: PaySettings
  monthlySubscriptions: number
  weeklySubscriptions: number
  upcomingSubscriptions: AppSubscription[]
  totalGoalsCurrent: number
  totalGoalsTarget: number
  goalsCount: number
  accountsCount: number
  checkinCount: number
  currentWeekStart: string
  hasCurrentWeekCheckin: boolean
  schedule: CheckinSchedule
  daysSinceLastCheckin: number | null
  latestCheckin: WeeklyCheckin | null
  previousCheckin: WeeklyCheckin | null
  comparison: CheckinComparison | null
}

export type HistoryPoint = {
  id: number
  weekStart: string
  checkinDate: string
  bankBalance: number
  debt: number
  netWorth: number
  payAmount: number
  weeklyPay: number
  subscriptionsWeekly: number
  goalsCurrent: number
}

export type InsightCategory = 'subscriptions' | 'debt' | 'cashflow' | 'runway' | 'goals' | 'cadence'
export type InsightAckStatus = 'active' | 'acknowledged' | 'dismissed'

export type InsightDetail = {
  label: string
  value: string
  note?: string
}

export type Insight = {
  id: string
  type: 'alert' | 'warning' | 'success' | 'info'
  category: InsightCategory
  title: string
  description: string
  metric?: string
  recommendation?: string
  actionLabel?: string
  actionHref?: string
  details: InsightDetail[]
  canDismiss: boolean
  status: InsightAckStatus
}

export type InsightsDashboardResponse = {
  insights: Insight[]
  health: {
    score: number
    label: string
    factors: Array<{ label: string; status: 'good' | 'warn' | 'alert'; detail: string }>
  }
  summary: {
    total: number
    active: number
    acknowledged: number
    dismissed: number
    alerts: number
    locked: number
  }
}

export type PlannerRecommendation = {
  bankBalance: number
  weeklyPay: number
  allocations: {
    upcomingBills: number
    debtPayments: number
    savingsGoals: number
    unallocatedCash: number
  }
  totals: {
    monthlyBills: number
    monthlySubs: number
    totalMonthlyRecurring: number
    totalWeeklyRecurring: number
    dueNext7Days: number
    totalMinPayments: number
  }
  debtPriority: Array<{
    id: number
    name: string
    dueDay: number
    dueInDays: number
    utilizationPct: number
    balance: number
    recommendedPayment: number
  }>
  savingsPlan: Array<{
    id: number
    name: string
    weeklyTarget: number
    recommendedContribution: number
  }>
}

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

// ─── Pay Settings ───────────────────────────────────────────────────────────

export async function fetchPaySettings() {
  const res = await api.get('/pay-settings')
  return res.data.paySettings as PaySettings
}

export async function savePaySettings(data: {
  payAmount: number
  payFrequency: PayFrequency
  nextPayDate?: string | null
  checkinDay?: number
}) {
  const res = await api.put('/pay-settings', data)
  return res.data.paySettings as PaySettings
}

// ─── Accounts (Bank Accounts & Debt) ────────────────────────────────────────

export async function fetchAccounts() {
  const res = await api.get('/accounts')
  return res.data.accounts as AppAccount[]
}

export async function createAccount(data: {
  name: string
  institution: string
  type: AccountType
  balance: number
  maxLimit?: number
  dueDay?: number
  mask?: string
}) {
  const res = await api.post('/accounts', data)
  return res.data.account as AppAccount
}

export async function updateAccount(
  id: number,
  data: Partial<{
    name: string
    institution: string
    type: AccountType
    balance: number
    maxLimit: number | null
    dueDay: number | null
    mask: string
  }>,
) {
  const res = await api.put(`/accounts/${id}`, data)
  return res.data.account as AppAccount
}

export async function deleteAccount(id: number) {
  await api.delete(`/accounts/${id}`)
}

// ─── Subscriptions & Bills ──────────────────────────────────────────────────

export async function fetchSubscriptions() {
  const res = await api.get('/subscriptions')
  return res.data as {
    subscriptions: AppSubscription[]
    summary: {
      activeCount: number
      monthlyTotal: number
      weeklyTotal: number
      dueNext7Days: number
    }
  }
}

export async function createSubscription(data: {
  name: string
  amount: number
  category: string
  nextBillingDate: string
  billingDay?: number
  billingCycle: BillingCycle
  kind: SubscriptionKind
  isActive?: boolean
}) {
  const res = await api.post('/subscriptions', data)
  return res.data.subscription as AppSubscription
}

export async function updateSubscription(
  id: number,
  data: Partial<{
    name: string
    amount: number
    category: string
    nextBillingDate: string
    billingDay: number
    billingCycle: BillingCycle
    kind: SubscriptionKind
    isActive: boolean
  }>,
) {
  const res = await api.put(`/subscriptions/${id}`, data)
  return res.data.subscription as AppSubscription
}

export async function deleteSubscription(id: number) {
  await api.delete(`/subscriptions/${id}`)
}

// ─── Goals ──────────────────────────────────────────────────────────────────

export async function fetchGoals() {
  const res = await api.get('/goals')
  return res.data.goals as AppGoal[]
}

export async function createGoal(data: {
  name: string
  targetAmount?: number
  currentAmount?: number
  weeklyContribution: number
  deadline?: string | null
  type: GoalType
  debtScope?: GoalDebtScope
  linkedAccountId?: number | null
}) {
  const res = await api.post('/goals', data)
  return res.data.goal as AppGoal
}

export async function updateGoal(
  id: number,
  data: Partial<{
    name: string
    targetAmount: number
    currentAmount: number
    weeklyContribution: number
    deadline: string | null
    type: GoalType
    debtScope: GoalDebtScope
    linkedAccountId: number | null
  }>,
) {
  const res = await api.put(`/goals/${id}`, data)
  return res.data.goal as AppGoal
}

export async function deleteGoal(id: number) {
  await api.delete(`/goals/${id}`)
}

// ─── Weekly Check-Ins ───────────────────────────────────────────────────────

export async function fetchCheckins() {
  const res = await api.get('/checkins')
  return res.data.checkins as WeeklyCheckin[]
}

export async function fetchLatestCheckinState() {
  const res = await api.get('/checkins/latest')
  return res.data as {
    latest: WeeklyCheckin | null
    previous: WeeklyCheckin | null
    comparison: CheckinComparison | null
    currentWeekStart: string
    hasCurrentWeekCheckin: boolean
    schedule: CheckinSchedule
    daysSinceLastCheckin: number | null
    checkinCount: number
    paySettings: PaySettings
    accounts: AppAccount[]
    goals: AppGoal[]
    subscriptions: AppSubscription[]
  }
}

export async function submitWeeklyCheckin(payload: {
  checkinDate: string
  payAmount: number
  payFrequency: PayFrequency
  checkinDay?: number
  gotPaidThisWeek: boolean
  notes?: string
  bankAccounts: Array<{
    id?: number
    name: string
    institution: string
    type: 'checking' | 'savings'
    balance: number
    mask?: string
  }>
  debts: Array<{
    id?: number
    name: string
    institution: string
    type: 'credit_card' | 'loan'
    balance: number
    maxLimit?: number
    dueDay?: number
    mask?: string
  }>
  goals: Array<{
    id?: number
    name: string
    type: GoalType
    debtScope?: GoalDebtScope
    linkedAccountId?: number | null
    targetAmount: number
    currentAmount: number
    weeklyContribution: number
    deadline?: string | null
  }>
  paidSubscriptions?: Array<{
    id: number
    paidAmount: number
    deductFromBalance?: boolean
  }>
}) {
  const res = await api.post('/checkins', payload)
  return res.data as {
    checkin: WeeklyCheckin
    previous: WeeklyCheckin | null
    comparison: CheckinComparison | null
  }
}

export async function deleteCheckin(id: number) {
  await api.delete(`/checkins/${id}`)
}

// ─── Transactions (Optional Manual Log) ─────────────────────────────────────

export async function fetchTransactions(params?: {
  month?: string
  category?: string
  limit?: number
  offset?: number
}) {
  const res = await api.get('/transactions', { params })
  return res.data as { transactions: AppTransaction[]; total: number }
}

export async function createTransaction(data: {
  description: string
  amount: number
  category: string
  date: string
  accountId?: number | null
}) {
  const res = await api.post('/transactions', data)
  return res.data.transaction as AppTransaction
}

export async function deleteTransaction(id: number) {
  await api.delete(`/transactions/${id}`)
}

// ─── Overview / History / Insights / Planner ────────────────────────────────

export async function fetchOverview() {
  const res = await api.get('/overview')
  return res.data as OverviewResponse
}

export async function fetchHistory(limit = 12) {
  const res = await api.get('/overview/history', { params: { limit } })
  return res.data.history as HistoryPoint[]
}

export async function fetchInsights() {
  const res = await api.get('/insights')
  const all = (res.data.insights ?? []) as Insight[]
  // Keep urgent non-dismissible items visible even when acknowledged so they aren't forgotten.
  return all.filter((i) => i.status === 'active' || (i.status === 'acknowledged' && !i.canDismiss))
}

export async function fetchInsightsDashboard() {
  const res = await api.get('/insights')
  return res.data as InsightsDashboardResponse
}

export async function setInsightStatus(id: string, status: InsightAckStatus) {
  await api.post(`/insights/${encodeURIComponent(id)}/status`, { status })
}

export async function bulkSetInsightStatus(keys: string[], status: 'acknowledged' | 'dismissed') {
  await api.post('/insights/acknowledge-all', { keys, status })
}

export async function fetchPlannerRecommendation(bankBalance?: number) {
  const res = await api.get('/planner/recommendation', {
    params: bankBalance !== undefined ? { bankBalance } : {},
  })
  return res.data as PlannerRecommendation
}
