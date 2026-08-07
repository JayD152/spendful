export type AccountType = 'checking' | 'savings' | 'credit_card' | 'loan'

export interface Account {
  id: string
  name: string
  institution: string
  type: AccountType
  balance: number
  maxLimit?: number
  dueDay?: number
  lastSynced: string
  mask: string
}

export interface Transaction {
  id: string
  date: string
  description: string
  amount: number
  category: string
  accountId: string
  isLargeExpense?: boolean
}

export interface Goal {
  id: string
  name: string
  targetAmount: number
  currentAmount: number
  deadline: string
  type: 'savings' | 'debt_payoff'
  status: 'on_track' | 'behind' | 'ahead'
  monthlyContribution: number
}

export interface Insight {
  id: string
  type: 'warning' | 'success' | 'info' | 'alert'
  title: string
  description: string
  date: string
  actionLabel?: string
  category?: string
}

export interface SpendingCategory {
  name: string
  amount: number
  percentage: number
  color: string
  cssClass: string
  trend: number
}

export interface MonthlyOverview {
  income: number
  spending: number
  savingsRate: number
  netWorth: number
  month: string
}

export const mockUser = {
  id: '1',
  name: 'Jason',
  email: 'jason@gmail.com',
  avatar: null as string | null,
}

export const mockAccounts: Account[] = [
  {
    id: 'acc-1',
    name: 'Total Checking',
    institution: 'Chase',
    type: 'checking',
    balance: 3245.80,
    lastSynced: '2026-02-22T10:30:00Z',
    mask: '4829',
  },
  {
    id: 'acc-2',
    name: 'Savings',
    institution: 'Chase',
    type: 'savings',
    balance: 12500.00,
    lastSynced: '2026-02-22T10:30:00Z',
    mask: '7712',
  },
  {
    id: 'acc-3',
    name: 'High-Yield Savings',
    institution: 'Ally',
    type: 'savings',
    balance: 8750.25,
    lastSynced: '2026-02-22T08:15:00Z',
    mask: '3341',
  },
  {
    id: 'acc-4',
    name: 'Sapphire Reserve',
    institution: 'Chase',
    type: 'credit_card',
    balance: -2340.50,
    maxLimit: 10000,
    dueDay: 22,
    lastSynced: '2026-02-22T10:30:00Z',
    mask: '9921',
  },
  {
    id: 'acc-5',
    name: 'Student Loan',
    institution: 'Navient',
    type: 'loan',
    balance: -15200.00,
    lastSynced: '2026-02-22T06:00:00Z',
    mask: '5567',
  },
]

