export type AccountType = 'checking' | 'savings' | 'credit_card' | 'loan'
export type PayFrequency = 'weekly' | 'biweekly'
export type GoalType = 'savings' | 'debt_payoff'
export type GoalDebtScope = 'custom' | 'account' | 'all_credit_cards'
export type GoalStatus = 'on_track' | 'behind' | 'ahead'
export type BillingCycle = 'weekly' | 'monthly' | 'yearly'
export type SubscriptionKind = 'subscription' | 'bill'
export type CheckinItemType = 'bank_account' | 'debt' | 'goal' | 'subscription'
export type InsightType = 'warning' | 'success' | 'info' | 'alert'

export interface User {
  id: number
  name: string
  email: string
  googleId?: string | null
  avatar?: string | null
  createdAt?: Date
  updatedAt?: Date
}

export interface PaySettings {
  id: number
  userId: number
  payAmount: string
  payFrequency: PayFrequency
  nextPayDate?: string | null
  checkinDay?: number
  updatedAt?: Date
}

export interface Account {
  id: number
  userId: number
  name: string
  institution: string
  type: AccountType
  balance: string
  creditLimit?: string | null
  dueDay?: number | null
  mask?: string | null
  createdAt?: Date
  updatedAt?: Date
}

export interface Transaction {
  id: number
  userId: number
  accountId?: number | null
  description: string
  amount: string
  category?: string | null
  date: Date
  isLargeExpense?: boolean
  createdAt?: Date
}

export interface Goal {
  id: number
  userId: number
  name: string
  targetAmount: string
  currentAmount: string
  weeklyContribution?: string
  monthlyContribution?: string
  deadline?: Date | null
  type: GoalType
  debtScope?: GoalDebtScope
  linkedAccountId?: number | null
  status?: GoalStatus
  createdAt?: Date
  updatedAt?: Date
}

export interface Subscription {
  id: number
  userId: number
  name: string
  amount: string
  category: string
  billingDay: number
  nextBillingDate: string
  billingCycle: BillingCycle
  kind: SubscriptionKind
  isActive: boolean
  createdAt?: Date
  updatedAt?: Date
}

export interface WeeklyCheckin {
  id: number
  userId: number
  weekStart: string
  checkinDate: string
  payAmount: string
  payFrequency: PayFrequency
  gotPaidThisWeek: boolean
  weeklyPayEquivalent: string
  totalBankBalance: string
  totalDebt: string
  totalSavingsGoalsCurrent: string
  totalSavingsGoalsTarget: string
  totalSubscriptionsMonthly: string
  totalSubscriptionsWeekly: string
  netWorth: string
  notes?: string | null
  createdAt?: Date
  updatedAt?: Date
}

export interface WeeklyCheckinItem {
  id: number
  checkinId: number
  userId: number
  itemType: CheckinItemType
  refId?: number | null
  label: string
  amount: string
  metaJson?: string | null
}

export interface Insight {
  id: number
  userId: number
  type: InsightType
  title: string
  description: string
  category?: string | null
  actionLabel?: string | null
  isRead?: boolean
  createdAt?: Date
}

export type InsightAckStatus = 'active' | 'acknowledged' | 'dismissed'

export interface InsightAcknowledgment {
  id: number
  userId: number
  insightKey: string
  status: InsightAckStatus
  updatedAt?: Date
}
