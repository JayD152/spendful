import dotenv from 'dotenv'
import { Hono } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import { db as appDb } from '../db'

dotenv.config({ override: true })

export const api = new Hono().basePath('/api')

type AppAccount = {
  id: string
  name: string
  institution: string
  type: 'checking' | 'savings' | 'credit_card' | 'loan'
  balance: number
  maxLimit?: number
  dueDay?: number
  mask: string
  lastSynced: string
  isManual?: boolean
}

type AppTransaction = {
  id: string
  date: string
  description: string
  amount: number
  category: string
  accountId: string
  isManual?: boolean
  isLargeExpense?: boolean
}

type AppGoal = {
  id: string
  name: string
  targetAmount: number
  currentAmount: number
  monthlyContribution: number
  deadline: string
  type: 'savings' | 'debt_payoff'
  status: 'on_track' | 'behind' | 'ahead'
}

type RecurringExpense = {
  id: string
  name: string
  category: string
  amount: number
  dueDay: number
  priority: 'fixed' | 'essential' | 'flexible'
}

type AuthUser = {
  id: number
  name: string
  email: string
  avatar: string | null
  googleId: string | null
  isAdmin: boolean
}

type SessionRecord = {
  token: string
  userId: number
  expiresAt: number
}

type CacheEntry<T> = {
  value: T
  expiresAt: number
}

const GOOGLE_AUTH_BASE = 'https://accounts.google.com/o/oauth2/v2/auth'
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token'
const GOOGLE_USERINFO_URL = 'https://www.googleapis.com/oauth2/v2/userinfo'
const SESSION_COOKIE_NAME = 'spendful_session'
const OAUTH_STATE_COOKIE_NAME = 'spendful_oauth_state'
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7

const manualAccounts: AppAccount[] = []
const manualTransactions: AppTransaction[] = []
const manualGoals: AppGoal[] = [
  {
    id: 'goal-emergency-fund',
    name: 'Emergency Fund',
    targetAmount: 10000,
    currentAmount: 2500,
    monthlyContribution: 400,
    deadline: new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() + 12, 1)).toISOString().slice(0, 10),
    type: 'savings',
    status: 'on_track',
  },
]
const recurringExpenses: RecurringExpense[] = [
  { id: 'exp-rent', name: 'Rent', category: 'Housing', amount: 1800, dueDay: 1, priority: 'fixed' },
  { id: 'exp-groceries', name: 'Groceries', category: 'Food & Dining', amount: 600, dueDay: 7, priority: 'essential' },
  { id: 'exp-gas', name: 'Gas', category: 'Transportation', amount: 250, dueDay: 10, priority: 'essential' },
]
const sessions = new Map<string, SessionRecord>()
const memoryUsers = new Map<number, AuthUser>()
let memoryUserIdCounter = 1

function getGoogleConfig() {
  return {
    clientId: process.env.GOOGLE_CLIENT_ID ?? '',
    clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? '',
    redirectUri: process.env.GOOGLE_REDIRECT_URI ?? '',
  }
}

function getAdminEmails(): string[] {
  return (process.env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean)
}

function isAdminEmail(email: string): boolean {
  return getAdminEmails().includes(email.toLowerCase())
}

function makeToken() {
  return randomBytes(32).toString('hex')
}

function getOAuthRedirectUri(requestUrl: string): string {
  const cfg = getGoogleConfig()
  if (cfg.redirectUri) return cfg.redirectUri
  const origin = new URL(requestUrl).origin
  return `${origin}/api/auth/google/callback`
}