export const mockTransactions: Transaction[] = [
  { id: 'tx-1', date: '2026-02-22', description: 'Whole Foods Market', amount: -67.42, category: 'Food & Dining', accountId: 'acc-1' },
  { id: 'tx-2', date: '2026-02-21', description: 'Netflix', amount: -15.99, category: 'Subscriptions', accountId: 'acc-4' },
  { id: 'tx-3', date: '2026-02-20', description: 'Shell Gas Station', amount: -48.50, category: 'Transportation', accountId: 'acc-1' },
  { id: 'tx-4', date: '2026-02-19', description: 'Best Buy', amount: -449.99, category: 'Shopping', accountId: 'acc-4', isLargeExpense: true },
  { id: 'tx-5', date: '2026-02-19', description: 'Starbucks', amount: -6.75, category: 'Food & Dining', accountId: 'acc-1' },
  { id: 'tx-6', date: '2026-02-18', description: 'Amazon', amount: -32.14, category: 'Shopping', accountId: 'acc-4' },
  { id: 'tx-7', date: '2026-02-17', description: 'Uber', amount: -23.40, category: 'Transportation', accountId: 'acc-1' },
  { id: 'tx-8', date: '2026-02-16', description: 'Spotify Premium', amount: -10.99, category: 'Subscriptions', accountId: 'acc-4' },
  { id: 'tx-9', date: '2026-02-15', description: 'Payroll Deposit', amount: 2600.00, category: 'Income', accountId: 'acc-1' },
  { id: 'tx-10', date: '2026-02-15', description: 'Rent Payment', amount: -1800.00, category: 'Housing', accountId: 'acc-1' },
  { id: 'tx-11', date: '2026-02-14', description: 'Electric Company', amount: -95.20, category: 'Utilities', accountId: 'acc-1' },
  { id: 'tx-12', date: '2026-02-12', description: 'Target', amount: -45.67, category: 'Shopping', accountId: 'acc-4' },
  { id: 'tx-13', date: '2026-02-10', description: 'Chipotle', amount: -12.50, category: 'Food & Dining', accountId: 'acc-1' },
  { id: 'tx-14', date: '2026-02-08', description: 'Gym Membership', amount: -49.99, category: 'Health', accountId: 'acc-1' },
  { id: 'tx-15', date: '2026-02-05', description: 'Water Bill', amount: -42.30, category: 'Utilities', accountId: 'acc-1' },
  { id: 'tx-16', date: '2026-02-01', description: 'Payroll Deposit', amount: 2600.00, category: 'Income', accountId: 'acc-1' },
  { id: 'tx-17', date: '2026-02-01', description: 'Student Loan Payment', amount: -350.00, category: 'Debt Payment', accountId: 'acc-5' },
  { id: 'tx-18', date: '2026-02-01', description: 'Internet Bill', amount: -79.99, category: 'Utilities', accountId: 'acc-1' },
  { id: 'tx-19', date: '2026-01-31', description: 'Grocery Outlet', amount: -54.23, category: 'Food & Dining', accountId: 'acc-1' },
  { id: 'tx-20', date: '2026-01-30', description: 'Movie Tickets', amount: -28.00, category: 'Entertainment', accountId: 'acc-4' },
]

export const mockCategories: SpendingCategory[] = [
  { name: 'Housing', amount: 1800, percentage: 41.2, color: '#818cf8', cssClass: 'housing', trend: 0 },
  { name: 'Food & Dining', amount: 650, percentage: 14.9, color: '#fbbf24', cssClass: 'food', trend: 28 },
  { name: 'Shopping', amount: 527.80, percentage: 12.1, color: '#f472b6', cssClass: 'shopping', trend: 45 },
  { name: 'Debt Payment', amount: 350, percentage: 8.0, color: '#f87171', cssClass: 'debt', trend: 0 },
  { name: 'Utilities', amount: 217.49, percentage: 5.0, color: '#facc15', cssClass: 'utilities', trend: 5 },
  { name: 'Transportation', amount: 71.90, percentage: 1.6, color: '#22d3ee', cssClass: 'transportation', trend: -15 },
  { name: 'Health', amount: 49.99, percentage: 1.1, color: '#34d399', cssClass: 'health', trend: 0 },
  { name: 'Entertainment', amount: 28.00, percentage: 0.6, color: '#c084fc', cssClass: 'entertainment', trend: -20 },
  { name: 'Subscriptions', amount: 26.98, percentage: 0.6, color: '#fb7185', cssClass: 'subscriptions', trend: 0 },
]

export const mockOverview: MonthlyOverview = {
  income: 5200,
  spending: 3722.16,
  savingsRate: 28.4,
  netWorth: 6955.55,
  month: 'February 2026',
}

export const mockGoals: Goal[] = [
  {
    id: 'goal-1',
    name: 'Emergency Fund',
    targetAmount: 15000,
    currentAmount: 12500,
    deadline: '2026-06-01',
    type: 'savings',
    status: 'on_track',
    monthlyContribution: 500,
  },
  {
    id: 'goal-2',
    name: 'Summer Vacation',
    targetAmount: 2500,
    currentAmount: 800,
    deadline: '2026-07-15',
    type: 'savings',
    status: 'behind',
    monthlyContribution: 200,
  },
  {
    id: 'goal-3',
    name: 'Pay Off Credit Card',
    targetAmount: 5000,
    currentAmount: 2659.50,
    deadline: '2026-09-01',
    type: 'debt_payoff',
    status: 'on_track',
    monthlyContribution: 400,
  },
]

