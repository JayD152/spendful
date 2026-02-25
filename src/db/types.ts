export interface User {
  id: number
  name: string
  email: string
  googleId?: string | null
  avatar?: string | null
  manualMode?: boolean
  createdAt?: Date
  updatedAt?: Date
}

export interface Account {
  id: number
  userId: number
  name: string
  institution: string
  type: 'checking' | 'savings' | 'credit_card' | 'loan'
  balance: string
  mask?: string | null
  tellerAccountId?: string | null
  tellerAccessToken?: string | null
  isManual?: boolean
  lastSynced?: Date | null
  createdAt?: Date
  updatedAt?: Date
}

export interface Transaction {
  id: number
  userId: number
  accountId: number
  description: string
  amount: string
  category?: string | null
  date: Date
  tellerTransactionId?: string | null
  isManual?: boolean
  isLargeExpense?: boolean
  createdAt?: Date
}

export interface Goal {
  id: number
  userId: number
  name: string
  targetAmount: string
  currentAmount: string
  monthlyContribution?: string
  deadline?: Date | null
  type: 'savings' | 'debt_payoff'
  status?: 'on_track' | 'behind' | 'ahead'
  createdAt?: Date
  updatedAt?: Date
}

export interface Insight {
  id: number
  userId: number
  type: 'warning' | 'success' | 'info' | 'alert'
  title: string
  description: string
  category?: string | null
  actionLabel?: string | null
  isRead?: boolean
  createdAt?: Date
}

export interface TellerConnection {
  id: number
  userId: number
  accessToken: string
  enrollmentJson?: string | null
  createdAt?: Date
  updatedAt?: Date
}