async function upsertUserFromGoogle(input: {
  googleId: string
  email: string
  name: string
  avatar: string | null
}): Promise<AuthUser> {
  const admin = isAdminEmail(input.email)

  try {
    const existing = await appDb.users.getOne({ email: input.email })
    if (existing) {
      const updated = await appDb.users.update(Number(existing.id), {
        name: input.name,
        googleId: input.googleId,
        avatar: input.avatar,
      })
      const finalUser = updated ?? existing
      return {
        id: Number(finalUser.id),
        name: String(finalUser.name),
        email: String(finalUser.email),
        avatar: finalUser.avatar ? String(finalUser.avatar) : null,
        googleId: finalUser.googleId ? String(finalUser.googleId) : null,
        isAdmin: admin,
      }
    }

    const created = await appDb.users.create({
      name: input.name,
      email: input.email,
      googleId: input.googleId,
      avatar: input.avatar,
    })
    return {
      id: Number(created.id),
      name: String(created.name),
      email: String(created.email),
      avatar: created.avatar ? String(created.avatar) : null,
      googleId: created.googleId ? String(created.googleId) : null,
      isAdmin: admin,
    }
  } catch {
    const existing = Array.from(memoryUsers.values()).find(
      (user) => user.email.toLowerCase() === input.email.toLowerCase(),
    )
    if (existing) {
      const updated: AuthUser = {
        ...existing,
        name: input.name,
        avatar: input.avatar,
        googleId: input.googleId,
        isAdmin: admin,
      }
      memoryUsers.set(updated.id, updated)
      return updated
    }

    const id = memoryUserIdCounter++
    const created: AuthUser = {
      id,
      name: input.name,
      email: input.email,
      avatar: input.avatar,
      googleId: input.googleId,
      isAdmin: admin,
    }
    memoryUsers.set(id, created)
    return created
  }
}

async function listUsers(): Promise<AuthUser[]> {
  try {
    const users = await appDb.users.get({})
    return users.map((user: any) => ({
      id: Number(user.id),
      name: String(user.name),
      email: String(user.email),
      avatar: user.avatar ? String(user.avatar) : null,
      googleId: user.googleId ? String(user.googleId) : null,
      isAdmin: isAdminEmail(String(user.email)),
    }))
  } catch {
    return Array.from(memoryUsers.values())
  }
}

async function deleteUserById(userId: number): Promise<boolean> {
  try {
    return await appDb.users.delete(userId)
  } catch {
    return memoryUsers.delete(userId)
  }
}

async function getSessionUser(c: any): Promise<AuthUser | null> {
  const token = getCookie(c, SESSION_COOKIE_NAME)
  if (!token) return null

  const session = sessions.get(token)
  if (!session) return null
  if (Date.now() > session.expiresAt) {
    sessions.delete(token)
    return null
  }

  const users = await listUsers()
  const user = users.find((candidate) => candidate.id === session.userId) ?? null
  if (!user) {
    sessions.delete(token)
  }
  return user
}

function mapAccountType(rawAccount: any): AppAccount['type'] {
  const name = String(rawAccount?.name ?? '').toLowerCase()
  const subtype = String(rawAccount?.subtype ?? '').toLowerCase()
  const type = String(rawAccount?.type ?? '').toLowerCase()

  if (type === 'credit') return 'credit_card'
  if (subtype.includes('loan')) return 'loan'
  if (name.includes('loan')) return 'loan'
  if (subtype.includes('savings') || name.includes('savings')) return 'savings'
  return 'checking'
}

function categorizeTransaction(description: string, amount: number): string {
  if (amount > 0) return 'Income'
  const text = description.toLowerCase()

  if (text.includes('rent') || text.includes('mortgage')) return 'Housing'
  if (text.includes('grocery') || text.includes('market') || text.includes('starbucks') || text.includes('restaurant') || text.includes('food')) return 'Food & Dining'
  if (text.includes('uber') || text.includes('lyft') || text.includes('shell') || text.includes('chevron') || text.includes('gas')) return 'Transportation'
  if (text.includes('amazon') || text.includes('target') || text.includes('best buy') || text.includes('walmart')) return 'Shopping'
  if (text.includes('netflix') || text.includes('spotify') || text.includes('subscription')) return 'Subscriptions'
  if (text.includes('electric') || text.includes('water') || text.includes('internet') || text.includes('utility')) return 'Utilities'
  if (text.includes('gym') || text.includes('pharmacy') || text.includes('doctor')) return 'Health'
  if (text.includes('loan') || text.includes('credit card') || text.includes('payment')) return 'Debt Payment'
  return 'Other'
}

function safeNumber(value: unknown): number {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

function safeDueDay(value: unknown): number | undefined {
  const n = Math.floor(Number(value))
  if (!Number.isFinite(n) || n < 1 || n > 31) return undefined
  return n
}

function monthStartIso(date = new Date()): string {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1)).toISOString().slice(0, 7)
}