export const mockInsights: Insight[] = [
  {
    id: 'ins-1',
    type: 'alert',
    title: 'Large Purchase Detected',
    description: 'You spent $449.99 at Best Buy on Feb 19. This is significantly above your average shopping transaction of $38. Was this a planned purchase?',
    date: '2026-02-19',
    actionLabel: 'Review Transaction',
    category: 'Shopping',
  },
  {
    id: 'ins-2',
    type: 'warning',
    title: 'Dining Spending Up 28%',
    description: "You've spent $650 on food & dining this month, up from $508 last month. Consider meal prepping to save approximately $120/month.",
    date: '2026-02-22',
    category: 'Food & Dining',
  },
  {
    id: 'ins-3',
    type: 'success',
    title: 'Emergency Fund On Track',
    description: "You're 83% toward your $15,000 emergency fund goal. At your current pace, you'll reach it by April — two months ahead of schedule.",
    date: '2026-02-22',
    actionLabel: 'View Goal',
  },
  {
    id: 'ins-4',
    type: 'warning',
    title: 'Credit Card Balance Growing',
    description: 'Your Chase Sapphire balance increased by $340 this month. Carrying this balance costs approximately $35/month in interest charges.',
    date: '2026-02-22',
    actionLabel: 'Plan Payment',
  },
  {
    id: 'ins-5',
    type: 'info',
    title: 'Student Loan Optimization',
    description: 'Paying an extra $100/month on your student loan could save you $2,400 in interest and pay it off 18 months sooner.',
    date: '2026-02-22',
    actionLabel: 'See Projection',
  },
  {
    id: 'ins-6',
    type: 'success',
    title: 'Strong Savings Rate',
    description: 'Your 28.4% savings rate this month is well above the national average of 4.6%. You\'re building wealth consistently.',
    date: '2026-02-22',
  },
  {
    id: 'ins-7',
    type: 'info',
    title: 'Shopping Trend Alert',
    description: 'Your shopping spending is up 45% this month ($527.80 vs $364 last month). The Best Buy purchase accounts for most of the increase.',
    date: '2026-02-22',
    category: 'Shopping',
  },
]

export const mockMonthlyHistory = [
  { month: 'Sep', income: 5200, spending: 3800 },
  { month: 'Oct', income: 5200, spending: 4100 },
  { month: 'Nov', income: 5200, spending: 3600 },
  { month: 'Dec', income: 5700, spending: 4800 },
  { month: 'Jan', income: 5200, spending: 3900 },
  { month: 'Feb', income: 5200, spending: 3722 },
]

export function formatCurrency(amount: number): string {
  const abs = Math.abs(amount)
  const formatted = abs.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return amount < 0 ? `-$${formatted}` : `$${formatted}`
}

export function formatDate(dateStr: string): string {
  const date = new Date(dateStr + 'T00:00:00')
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

export function getCategoryClass(category: string): string {
  const map: Record<string, string> = {
    'Housing': 'housing',
    'Food & Dining': 'food',
    'Shopping': 'shopping',
    'Entertainment': 'entertainment',
    'Transportation': 'transportation',
    'Utilities': 'utilities',
    'Subscriptions': 'subscriptions',
    'Health': 'health',
    'Debt Payment': 'debt',
    'Income': 'income',
  }
  return map[category] || 'other'
}

export function getAccountIcon(type: AccountType): string {
  switch (type) {
    case 'checking': return 'checking'
    case 'savings': return 'savings'
    case 'credit_card': return 'credit_card'
    case 'loan': return 'loan'
  }
}

export function timeAgo(dateStr: string): string {
  const now = new Date('2026-02-22T12:00:00Z')
  const date = new Date(dateStr)
  const diffMs = now.getTime() - date.getTime()
  const diffMins = Math.floor(diffMs / 60000)
  const diffHours = Math.floor(diffMins / 60)

  if (diffMins < 60) return `${diffMins}m ago`
  if (diffHours < 24) return `${diffHours}h ago`
  return `${Math.floor(diffHours / 24)}d ago`
}