function daysUntilDue(dueDay: number, now = new Date()): number {
  const currentDay = now.getUTCDate()
  if (dueDay >= currentDay) return dueDay - currentDay
  return 31 - currentDay + dueDay
}

function computeGoalStatus(goal: AppGoal): AppGoal['status'] {
  if (goal.targetAmount <= 0) return 'on_track'
  const progress = goal.currentAmount / goal.targetAmount
  if (progress >= 1) return 'ahead'

  const deadline = new Date(goal.deadline)
  const now = new Date()
  const totalMonths = Math.max(
    1,
    (deadline.getUTCFullYear() - now.getUTCFullYear()) * 12 +
      (deadline.getUTCMonth() - now.getUTCMonth()) +
      1,
  )
  const remaining = Math.max(0, goal.targetAmount - goal.currentAmount)
  const neededMonthly = remaining / totalMonths

  if (goal.monthlyContribution >= neededMonthly * 1.1) return 'ahead'
  if (goal.monthlyContribution >= neededMonthly * 0.95) return 'on_track'
  return 'behind'
}

function computeMonthlyPlan(input?: { bankBalance?: number }) {
  const bankBalance = Number.isFinite(input?.bankBalance)
    ? Number(input?.bankBalance ?? 0)
    : manualAccounts
        .filter((a) => a.type === 'checking' || a.type === 'savings')
        .reduce((sum, a) => sum + Math.max(0, a.balance), 0)

  const requiredExpenses = recurringExpenses.filter((e) => e.priority === 'fixed' || e.priority === 'essential')
  const flexibleExpenses = recurringExpenses.filter((e) => e.priority === 'flexible')
  const requiredExpenseTotal = requiredExpenses.reduce((sum, e) => sum + e.amount, 0)
  const flexibleExpenseTotal = flexibleExpenses.reduce((sum, e) => sum + e.amount, 0)

  const today = new Date()
  const cards = manualAccounts
    .filter((a) => a.type === 'credit_card')
    .map((card) => {
      const used = Math.max(0, Math.abs(card.balance))
      const limit = card.maxLimit ?? 0
      const utilization = limit > 0 ? used / limit : 0
      const dueDay = card.dueDay ?? 25
      const dueInDays = daysUntilDue(dueDay, today)
      const minPayment = Math.max(25, used * 0.02)
      const priorityScore = utilization * 100 + (dueInDays <= 7 ? 20 : 0) + (dueInDays <= 3 ? 10 : 0)
      return {
        id: card.id,
        name: card.name,
        balance: used,
        dueDay,
        dueInDays,
        limit,
        utilization,
        minPayment,
        priorityScore,
      }
    })
    .sort((a, b) => b.priorityScore - a.priorityScore)

  const totalMinPayments = cards.reduce((sum, card) => sum + card.minPayment, 0)
  const expenseAllocation = Math.min(bankBalance, requiredExpenseTotal)
  let remainingCash = Math.max(0, bankBalance - expenseAllocation)

  const debtPlan = cards.map((card) => ({
    ...card,
    recommendedPayment: 0,
  }))

  for (const card of debtPlan) {
    if (remainingCash <= 0) break
    const payment = Math.min(remainingCash, card.minPayment)
    card.recommendedPayment += payment
    remainingCash -= payment
  }

  for (const card of debtPlan) {
    if (remainingCash <= 0) break
    const extraToThirty = card.limit > 0 ? Math.max(0, card.balance - card.limit * 0.3) : 0
    if (extraToThirty <= 0) continue
    const payment = Math.min(remainingCash, extraToThirty)
    card.recommendedPayment += payment
    remainingCash -= payment
  }

  for (const card of debtPlan) {
    if (remainingCash <= 0) break
    const payment = Math.min(remainingCash, Math.max(0, card.balance - card.recommendedPayment))
    card.recommendedPayment += payment
    remainingCash -= payment
  }

  const savingsGoals = manualGoals
    .filter((goal) => goal.type === 'savings')
    .map((goal) => ({
      ...goal,
      neededThisMonth: Math.max(0, goal.monthlyContribution),
      recommendedContribution: 0,
    }))

  for (const goal of savingsGoals) {
    if (remainingCash <= 0) break
    const contribution = Math.min(remainingCash, goal.neededThisMonth)
    goal.recommendedContribution = contribution
    remainingCash -= contribution
  }

  const totalDebtRecommended = debtPlan.reduce((sum, card) => sum + card.recommendedPayment, 0)
  const totalSavingsRecommended = savingsGoals.reduce((sum, goal) => sum + goal.recommendedContribution, 0)

  return {
    bankBalance: Number(bankBalance.toFixed(2)),
    allocations: {
      requiredExpenses: Number(expenseAllocation.toFixed(2)),
      flexibleExpenses: Number(Math.min(remainingCash, flexibleExpenseTotal).toFixed(2)),
      debtPayments: Number(totalDebtRecommended.toFixed(2)),
      savingsGoals: Number(totalSavingsRecommended.toFixed(2)),
      unallocatedCash: Number(remainingCash.toFixed(2)),
    },
    totals: {
      requiredExpenseTotal: Number(requiredExpenseTotal.toFixed(2)),
      flexibleExpenseTotal: Number(flexibleExpenseTotal.toFixed(2)),
      totalMinPayments: Number(totalMinPayments.toFixed(2)),
    },
    debtPriority: debtPlan.map((card) => ({
      id: card.id,
      name: card.name,
      dueDay: card.dueDay,
      dueInDays: card.dueInDays,
      utilizationPct: Number((card.utilization * 100).toFixed(1)),
      balance: Number(card.balance.toFixed(2)),
      recommendedPayment: Number(card.recommendedPayment.toFixed(2)),
    })),
    savingsPlan: savingsGoals.map((goal) => ({
      id: goal.id,
      name: goal.name,
      recommendedContribution: Number(goal.recommendedContribution.toFixed(2)),
    })),
  }
}

function getCacheValue<T>(entry: CacheEntry<T> | null): T | null {
  if (!entry) return null
  return Date.now() <= entry.expiresAt ? entry.value : null
}

function computeOverview(accounts: AppAccount[], transactions: AppTransaction[]) {
  const income = transactions.filter((tx) => tx.amount > 0).reduce((sum, tx) => sum + tx.amount, 0)
  const spending = transactions.filter((tx) => tx.amount < 0).reduce((sum, tx) => sum + Math.abs(tx.amount), 0)
  const savingsRate = income > 0 ? ((income - spending) / income) * 100 : 0

  const assets = accounts
    .filter((account) => account.type === 'checking' || account.type === 'savings')
    .reduce((sum, account) => sum + account.balance, 0)
  const debt = accounts
    .filter((account) => account.type === 'credit_card' || account.type === 'loan')
    .reduce((sum, account) => sum + Math.abs(account.balance), 0)

  return {
    income: Number(income.toFixed(2)),
    spending: Number(spending.toFixed(2)),
    savingsRate: Number(savingsRate.toFixed(1)),
    netWorth: Number((assets - debt).toFixed(2)),
  }
}

// Health check
api.get('/health', (c) => c.json({ ok: true, timestamp: Date.now() }))

// ─── Auth Routes (Google OAuth) ──────────────────────────────────────────────

api.get('/auth/google', async (c) => {
  const cfg = getGoogleConfig()
  if (!cfg.clientId || !cfg.clientSecret) {
    return c.json(
      {
        error: 'Google OAuth not configured',
        required: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
      },
      500,
    )
  }

  const state = makeToken()
  const redirectUri = getOAuthRedirectUri(c.req.url)
  const url = new URL(GOOGLE_AUTH_BASE)
  url.searchParams.set('client_id', cfg.clientId)
  url.searchParams.set('redirect_uri', redirectUri)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('scope', 'openid email profile')
  url.searchParams.set('access_type', 'offline')
  url.searchParams.set('prompt', 'consent')
  url.searchParams.set('state', state)

  setCookie(c, OAUTH_STATE_COOKIE_NAME, state, {
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    secure: redirectUri.startsWith('https://'),
    maxAge: 60 * 10,
  })

  return c.redirect(url.toString(), 302)
})

async function handleGoogleCallback(c: any) {
  const cfg = getGoogleConfig()
  const redirectUri = getOAuthRedirectUri(c.req.url)

  const code = c.req.query('code')
  const state = c.req.query('state')
  const stateCookie = getCookie(c, OAUTH_STATE_COOKIE_NAME)
  deleteCookie(c, OAUTH_STATE_COOKIE_NAME, { path: '/' })

  if (!code) return c.json({ error: 'Missing OAuth code' }, 400)
  if (!state || !stateCookie || state !== stateCookie) {
    return c.json({ error: 'Invalid OAuth state' }, 400)
  }

  try {
    const tokenRes = await fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    })

    if (!tokenRes.ok) {
      const body = await tokenRes.text().catch(() => '')
      return c.json({ error: 'Token exchange failed', detail: body }, 500)
    }

    const tokenJson: any = await tokenRes.json()
    const accessToken = String(tokenJson.access_token ?? '')
    if (!accessToken) return c.json({ error: 'No access token received from Google' }, 500)

    const profileRes = await fetch(GOOGLE_USERINFO_URL, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    if (!profileRes.ok) {
      const body = await profileRes.text().catch(() => '')
      return c.json({ error: 'Failed to fetch Google profile', detail: body }, 500)
    }

    const profile: any = await profileRes.json()
    const user = await upsertUserFromGoogle({
      googleId: String(profile.id ?? ''),
      email: String(profile.email ?? ''),
      name: String(profile.name ?? profile.email ?? 'Spendful User'),
      avatar: profile.picture ? String(profile.picture) : null,
    })

    const sessionToken = makeToken()
    sessions.set(sessionToken, {
      token: sessionToken,
      userId: user.id,
      expiresAt: Date.now() + SESSION_TTL_MS,
    })

    setCookie(c, SESSION_COOKIE_NAME, sessionToken, {
      httpOnly: true,
      sameSite: 'Lax',
      path: '/',
      secure: redirectUri.startsWith('https://'),
      maxAge: Math.floor(SESSION_TTL_MS / 1000),
    })

    return c.redirect('/dashboard', 302)
  } catch (error: any) {
    return c.json({ error: 'Google OAuth callback failed', detail: String(error?.message ?? error) }, 500)
  }
}

api.get('/auth/google/callback', handleGoogleCallback)
api.get('/auth/callback/google', handleGoogleCallback)

api.get('/auth/me', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ user: null }, 200)
  return c.json({ user })
})

api.post('/auth/logout', async (c) => {
  const token = getCookie(c, SESSION_COOKIE_NAME)
  if (token) sessions.delete(token)
  deleteCookie(c, SESSION_COOKIE_NAME, { path: '/' })
  return c.json({ ok: true })
})

// ─── Admin Routes ────────────────────────────────────────────────────────────

api.get('/admin/users', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized' }, 401)
  if (!user.isAdmin) return c.json({ error: 'Forbidden' }, 403)

  const users = await listUsers()
  return c.json({
    users: users.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      avatar: u.avatar,
      isAdmin: u.isAdmin,
    })),
  })
})

api.delete('/admin/users/:id', async (c) => {
  const currentUser = await getSessionUser(c)
  if (!currentUser) return c.json({ error: 'Unauthorized' }, 401)
  if (!currentUser.isAdmin) return c.json({ error: 'Forbidden' }, 403)

  const id = Number(c.req.param('id'))
  if (!Number.isFinite(id)) return c.json({ error: 'Invalid user id' }, 400)
  if (id === currentUser.id) return c.json({ error: 'Cannot delete your own admin user' }, 400)

  const deleted = await deleteUserById(id)
  return c.json({ deleted, id })
})

// ─── Account Routes ─────────────────────────────────────────────────────────

api.get('/accounts', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized', accounts: [] }, 401)

  return c.json({ accounts: [...manualAccounts] })
})

api.post('/accounts', async (c) => {
  const body = await c.req.json()
  const accountType = String(body?.type ?? 'checking') as AppAccount['type']
  const parsedMaxLimit = safeNumber(body?.maxLimit)
  const dueDay = safeDueDay(body?.dueDay)
  const account: AppAccount = {
    id: `manual-account-${Date.now()}`,
    name: String(body?.name ?? 'Manual Account'),
    institution: String(body?.institution ?? 'Manual'),
    type: accountType,
    balance: safeNumber(body?.balance),
    maxLimit: accountType === 'credit_card' && parsedMaxLimit > 0 ? parsedMaxLimit : undefined,
    dueDay: accountType === 'credit_card' ? dueDay : undefined,
    mask: String(body?.mask ?? '0000'),
    lastSynced: new Date().toISOString(),
    isManual: true,
  }
  manualAccounts.push(account)
  return c.json({ account })
})

api.put('/accounts/:id', async (c) => {
  const id = c.req.param('id')
  const body = await c.req.json()
  const index = manualAccounts.findIndex((account) => account.id === id)
  if (index < 0) return c.json({ error: 'Account not found' }, 404)

  const existing = manualAccounts[index]!
  const nextType = body?.type ? String(body.type) as AppAccount['type'] : existing.type
  const nextMaxLimit = safeNumber(body?.maxLimit)
  manualAccounts[index] = {
    ...existing,
    ...body,
    type: nextType,
    balance: body?.balance !== undefined ? safeNumber(body.balance) : existing.balance,
    maxLimit:
      nextType === 'credit_card'
        ? (body?.maxLimit !== undefined ? (nextMaxLimit > 0 ? nextMaxLimit : undefined) : existing.maxLimit)
        : undefined,
    dueDay: nextType === 'credit_card'
      ? (body?.dueDay !== undefined ? safeDueDay(body.dueDay) : existing.dueDay)
      : undefined,
    lastSynced: new Date().toISOString(),
  }

  return c.json({ account: manualAccounts[index], message: 'Account updated' })
})

api.delete('/accounts/:id', async (c) => {
  const id = c.req.param('id')
  const index = manualAccounts.findIndex((account) => account.id === id)
  if (index >= 0) manualAccounts.splice(index, 1)
  return c.json({ deleted: true, id })
})

// ─── Recurring Expense / Budget Routes ─────────────────────────────────────

api.get('/budget/recurring', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized', recurringExpenses: [] }, 401)
  return c.json({ recurringExpenses })
})

api.post('/budget/recurring', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized' }, 401)

  const body = await c.req.json()
  const dueDay = safeDueDay(body?.dueDay)
  if (!dueDay) return c.json({ error: 'dueDay must be between 1 and 31' }, 400)

  const expense: RecurringExpense = {
    id: `recurring-expense-${Date.now()}`,
    name: String(body?.name ?? 'Recurring Expense').trim(),
    category: String(body?.category ?? 'Other').trim(),
    amount: Math.max(0, safeNumber(body?.amount)),
    dueDay,
    priority: body?.priority === 'fixed' || body?.priority === 'essential' || body?.priority === 'flexible'
      ? body.priority
      : 'essential',
  }
  recurringExpenses.push(expense)
  return c.json({ recurringExpense: expense })
})

api.delete('/budget/recurring/:id', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized' }, 401)

  const id = c.req.param('id')
  const index = recurringExpenses.findIndex((expense) => expense.id === id)
  if (index >= 0) recurringExpenses.splice(index, 1)
  return c.json({ deleted: true, id })
})

api.get('/planner/recommendation', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized' }, 401)

  const bankBalance = c.req.query('bankBalance')
  const parsed = bankBalance === undefined ? undefined : safeNumber(bankBalance)
  return c.json(computeMonthlyPlan({ bankBalance: parsed }))
})

// ─── Transaction Routes ─────────────────────────────────────────────────────

api.get('/transactions', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized', transactions: [], total: 0 }, 401)

  const month = c.req.query('month')
  const category = c.req.query('category')
  const limit = Number(c.req.query('limit') ?? '100')
  const offset = Number(c.req.query('offset') ?? '0')

  const merged = [...manualTransactions]
    .filter((tx) => (month ? tx.date.startsWith(month) : true))
    .filter((tx) => (category ? tx.category === category : true))
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
  const paged = merged.slice(offset, offset + Math.max(limit, 1))
  return c.json({ transactions: paged, total: merged.length })
})

api.post('/transactions', async (c) => {
  const body = await c.req.json()
  const tx: AppTransaction = {
    id: `manual-transaction-${Date.now()}`,
    description: String(body?.description ?? 'Manual transaction'),
    amount: safeNumber(body?.amount),
    category: String(body?.category ?? 'Other'),
    date: String(body?.date ?? new Date().toISOString().slice(0, 10)),
    accountId: String(body?.accountId ?? ''),
    isManual: true,
    isLargeExpense: safeNumber(body?.amount) < 0 && Math.abs(safeNumber(body?.amount)) >= 300,
  }
  manualTransactions.push(tx)
  return c.json({ transaction: tx })
})

api.put('/transactions/:id', async (c) => {
  const id = c.req.param('id')
  const body = await c.req.json()
  return c.json({ transaction: { id, ...body }, message: 'Transaction updated' })
})

api.delete('/transactions/:id', async (c) => {
  const id = c.req.param('id')
  return c.json({ deleted: true, id })
})

// ─── Goal Routes ────────────────────────────────────────────────────────────

api.get('/goals', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized', goals: [] }, 401)

  const goals = manualGoals.map((goal) => ({
    ...goal,
    status: computeGoalStatus(goal),
  }))
  return c.json({ goals })
})

api.post('/goals', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized' }, 401)

  const body = await c.req.json()
  const goal: AppGoal = {
    id: `goal-${Date.now()}`,
    name: String(body?.name ?? 'Goal').trim(),
    targetAmount: Math.max(0, safeNumber(body?.targetAmount)),
    currentAmount: Math.max(0, safeNumber(body?.currentAmount)),
    monthlyContribution: Math.max(0, safeNumber(body?.monthlyContribution)),
    deadline: String(body?.deadline ?? new Date().toISOString().slice(0, 10)),
    type: body?.type === 'debt_payoff' ? 'debt_payoff' : 'savings',
    status: 'on_track',
  }
  goal.status = computeGoalStatus(goal)
  manualGoals.push(goal)
  return c.json({ goal, message: 'Goal created' })
})

api.put('/goals/:id', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized' }, 401)

  const id = c.req.param('id')
  const body = await c.req.json()
  const index = manualGoals.findIndex((goal) => goal.id === id)
  if (index < 0) return c.json({ error: 'Goal not found' }, 404)

  const existing = manualGoals[index]!
  const updated: AppGoal = {
    ...existing,
    ...body,
    targetAmount: body?.targetAmount !== undefined ? Math.max(0, safeNumber(body.targetAmount)) : existing.targetAmount,
    currentAmount: body?.currentAmount !== undefined ? Math.max(0, safeNumber(body.currentAmount)) : existing.currentAmount,
    monthlyContribution: body?.monthlyContribution !== undefined ? Math.max(0, safeNumber(body.monthlyContribution)) : existing.monthlyContribution,
    type: body?.type === 'debt_payoff' || body?.type === 'savings' ? body.type : existing.type,
  }
  updated.status = computeGoalStatus(updated)
  manualGoals[index] = updated
  return c.json({ goal: updated, message: 'Goal updated' })
})

api.delete('/goals/:id', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized' }, 401)

  const id = c.req.param('id')
  const index = manualGoals.findIndex((goal) => goal.id === id)
  if (index >= 0) manualGoals.splice(index, 1)
  return c.json({ deleted: true, id })
})

// ─── Insights / Coaching Routes ─────────────────────────────────────────────

api.get('/insights', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized', insights: [] }, 401)

  const overview = computeOverview(manualAccounts, manualTransactions.filter((tx) => tx.date.startsWith(monthStartIso())))

  const insights: Array<{ id: string; type: 'alert' | 'warning' | 'success' | 'info'; title: string; description: string }> = []
  const plan = computeMonthlyPlan()

  const largePurchase = manualTransactions.find((tx) => tx.amount < -300)
  if (largePurchase) {
    insights.push({
      id: 'ins-large-purchase',
      type: 'alert',
      title: 'Large Purchase Detected',
      description: `${largePurchase.description} for $${Math.abs(largePurchase.amount).toFixed(2)} on ${largePurchase.date}.`,
    })
  }

  if (overview.spending > overview.income && overview.income > 0) {
    insights.push({
      id: 'ins-over-budget',
      type: 'warning',
      title: 'Expenses Are Outpacing Income',
      description: `You spent $${overview.spending.toFixed(2)} vs $${overview.income.toFixed(2)} income this month.`,
    })
  }

  const debt = manualAccounts
    .filter((account) => account.type === 'credit_card' || account.type === 'loan')
    .reduce((sum, account) => sum + Math.abs(account.balance), 0)
  if (debt > 0) {
    const topPriority = plan.debtPriority[0]
    insights.push({
      id: 'ins-debt',
      type: 'info',
      title: 'Debt Paydown Opportunity',
      description: topPriority
        ? `You currently carry $${debt.toFixed(2)} in debt. Prioritize ${topPriority.name} first (${topPriority.utilizationPct}% utilized, due in ${topPriority.dueInDays} days).`
        : `You currently carry $${debt.toFixed(2)} in debt. Prioritize highest-utilization cards first.`,
    })
  }

  if (plan.allocations.requiredExpenses < plan.totals.requiredExpenseTotal) {
    insights.push({
      id: 'ins-cashflow-gap',
      type: 'alert',
      title: 'Required Bills May Not Be Fully Covered',
      description: `Required recurring expenses are $${plan.totals.requiredExpenseTotal.toFixed(2)} but current bank cash allocates only $${plan.allocations.requiredExpenses.toFixed(2)}.`,
    })
  }

  const uncoveredGoal = plan.savingsPlan.find((goal) => goal.recommendedContribution <= 0)
  if (uncoveredGoal) {
    insights.push({
      id: 'ins-goal-funding',
      type: 'warning',
      title: 'Savings Goal Contribution Is Underfunded',
      description: `${uncoveredGoal.name} has no recommended contribution this month after bills and debt. Consider reducing flexible spending.`,
    })
  }

  if (overview.savingsRate >= 20) {
    insights.push({
      id: 'ins-savings',
      type: 'success',
      title: 'Strong Savings Behavior',
      description: `Your savings rate this month is ${overview.savingsRate.toFixed(1)}%. Keep it up.`,
    })
  }

  return c.json({ insights })
})

api.put('/insights/:id/read', async (c) => {
  const id = c.req.param('id')
  return c.json({ id, isRead: true })
})

// ─── Overview / Dashboard Routes ────────────────────────────────────────────

api.get('/overview', async (c) => {
  const user = await getSessionUser(c)
  if (!user) {
    return c.json({ error: 'Unauthorized', income: 0, spending: 0, savingsRate: 0, netWorth: 0 }, 401)
  }

  const month = c.req.query('month')
  const transactions = month
    ? manualTransactions.filter((tx) => tx.date.startsWith(month))
    : manualTransactions.filter((tx) => tx.date.startsWith(monthStartIso()))
  return c.json(computeOverview(manualAccounts, transactions))
})

api.get('/overview/history', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized', history: [] }, 401)

  const months = Number(c.req.query('months') ?? '6')
  const monthCount = Number.isFinite(months) && months > 0 ? months : 6

  const history = Array.from({ length: monthCount }).map((_, idx) => {
    const d = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - (monthCount - 1 - idx), 1))
    const monthLabel = d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' })
    const monthKey = d.toISOString().slice(0, 7)
    const monthTransactions = manualTransactions.filter((tx) => tx.date.startsWith(monthKey))
    const income = monthTransactions.filter((tx) => tx.amount > 0).reduce((sum, tx) => sum + tx.amount, 0)
    const spending = monthTransactions.filter((tx) => tx.amount < 0).reduce((sum, tx) => sum + Math.abs(tx.amount), 0)
    return { month: monthLabel, income: Number(income.toFixed(2)), spending: Number(spending.toFixed(2)) }
  })

  return c.json({ history })
})

api.get('/overview/categories', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized', categories: [] }, 401)

  const transactions = manualTransactions.filter((tx) => tx.date.startsWith(monthStartIso()))
  const expenses = transactions.filter((tx) => tx.amount < 0)
  const total = expenses.reduce((sum, tx) => sum + Math.abs(tx.amount), 0)

  const byCategory = new Map<string, number>()
  for (const tx of expenses) {
    byCategory.set(tx.category, (byCategory.get(tx.category) ?? 0) + Math.abs(tx.amount))
  }

  const categories = Array.from(byCategory.entries())
    .map(([name, amount]) => ({
      name,
      amount: Number(amount.toFixed(2)),
      percentage: total > 0 ? Number(((amount / total) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.amount - a.amount)

  return c.json({ categories })
})

export default api
