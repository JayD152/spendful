import dotenv from 'dotenv'
import { Hono } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { randomBytes } from 'node:crypto'
import { db as appDb } from '../db'
import type {
  AccountType,
  BillingCycle,
  CheckinItemType,
  GoalDebtScope,
  GoalStatus,
  GoalType,
  InsightAckStatus,
  PayFrequency,
  SubscriptionKind,
} from '../db/types'

dotenv.config({ override: true })

export const api = new Hono().basePath('/api')

// ─── Types ──────────────────────────────────────────────────────────────────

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

export type AppPaySettings = {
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

export type AppTransaction = {
  id: number
  date: string
  description: string
  amount: number
  category: string
  accountId: number | null
  isLargeExpense: boolean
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

export type CheckinItemDTO = {
  id: number
  itemType: CheckinItemType
  refId: number | null
  label: string
  amount: number
  meta: Record<string, any>
}

export type CheckinItemDiff = {
  key: string
  itemType: CheckinItemType
  refId: number | null
  label: string
  currentAmount: number
  previousAmount: number | null
  delta: number | null
  percentChange: number | null
  status: 'new' | 'up' | 'down' | 'unchanged'
  meta: Record<string, any>
}

export type CheckinDTO = {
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

// ─── Auth / Session Helpers ─────────────────────────────────────────────────

const GOOGLE_AUTH_BASE = 'https://accounts.google.com/o/oauth2/v2/auth'
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token'
const GOOGLE_USERINFO_URL = 'https://www.googleapis.com/oauth2/v2/userinfo'
const SESSION_COOKIE_NAME = 'spendful_session'
const OAUTH_STATE_COOKIE_NAME = 'spendful_oauth_state'
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7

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

// ─── Math & Date Helpers ────────────────────────────────────────────────────

const WEEKS_PER_MONTH = 52 / 12

function round2(n: number): number {
  return Number((Number.isFinite(n) ? n : 0).toFixed(2))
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

function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10)
}

function parseIsoUtc(iso: string): Date {
  return new Date(`${iso}T00:00:00Z`)
}

function formatDateIso(d: Date): string {
  return d.toISOString().slice(0, 10)
}

function getWeekStartIso(isoDate = todayIso()): string {
  const d = parseIsoUtc(isIsoDate(isoDate) ? isoDate : todayIso())
  const day = d.getUTCDay() // 0 Sun..6 Sat
  const diff = day === 0 ? -6 : 1 - day // Monday start
  d.setUTCDate(d.getUTCDate() + diff)
  return formatDateIso(d)
}

function diffDays(fromIso: string, toIso: string): number {
  const ms = parseIsoUtc(toIso).getTime() - parseIsoUtc(fromIso).getTime()
  return Math.round(ms / (1000 * 60 * 60 * 24))
}

function computeWeeklyPayEquivalent(amount: number, frequency: PayFrequency): number {
  return round2(frequency === 'biweekly' ? amount / 2 : amount)
}

function toWeeklyAmount(amount: number, cycle: BillingCycle): number {
  if (cycle === 'weekly') return round2(amount)
  if (cycle === 'yearly') return round2(amount / 52)
  return round2((amount * 12) / 52)
}

function toMonthlyAmount(amount: number, cycle: BillingCycle): number {
  if (cycle === 'weekly') return round2(amount * WEEKS_PER_MONTH)
  if (cycle === 'yearly') return round2(amount / 12)
  return round2(amount)
}

function advanceDateByCycle(isoDate: string, cycle: BillingCycle): string {
  const base = isIsoDate(isoDate) ? parseIsoUtc(isoDate) : parseIsoUtc(todayIso())
  const current = new Date(base.getTime())
  if (cycle === 'weekly') {
    current.setUTCDate(current.getUTCDate() + 7)
  } else if (cycle === 'yearly') {
    current.setUTCFullYear(current.getUTCFullYear() + 1)
  } else {
    const targetDay = base.getUTCDate()
    current.setUTCDate(1)
    current.setUTCMonth(current.getUTCMonth() + 1)
    const maxDay = new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth() + 1, 0)).getUTCDate()
    current.setUTCDate(Math.min(targetDay, maxDay))
  }
  return formatDateIso(current)
}

function computeNextBillingOccurrence(nextBillingDate: string, cycle: BillingCycle, referenceIso = todayIso()): {
  effectiveNextDate: string
  daysUntilNext: number
  rawDaysUntilDue: number
} {
  const baseIso = isIsoDate(nextBillingDate) ? nextBillingDate : referenceIso
  const rawDaysUntilDue = diffDays(referenceIso, baseIso)
  let currentIso = baseIso

  let guard = 0
  while (diffDays(referenceIso, currentIso) < 0 && guard < 200) {
    currentIso = advanceDateByCycle(currentIso, cycle)
    guard++
  }

  return {
    effectiveNextDate: currentIso,
    daysUntilNext: Math.max(0, diffDays(referenceIso, currentIso)),
    rawDaysUntilDue,
  }
}

function isDebtType(type: AccountType): boolean {
  return type === 'credit_card' || type === 'loan'
}

function computeGoalStatus(input: {
  targetAmount: number
  currentAmount: number
  weeklyContribution: number
  deadline: string | null
}): GoalStatus {
  if (input.targetAmount <= 0) return 'on_track'
  if (input.currentAmount >= input.targetAmount) return 'ahead'
  if (!input.deadline || !isIsoDate(input.deadline)) return 'on_track'

  const daysLeft = Math.max(1, diffDays(todayIso(), input.deadline))
  const weeksLeft = Math.max(1, daysLeft / 7)
  const remaining = Math.max(0, input.targetAmount - input.currentAmount)
  const neededWeekly = remaining / weeksLeft

  if (input.weeklyContribution >= neededWeekly * 1.1) return 'ahead'
  if (input.weeklyContribution >= neededWeekly * 0.92) return 'on_track'
  return 'behind'
}

function percentDelta(current: number, previous: number): number | null {
  if (!Number.isFinite(previous) || Math.abs(previous) < 0.005) return null
  return Number((((current - previous) / Math.abs(previous)) * 100).toFixed(1))
}

function safeJsonParse(raw?: string | null): Record<string, any> {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

// ─── Serialization / DB Loaders ─────────────────────────────────────────────

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const

function safeCheckinDay(value: unknown, fallback = 0): number {
  const n = Math.floor(Number(value))
  if (!Number.isFinite(n) || n < 0 || n > 6) return fallback
  return n
}

function computeCheckinSchedule(
  checkinDay: number,
  latestCheckinDate: string | null,
  referenceIso = todayIso(),
): CheckinSchedule {
  const day = safeCheckinDay(checkinDay, 0)
  const ref = parseIsoUtc(referenceIso)
  const refWeekday = ref.getUTCDay()
  const daysSinceScheduled = (refWeekday - day + 7) % 7
  const mostRecent = new Date(ref.getTime())
  mostRecent.setUTCDate(mostRecent.getUTCDate() - daysSinceScheduled)
  const mostRecentScheduledDate = formatDateIso(mostRecent)

  const next = new Date(mostRecent.getTime())
  next.setUTCDate(next.getUTCDate() + 7)
  const nextCheckinDate = formatDateIso(next)

  const completedThisCycle = Boolean(latestCheckinDate && latestCheckinDate >= mostRecentScheduledDate)
  const isCheckinDayToday = refWeekday === day
  const isCheckinDue = !completedThisCycle
  const daysOverdue = isCheckinDue && latestCheckinDate ? Math.max(0, diffDays(mostRecentScheduledDate, referenceIso)) : 0

  return {
    checkinDay: day,
    dayName: DAY_NAMES[day]!,
    mostRecentScheduledDate,
    nextCheckinDate,
    isCheckinDayToday,
    isCheckinDue,
    daysOverdue,
    completedThisCycle,
  }
}

async function getUserPaySettings(userId: number): Promise<AppPaySettings> {
  const row = await appDb.paySettings.getOne({ userId })
  const payAmount = row ? round2(safeNumber(row.payAmount)) : 0
  const payFrequency: PayFrequency = row?.payFrequency === 'biweekly' ? 'biweekly' : 'weekly'
  const checkinDay = row ? safeCheckinDay(row.checkinDay, 0) : 0
  return {
    payAmount,
    payFrequency,
    weeklyPayEquivalent: computeWeeklyPayEquivalent(payAmount, payFrequency),
    nextPayDate: row?.nextPayDate ?? null,
    checkinDay,
  }
}

async function upsertUserPaySettings(
  userId: number,
  input: { payAmount: number; payFrequency: PayFrequency; nextPayDate?: string | null; checkinDay?: number },
): Promise<AppPaySettings> {
  const existing = await appDb.paySettings.getOne({ userId })
  const cleanAmount = round2(Math.max(0, input.payAmount))
  const nextPayDate = input.nextPayDate && isIsoDate(input.nextPayDate) ? input.nextPayDate : null
  const checkinDay =
    input.checkinDay !== undefined
      ? safeCheckinDay(input.checkinDay, existing ? safeCheckinDay(existing.checkinDay, 0) : 0)
      : existing
        ? safeCheckinDay(existing.checkinDay, 0)
        : 0
  if (existing) {
    await appDb.paySettings.update(existing.id, {
      payAmount: String(cleanAmount),
      payFrequency: input.payFrequency,
      nextPayDate: input.nextPayDate === undefined ? existing.nextPayDate : nextPayDate,
      checkinDay,
    })
  } else {
    await appDb.paySettings.create({
      userId,
      payAmount: String(cleanAmount),
      payFrequency: input.payFrequency,
      nextPayDate,
      checkinDay,
    })
  }
  return getUserPaySettings(userId)
}

function serializeAccount(row: any): AppAccount {
  const type = String(row.type) as AccountType
  const rawBalance = safeNumber(row.balance)
  const balance = isDebtType(type) ? round2(Math.abs(rawBalance)) : round2(rawBalance)
  const limitNum = row.creditLimit !== null && row.creditLimit !== undefined ? safeNumber(row.creditLimit) : undefined
  return {
    id: Number(row.id),
    name: String(row.name),
    institution: String(row.institution),
    type,
    balance,
    maxLimit: type === 'credit_card' && limitNum && limitNum > 0 ? round2(limitNum) : undefined,
    dueDay: row.dueDay ? Number(row.dueDay) : undefined,
    mask: row.mask ? String(row.mask) : '',
    updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : new Date().toISOString(),
  }
}

function serializeGoal(row: any, accounts: AppAccount[] = []): AppGoal {
  const type: GoalType = row.type === 'debt_payoff' ? 'debt_payoff' : 'savings'
  const rawScope = String(row.debtScope ?? 'custom')
  const debtScope: GoalDebtScope =
    type === 'debt_payoff' && (rawScope === 'account' || rawScope === 'all_credit_cards')
      ? rawScope
      : 'custom'
  const linkedAccountId =
    debtScope === 'account' && row.linkedAccountId !== null && row.linkedAccountId !== undefined
      ? Number(row.linkedAccountId)
      : null

  const linkedAccount = linkedAccountId ? accounts.find((a) => a.id === linkedAccountId) ?? null : null
  const allCardsDebt = round2(
    accounts.filter((a) => a.type === 'credit_card').reduce((sum, a) => sum + Math.max(0, a.balance), 0),
  )

  const currentDebtOwed: number | null =
    debtScope === 'account'
      ? linkedAccount
        ? round2(Math.max(0, linkedAccount.balance))
        : 0
      : debtScope === 'all_credit_cards'
        ? allCardsDebt
        : null

  const targetAmount = round2(Math.max(0, safeNumber(row.targetAmount)))
  const rawCurrentAmount = round2(Math.max(0, safeNumber(row.currentAmount)))
  const currentAmount =
    currentDebtOwed !== null
      ? round2(Math.max(0, targetAmount - currentDebtOwed))
      : rawCurrentAmount

  const rawWeekly = safeNumber(row.weeklyContribution)
  const rawMonthly = safeNumber(row.monthlyContribution)
  const weeklyContribution = rawWeekly > 0 ? round2(rawWeekly) : round2(rawMonthly / WEEKS_PER_MONTH)
  const monthlyContribution = rawMonthly > 0 ? round2(rawMonthly) : round2(weeklyContribution * WEEKS_PER_MONTH)
  const deadline = row.deadline ? formatDateIso(new Date(row.deadline)) : null

  return {
    id: Number(row.id),
    name: String(row.name),
    targetAmount,
    currentAmount,
    weeklyContribution,
    monthlyContribution,
    deadline,
    type,
    debtScope,
    linkedAccountId,
    linkedAccountName:
      debtScope === 'all_credit_cards' ? 'All Credit Cards' : linkedAccount ? linkedAccount.name : null,
    currentDebtOwed,
    status: computeGoalStatus({ targetAmount, currentAmount, weeklyContribution, deadline }),
  }
}

function serializeSubscription(row: any): AppSubscription {
  const amount = round2(Math.max(0, safeNumber(row.amount)))
  const billingCycle: BillingCycle =
    row.billingCycle === 'weekly' || row.billingCycle === 'yearly' ? row.billingCycle : 'monthly'
  const kind: SubscriptionKind = row.kind === 'bill' ? 'bill' : 'subscription'
  const nextBillingDate = isIsoDate(row.nextBillingDate)
    ? row.nextBillingDate
    : todayIso()
  const { effectiveNextDate, daysUntilNext, rawDaysUntilDue } = computeNextBillingOccurrence(nextBillingDate, billingCycle)

  return {
    id: Number(row.id),
    name: String(row.name),
    amount,
    category: String(row.category ?? 'Subscriptions'),
    billingDay: Number(row.billingDay ?? parseIsoUtc(nextBillingDate).getUTCDate()),
    nextBillingDate,
    effectiveNextDate,
    daysUntilNext,
    rawDaysUntilDue,
    billingCycle,
    kind,
    isActive: Boolean(row.isActive),
    monthlyAmount: toMonthlyAmount(amount, billingCycle),
    weeklyAmount: toWeeklyAmount(amount, billingCycle),
  }
}

function serializeTransaction(row: any): AppTransaction {
  const amount = round2(safeNumber(row.amount))
  return {
    id: Number(row.id),
    date: row.date ? formatDateIso(new Date(row.date)) : todayIso(),
    description: String(row.description),
    amount,
    category: String(row.category ?? 'Other'),
    accountId: row.accountId !== null && row.accountId !== undefined ? Number(row.accountId) : null,
    isLargeExpense: Boolean(row.isLargeExpense) || (amount < 0 && Math.abs(amount) >= 300),
  }
}

async function getUserAccounts(userId: number): Promise<AppAccount[]> {
  const rows = await appDb.accounts.get({ userId })
  return rows.map(serializeAccount).sort((a, b) => a.id - b.id)
}

async function getUserGoals(userId: number, existingAccounts?: AppAccount[]): Promise<AppGoal[]> {
  const [rows, accounts] = await Promise.all([
    appDb.goals.get({ userId }),
    existingAccounts ? Promise.resolve(existingAccounts) : getUserAccounts(userId),
  ])
  return rows.map((row) => serializeGoal(row, accounts)).sort((a, b) => a.id - b.id)
}

async function getUserSubscriptions(userId: number): Promise<AppSubscription[]> {
  const rows = await appDb.subscriptions.get({ userId })
  return rows.map(serializeSubscription).sort((a, b) => a.daysUntilNext - b.daysUntilNext || a.name.localeCompare(b.name))
}

async function getUserTransactions(userId: number): Promise<AppTransaction[]> {
  const rows = await appDb.transactions.get({ userId })
  return rows
    .map(serializeTransaction)
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime() || b.id - a.id)
}

async function getUserCheckins(userId: number): Promise<CheckinDTO[]> {
  const rows = await appDb.weeklyCheckins.get({ userId })
  if (rows.length === 0) return []
  const itemsRows = await appDb.weeklyCheckinItems.get({ userId })

  const itemsByCheckin = new Map<number, CheckinItemDTO[]>()
  for (const row of itemsRows) {
    const cid = Number(row.checkinId)
    const arr = itemsByCheckin.get(cid) ?? []
    arr.push({
      id: Number(row.id),
      itemType: row.itemType as CheckinItemType,
      refId: row.refId !== null && row.refId !== undefined ? Number(row.refId) : null,
      label: String(row.label),
      amount: round2(safeNumber(row.amount)),
      meta: safeJsonParse(row.metaJson),
    })
    itemsByCheckin.set(cid, arr)
  }

  return rows
    .map((row): CheckinDTO => ({
      id: Number(row.id),
      weekStart: String(row.weekStart),
      checkinDate: String(row.checkinDate),
      payAmount: round2(safeNumber(row.payAmount)),
      payFrequency: row.payFrequency === 'biweekly' ? 'biweekly' : 'weekly',
      gotPaidThisWeek: Boolean(row.gotPaidThisWeek),
      weeklyPayEquivalent: round2(safeNumber(row.weeklyPayEquivalent)),
      totalBankBalance: round2(safeNumber(row.totalBankBalance)),
      totalDebt: round2(safeNumber(row.totalDebt)),
      totalSavingsGoalsCurrent: round2(safeNumber(row.totalSavingsGoalsCurrent)),
      totalSavingsGoalsTarget: round2(safeNumber(row.totalSavingsGoalsTarget)),
      totalSubscriptionsMonthly: round2(safeNumber(row.totalSubscriptionsMonthly)),
      totalSubscriptionsWeekly: round2(safeNumber(row.totalSubscriptionsWeekly)),
      netWorth: round2(safeNumber(row.netWorth)),
      notes: row.notes ? String(row.notes) : null,
      items: itemsByCheckin.get(Number(row.id)) ?? [],
      createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : new Date().toISOString(),
    }))
    .sort((a, b) => b.checkinDate.localeCompare(a.checkinDate) || b.id - a.id)
}

function diffItemGroup(
  itemType: CheckinItemType,
  currentItems: CheckinItemDTO[],
  previousItems: CheckinItemDTO[],
): CheckinItemDiff[] {
  const current = currentItems.filter((i) => i.itemType === itemType)
  const previous = previousItems.filter((i) => i.itemType === itemType)

  return current.map((item) => {
    const match =
      (item.refId !== null ? previous.find((p) => p.refId === item.refId) : undefined) ??
      previous.find((p) => p.label.trim().toLowerCase() === item.label.trim().toLowerCase())

    if (!match) {
      return {
        key: `${itemType}-${item.refId ?? item.label}`,
        itemType,
        refId: item.refId,
        label: item.label,
        currentAmount: item.amount,
        previousAmount: null,
        delta: null,
        percentChange: null,
        status: 'new',
        meta: item.meta,
      }
    }

    const delta = round2(item.amount - match.amount)
    const status: CheckinItemDiff['status'] =
      Math.abs(delta) < 0.005 ? 'unchanged' : delta > 0 ? 'up' : 'down'

    return {
      key: `${itemType}-${item.refId ?? item.label}`,
      itemType,
      refId: item.refId,
      label: item.label,
      currentAmount: item.amount,
      previousAmount: match.amount,
      delta,
      percentChange: percentDelta(item.amount, match.amount),
      status,
      meta: item.meta,
    }
  })
}

function compareCheckins(current: CheckinDTO, previous: CheckinDTO): CheckinComparison {
  const bankBalanceDelta = round2(current.totalBankBalance - previous.totalBankBalance)
  const debtDelta = round2(current.totalDebt - previous.totalDebt)
  const netWorthDelta = round2(current.netWorth - previous.netWorth)
  const payReceived = current.gotPaidThisWeek ? current.payAmount : 0
  const impliedSpending = round2(payReceived - netWorthDelta)
  const impliedSavingsRate = payReceived > 0 ? Number(((netWorthDelta / payReceived) * 100).toFixed(1)) : null

  return {
    previousCheckinId: previous.id,
    previousWeekStart: previous.weekStart,
    previousCheckinDate: previous.checkinDate,
    daysBetween: Math.max(0, diffDays(previous.checkinDate, current.checkinDate)),
    bankBalanceDelta,
    bankBalancePct: percentDelta(current.totalBankBalance, previous.totalBankBalance),
    debtDelta,
    debtPct: percentDelta(current.totalDebt, previous.totalDebt),
    netWorthDelta,
    netWorthPct: percentDelta(current.netWorth, previous.netWorth),
    goalsCurrentDelta: round2(current.totalSavingsGoalsCurrent - previous.totalSavingsGoalsCurrent),
    goalsTargetDelta: round2(current.totalSavingsGoalsTarget - previous.totalSavingsGoalsTarget),
    payAmountDelta: round2(current.payAmount - previous.payAmount),
    weeklyPayDelta: round2(current.weeklyPayEquivalent - previous.weeklyPayEquivalent),
    subscriptionsMonthlyDelta: round2(current.totalSubscriptionsMonthly - previous.totalSubscriptionsMonthly),
    subscriptionsWeeklyDelta: round2(current.totalSubscriptionsWeekly - previous.totalSubscriptionsWeekly),
    payReceived: round2(payReceived),
    impliedSpending,
    impliedSavingsRate,
    items: {
      bankAccounts: diffItemGroup('bank_account', current.items, previous.items),
      debts: diffItemGroup('debt', current.items, previous.items),
      goals: diffItemGroup('goal', current.items, previous.items),
      subscriptions: diffItemGroup('subscription', current.items, previous.items),
    },
  }
}

function computeWeeklyPlanFromData(input: {
  accounts: AppAccount[]
  goals: AppGoal[]
  subscriptions: AppSubscription[]
  paySettings: AppPaySettings
  bankBalanceOverride?: number
}) {
  const bankBalance =
    input.bankBalanceOverride !== undefined && Number.isFinite(input.bankBalanceOverride)
      ? round2(Math.max(0, input.bankBalanceOverride))
      : round2(
          input.accounts
            .filter((a) => !isDebtType(a.type))
            .reduce((sum, a) => sum + Math.max(0, a.balance), 0),
        )

  const activeSubs = input.subscriptions.filter((s) => s.isActive)
  const monthlyBills = round2(activeSubs.filter((s) => s.kind === 'bill').reduce((s, x) => s + x.monthlyAmount, 0))
  const monthlySubs = round2(activeSubs.filter((s) => s.kind === 'subscription').reduce((s, x) => s + x.monthlyAmount, 0))
  const totalMonthlyRecurring = round2(monthlyBills + monthlySubs)
  const totalWeeklyRecurring = round2(activeSubs.reduce((s, x) => s + x.weeklyAmount, 0))
  const dueNext7Days = round2(activeSubs.filter((s) => s.daysUntilNext <= 7).reduce((s, x) => s + x.amount, 0))

  const today = new Date()
  const cards = input.accounts
    .filter((a) => a.type === 'credit_card')
    .map((card) => {
      const used = Math.max(0, card.balance)
      const limit = card.maxLimit ?? 0
      const utilization = limit > 0 ? used / limit : 0
      const dueDay = card.dueDay ?? 25
      const currentDay = today.getUTCDate()
      const dueInDays = dueDay >= currentDay ? dueDay - currentDay : 31 - currentDay + dueDay
      const minPayment = used > 0 ? Math.max(25, used * 0.02) : 0
      const priorityScore = utilization * 100 + (dueInDays <= 7 ? 20 : 0) + (dueInDays <= 3 ? 10 : 0)
      return { id: card.id, name: card.name, balance: used, dueDay, dueInDays, limit, utilization, minPayment, priorityScore }
    })
    .sort((a, b) => b.priorityScore - a.priorityScore)

  const totalMinPayments = round2(cards.reduce((sum, c) => sum + c.minPayment, 0))
  const billsAllocation = Math.min(bankBalance, dueNext7Days > 0 ? dueNext7Days : totalWeeklyRecurring)
  let remainingCash = Math.max(0, bankBalance - billsAllocation)

  const debtPlan = cards.map((c) => ({ ...c, recommendedPayment: 0 }))
  for (const card of debtPlan) {
    if (remainingCash <= 0) break
    const p = Math.min(remainingCash, card.minPayment)
    card.recommendedPayment += p
    remainingCash -= p
  }
  for (const card of debtPlan) {
    if (remainingCash <= 0) break
    const extraToThirty = card.limit > 0 ? Math.max(0, card.balance - card.limit * 0.3) : 0
    if (extraToThirty <= 0) continue
    const p = Math.min(remainingCash, extraToThirty)
    card.recommendedPayment += p
    remainingCash -= p
  }

  const savingsGoals = input.goals
    .filter((g) => g.type === 'savings')
    .map((goal) => ({
      ...goal,
      recommendedContribution: 0,
    }))

  for (const goal of savingsGoals) {
    if (remainingCash <= 0) break
    const c = Math.min(remainingCash, goal.weeklyContribution)
    goal.recommendedContribution = round2(c)
    remainingCash -= c
  }

  const totalDebtRecommended = round2(debtPlan.reduce((s, c) => s + c.recommendedPayment, 0))
  const totalSavingsRecommended = round2(savingsGoals.reduce((s, g) => s + g.recommendedContribution, 0))

  return {
    bankBalance,
    weeklyPay: input.paySettings.weeklyPayEquivalent,
    allocations: {
      upcomingBills: round2(billsAllocation),
      debtPayments: totalDebtRecommended,
      savingsGoals: totalSavingsRecommended,
      unallocatedCash: round2(remainingCash),
    },
    totals: {
      monthlyBills,
      monthlySubs,
      totalMonthlyRecurring,
      totalWeeklyRecurring,
      dueNext7Days,
      totalMinPayments,
    },
    debtPriority: debtPlan.map((c) => ({
      id: c.id,
      name: c.name,
      dueDay: c.dueDay,
      dueInDays: c.dueInDays,
      utilizationPct: Number((c.utilization * 100).toFixed(1)),
      balance: round2(c.balance),
      recommendedPayment: round2(c.recommendedPayment),
    })),
    savingsPlan: savingsGoals.map((g) => ({
      id: g.id,
      name: g.name,
      weeklyTarget: g.weeklyContribution,
      recommendedContribution: round2(g.recommendedContribution),
    })),
  }
}

export type InsightCategory = 'subscriptions' | 'debt' | 'cashflow' | 'runway' | 'goals' | 'cadence'

export type InsightDetail = {
  label: string
  value: string
  note?: string
}

export type AppInsight = {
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

function isDismissibleInsight(ins: { id: string; type: AppInsight['type'] }): boolean {
  if (ins.type === 'alert') return false
  if (ins.id.startsWith('ins-high-util-')) return false
  if (ins.id.startsWith('ins-checkin-due-')) return false
  return true
}

function buildInsights(input: {
  accounts: AppAccount[]
  goals: AppGoal[]
  subscriptions: AppSubscription[]
  checkins: CheckinDTO[]
  paySettings: AppPaySettings
}): Omit<AppInsight, 'status' | 'canDismiss'>[] {
  const insights: Omit<AppInsight, 'status' | 'canDismiss'>[] = []
  const currentWeek = getWeekStartIso(todayIso())
  const latest = input.checkins[0] ?? null
  const schedule = computeCheckinSchedule(input.paySettings.checkinDay, latest?.checkinDate ?? null)
  const previous = input.checkins[1] ?? null
  const third = input.checkins[2] ?? null
  const comparison = latest && previous ? compareCheckins(latest, previous) : null

  const bankCash = round2(
    input.accounts.filter((a) => !isDebtType(a.type)).reduce((sum, a) => sum + a.balance, 0),
  )
  const totalDebt = round2(
    input.accounts.filter((a) => isDebtType(a.type)).reduce((sum, a) => sum + Math.max(0, a.balance), 0),
  )
  const weeklyPay = input.paySettings.weeklyPayEquivalent
  const monthlyPay = round2(weeklyPay * WEEKS_PER_MONTH)

  const activeItems = input.subscriptions.filter((s) => s.isActive)
  const activeSubsOnly = activeItems.filter((s) => s.kind === 'subscription')
  const monthlySubsOnly = round2(activeSubsOnly.reduce((s, x) => s + x.monthlyAmount, 0))
  const monthlyAllRecurring = round2(activeItems.reduce((s, x) => s + x.monthlyAmount, 0))
  const weeklyAllRecurring = round2(activeItems.reduce((s, x) => s + x.weeklyAmount, 0))

  // ── 1. CHECK-IN CADENCE ──────────────────────────────────────────────────
  if (!latest) {
    insights.push({
      id: 'ins-first-checkin',
      type: 'info',
      category: 'cadence',
      title: "Hey — it's time for your first check-in",
      description:
        'Being honest is painful, but we are in this together for the better. Log your pay, bank balances, debt, and goals to establish your baseline.',
      recommendation: `Pick your weekly check-in day (currently ${schedule.dayName}) and start your first entry.`,
      actionLabel: 'Do Your Check-In',
      actionHref: '/check-in',
      details: [
        { label: 'Check-in day', value: `Every ${schedule.dayName}` },
        { label: 'Accounts ready', value: String(input.accounts.length) },
        { label: 'Goals ready', value: String(input.goals.length) },
      ],
    })
  } else if (schedule.isCheckinDue) {
    insights.push({
      id: `ins-checkin-due-${schedule.mostRecentScheduledDate}`,
      type: 'warning',
      category: 'cadence',
      title: schedule.isCheckinDayToday
        ? `Hey — it's ${schedule.dayName}, time to check in`
        : `Weekly check-in due (${schedule.dayName})`,
      description:
        'Being honest is painful, but we are in this together for the better. Do your check-in so you can see where things really stand.',
      metric: schedule.isCheckinDayToday ? 'Today' : `${schedule.daysOverdue}d past`,
      recommendation: 'Log your current pay, bank balances, and debt — no judgment, just clarity.',
      actionLabel: 'Do Your Check-In',
      actionHref: '/check-in',
      details: [
        { label: 'Scheduled day', value: `Every ${schedule.dayName}` },
        { label: 'Last check-in', value: latest.checkinDate },
        { label: 'Check-ins completed', value: String(input.checkins.length) },
      ],
    })
  }

  if (input.checkins.length >= 3) {
    insights.push({
      id: `ins-streak-${input.checkins.length}`,
      type: 'success',
      category: 'cadence',
      title: `${input.checkins.length} weekly check-ins logged`,
      description:
        'Showing up consistently every week is the hardest habit in personal finance — and it gives your comparisons real momentum.',
      metric: `${input.checkins.length} wks`,
      recommendation: 'Keep the streak going by checking in on the same day each week.',
      actionLabel: 'View History',
      actionHref: '/check-in',
      details: [
        { label: 'Most recent', value: latest!.checkinDate },
        { label: 'Earliest logged', value: input.checkins[input.checkins.length - 1]!.checkinDate },
      ],
    })
  }

  // ── 2. SUBSCRIPTIONS & RECURRING BILLS ───────────────────────────────────
  const subsSortedByYear = [...activeSubsOnly].sort((a, b) => b.monthlyAmount - a.monthlyAmount)
  if (activeSubsOnly.length >= 5) {
    const yearlySubs = round2(monthlySubsOnly * 12)
    const smallestTwo = [...activeSubsOnly].sort((a, b) => a.monthlyAmount - b.monthlyAmount).slice(0, 2)
    const savingsCuttingTwo = round2(smallestTwo.reduce((s, x) => s + x.monthlyAmount * 12, 0))
    const isSevere = activeSubsOnly.length >= 8

    insights.push({
      id: `ins-sub-overload-${activeSubsOnly.length}`,
      type: isSevere ? 'alert' : 'warning',
      category: 'subscriptions',
      title: isSevere
        ? `You have ${activeSubsOnly.length} active subscriptions — time for a hard audit`
        : `${activeSubsOnly.length} active subscriptions — do you actually need all of these?`,
      description: `You're paying $${monthlySubsOnly.toFixed(2)}/month ($${yearlySubs.toFixed(2)}/year) in non-bill subscriptions alone. Cutting even two smaller ones (${smallestTwo.map((s) => s.name).join(', ')}) saves $${savingsCuttingTwo.toFixed(2)}/year.`,
      metric: `$${yearlySubs.toFixed(0)}/yr`,
      recommendation: 'Audit every subscription below. Pause anything you have not used in the last 30 days.',
      actionLabel: 'Audit Subscriptions',
      actionHref: '/subscriptions',
      details: subsSortedByYear.slice(0, 8).map((s) => ({
        label: s.name,
        value: `$${s.monthlyAmount.toFixed(2)}/mo`,
        note: `$${(s.monthlyAmount * 12).toFixed(2)}/yr · ${s.category}`,
      })),
    })
  }

  // Duplicate / overlapping category subscriptions (e.g., 2+ Streaming services)
  const subsByCategory = new Map<string, AppSubscription[]>()
  for (const s of activeSubsOnly) {
    const key = s.category.trim() || 'Other'
    const arr = subsByCategory.get(key) ?? []
    arr.push(s)
    subsByCategory.set(key, arr)
  }
  for (const [cat, items] of subsByCategory.entries()) {
    if (items.length < 2) continue
    const catMonthly = round2(items.reduce((s, x) => s + x.monthlyAmount, 0))
    const catYearly = round2(catMonthly * 12)
    if (catMonthly < 15) continue
    const catSlug = cat.toLowerCase().replace(/[^a-z0-9]+/g, '-')
    insights.push({
      id: `ins-sub-overlap-${catSlug}-${items.length}`,
      type: items.length >= 3 ? 'warning' : 'info',
      category: 'subscriptions',
      title: `${items.length} overlapping ${cat} subscriptions`,
      description: `You're stacking ${items.map((i) => i.name).join(', ')} for $${catMonthly.toFixed(2)}/mo ($${catYearly.toFixed(2)}/yr). Rotating one at a time cuts this dramatically.`,
      metric: `$${catMonthly.toFixed(2)}/mo`,
      recommendation: `Pick the one ${cat} service you actually use this month and pause the rest.`,
      actionLabel: 'Review Category',
      actionHref: '/subscriptions',
      details: items.map((s) => ({
        label: s.name,
        value: `$${s.monthlyAmount.toFixed(2)}/mo`,
        note: `Next: ${s.effectiveNextDate}`,
      })),
    })
  }

  // Subscriptions as % of monthly pay
  if (monthlyPay > 0 && monthlySubsOnly > 0) {
    const subSharePct = (monthlySubsOnly / monthlyPay) * 100
    if (subSharePct >= 10) {
      insights.push({
        id: `ins-sub-share-${Math.round(subSharePct)}`,
        type: subSharePct >= 20 ? 'alert' : 'warning',
        category: 'subscriptions',
        title: `Subscriptions eat ${subSharePct.toFixed(1)}% of your pay`,
        description: `Out of ~$${monthlyPay.toFixed(2)}/mo income, $${monthlySubsOnly.toFixed(2)} goes straight to subscriptions before rent, food, or debt.`,
        metric: `${subSharePct.toFixed(1)}%`,
        recommendation: 'Aim to keep discretionary subscriptions under 5–8% of take-home pay.',
        actionLabel: 'Trim Subscriptions',
        actionHref: '/subscriptions',
        details: [
          { label: 'Monthly subscriptions', value: `$${monthlySubsOnly.toFixed(2)}` },
          { label: 'Monthly pay pace', value: `$${monthlyPay.toFixed(2)}` },
          { label: 'Annual subscription cost', value: `$${(monthlySubsOnly * 12).toFixed(2)}` },
        ],
      })
    }
  }

  // Total recurring burden (bills + subscriptions)
  if (monthlyPay > 0 && monthlyAllRecurring > 0) {
    const burdenPct = (monthlyAllRecurring / monthlyPay) * 100
    if (burdenPct >= 55) {
      insights.push({
        id: `ins-recurring-burden-${Math.round(burdenPct)}`,
        type: burdenPct >= 75 ? 'alert' : 'warning',
        category: 'subscriptions',
        title: `Fixed bills & subscriptions take ${burdenPct.toFixed(1)}% of income`,
        description: `After $${monthlyAllRecurring.toFixed(2)}/mo in recurring obligations, only $${Math.max(0, monthlyPay - monthlyAllRecurring).toFixed(2)}/mo remains for groceries, gas, debt, and savings.`,
        metric: `${burdenPct.toFixed(0)}% fixed`,
        recommendation: 'Look for big recurring wins (insurance, phone plan, unused memberships) to free up breathing room.',
        actionLabel: 'Inspect Bills',
        actionHref: '/subscriptions',
        details: [
          { label: 'Recurring bills', value: `$${round2(activeItems.filter((s) => s.kind === 'bill').reduce((a, b) => a + b.monthlyAmount, 0)).toFixed(2)}/mo` },
          { label: 'Subscriptions', value: `$${monthlySubsOnly.toFixed(2)}/mo` },
          { label: 'Leftover monthly', value: `$${round2(monthlyPay - monthlyAllRecurring).toFixed(2)}/mo` },
        ],
      })
    }
  }

  // Overdue bills / subscriptions
  const overdueItems = activeItems.filter((s) => s.rawDaysUntilDue < 0)
  if (overdueItems.length > 0) {
    const sumOverdue = round2(overdueItems.reduce((s, x) => s + x.amount, 0))
    insights.push({
      id: `ins-overdue-bills-${overdueItems.map((o) => o.id).join('-')}`,
      type: 'alert',
      category: 'subscriptions',
      title: `${overdueItems.length} overdue bill${overdueItems.length === 1 ? '' : 's'} need attention`,
      description: `${overdueItems.map((o) => o.name).join(', ')} (${overdueItems.length === 1 ? 'is' : 'are'}) past due totaling $${sumOverdue.toFixed(2)}.`,
      metric: `$${sumOverdue.toFixed(2)}`,
      recommendation: 'Check these off as paid in your Weekly Check-In to advance their due dates, or update their dates.',
      actionLabel: 'Mark Paid in Check-In',
      actionHref: '/check-in',
      details: overdueItems.map((o) => ({
        label: o.name,
        value: `$${o.amount.toFixed(2)}`,
        note: `Due ${Math.abs(o.rawDaysUntilDue)} day${Math.abs(o.rawDaysUntilDue) === 1 ? '' : 's'} ago (${o.nextBillingDate})`,
      })),
    })
  }

  // Upcoming charges within 7 days
  const upcomingSoon = activeItems.filter((s) => s.daysUntilNext <= 7)
  if (upcomingSoon.length > 0) {
    const sumSoon = round2(upcomingSoon.reduce((s, x) => s + x.amount, 0))
    const shortCash = bankCash < sumSoon
    insights.push({
      id: `ins-subs-upcoming-${currentWeek}`,
      type: shortCash ? 'alert' : 'info',
      category: 'subscriptions',
      title: shortCash
        ? `Upcoming bills ($${sumSoon.toFixed(2)}) exceed your bank cash`
        : `${upcomingSoon.length} recurring charge${upcomingSoon.length === 1 ? '' : 's'} due within 7 days`,
      description: shortCash
        ? `You have $${sumSoon.toFixed(2)} coming due within 7 days, but only $${bankCash.toFixed(2)} in bank accounts right now.`
        : `${upcomingSoon.slice(0, 3).map((s) => s.name).join(', ')}${upcomingSoon.length > 3 ? ` +${upcomingSoon.length - 3} more` : ''} totaling $${sumSoon.toFixed(2)} coming up soon.`,
      metric: `$${sumSoon.toFixed(2)}`,
      recommendation: shortCash
        ? 'Pause non-essential charges or move funds before these hit to avoid overdrafts or card creep.'
        : 'Keep this amount reserved in checking until the charges clear.',
      actionLabel: 'View Schedule',
      actionHref: '/subscriptions',
      details: upcomingSoon.map((s) => ({
        label: s.name,
        value: `$${s.amount.toFixed(2)}`,
        note: s.daysUntilNext === 0 ? 'Due today' : `In ${s.daysUntilNext}d (${s.effectiveNextDate})`,
      })),
    })
  }

  // ── 3. SPENDING, CASHFLOW & NET WORTH ────────────────────────────────────
  if (weeklyPay <= 0) {
    insights.push({
      id: 'ins-no-pay',
      type: 'info',
      category: 'cashflow',
      title: 'Add your weekly or biweekly pay amount',
      description: 'Without your pay pace, Spendful cannot calculate spending ratios, subscription burden, or goal feasibility.',
      recommendation: 'Set your pay amount inside Weekly Check-In.',
      actionLabel: 'Set Pay Amount',
      actionHref: '/check-in',
      details: [],
    })
  }

  if (comparison && latest && previous) {
    if (comparison.netWorthDelta > 0) {
      insights.push({
        id: `ins-nw-up-${latest.checkinDate}-${latest.id}`,
        type: 'success',
        category: 'cashflow',
        title: `Net worth grew +$${comparison.netWorthDelta.toFixed(2)}`,
        description: `Since ${comparison.previousCheckinDate}, net worth moved from $${previous.netWorth.toFixed(2)} to $${latest.netWorth.toFixed(2)}.`,
        metric: `+$${comparison.netWorthDelta.toFixed(2)}`,
        recommendation: 'Notice what worked this week — repeat that same discipline next week.',
        actionLabel: 'View Trend',
        actionHref: '/dashboard',
        details: [
          { label: 'Bank cash change', value: `${comparison.bankBalanceDelta >= 0 ? '+' : ''}$${comparison.bankBalanceDelta.toFixed(2)}` },
          { label: 'Debt change', value: `${comparison.debtDelta >= 0 ? '+' : ''}$${comparison.debtDelta.toFixed(2)}` },
          { label: 'Days between', value: `${comparison.daysBetween}d` },
        ],
      })
    } else if (comparison.netWorthDelta < 0) {
      insights.push({
        id: `ins-nw-down-${latest.checkinDate}-${latest.id}`,
        type: 'warning',
        category: 'cashflow',
        title: `Net worth dropped $${Math.abs(comparison.netWorthDelta).toFixed(2)}`,
        description: `Your net worth went from $${previous.netWorth.toFixed(2)} to $${latest.netWorth.toFixed(2)} since ${comparison.previousCheckinDate}.`,
        metric: `-$${Math.abs(comparison.netWorthDelta).toFixed(2)}`,
        recommendation: 'Check whether this was a planned bill/purchase or unplanned spending creep.',
        actionLabel: 'Inspect Check-In',
        actionHref: '/check-in',
        details: [
          { label: 'Pay received', value: `$${comparison.payReceived.toFixed(2)}` },
          { label: 'Est. spending', value: `$${comparison.impliedSpending.toFixed(2)}` },
          { label: 'Debt change', value: `${comparison.debtDelta >= 0 ? '+' : ''}$${comparison.debtDelta.toFixed(2)}` },
        ],
      })
    }

    if (comparison.impliedSpending > weeklyPay && weeklyPay > 0) {
      const overBy = round2(comparison.impliedSpending - weeklyPay)
      insights.push({
        id: `ins-overspend-${latest.checkinDate}-${latest.id}`,
        type: comparison.impliedSpending > weeklyPay * 1.25 ? 'alert' : 'warning',
        category: 'cashflow',
        title: `Estimated spending topped your pay pace by $${overBy.toFixed(2)}`,
        description: `Implied spending was $${comparison.impliedSpending.toFixed(2)} compared to your $${weeklyPay.toFixed(2)}/wk pay pace.`,
        metric: `$${comparison.impliedSpending.toFixed(0)} spent`,
        recommendation: 'Aim for a lighter spend week next check-in to rebuild the cushion.',
        actionLabel: 'Review Weekly Plan',
        actionHref: '/dashboard',
        details: [
          { label: 'Implied spending', value: `$${comparison.impliedSpending.toFixed(2)}` },
          { label: 'Weekly pay pace', value: `$${weeklyPay.toFixed(2)}` },
          { label: 'Over pace by', value: `$${overBy.toFixed(2)}` },
        ],
      })
    } else if (comparison.impliedSavingsRate !== null && comparison.impliedSavingsRate >= 20) {
      insights.push({
        id: `ins-savings-rate-${latest.checkinDate}-${latest.id}`,
        type: 'success',
        category: 'cashflow',
        title: `Strong ${comparison.impliedSavingsRate.toFixed(1)}% weekly savings rate`,
        description: `You kept $${comparison.netWorthDelta.toFixed(2)} of the $${comparison.payReceived.toFixed(2)} you logged this week.`,
        metric: `${comparison.impliedSavingsRate.toFixed(0)}% saved`,
        recommendation: 'Consider sweeping a slice of this surplus toward your top goal or highest-utilization card.',
        actionLabel: 'Put Surplus to Work',
        actionHref: '/goals',
        details: [
          { label: 'Pay entered', value: `$${comparison.payReceived.toFixed(2)}` },
          { label: 'Est. spending', value: `$${comparison.impliedSpending.toFixed(2)}` },
          { label: 'Kept (net worth Δ)', value: `+$${comparison.netWorthDelta.toFixed(2)}` },
        ],
      })
    }
  }

  // Multi-week downward cash trend
  if (latest && previous && third && latest.totalBankBalance < previous.totalBankBalance && previous.totalBankBalance < third.totalBankBalance) {
    const twoWeekDrop = round2(third.totalBankBalance - latest.totalBankBalance)
    insights.push({
      id: `ins-cash-trend-down-${latest.checkinDate}`,
      type: 'alert',
      category: 'cashflow',
      title: 'Bank cash dropped 2 check-ins in a row',
      description: `Your total bank cash slid by $${twoWeekDrop.toFixed(2)} over your last two intervals ($${third.totalBankBalance.toFixed(2)} → $${latest.totalBankBalance.toFixed(2)}).`,
      metric: `-$${twoWeekDrop.toFixed(0)}`,
      recommendation: 'Spot what changed before this turns into a pattern — pause non-essential spending for a week.',
      actionLabel: 'Compare Weeks',
      actionHref: '/check-in',
      details: [
        { label: third.checkinDate, value: `$${third.totalBankBalance.toFixed(2)}` },
        { label: previous.checkinDate, value: `$${previous.totalBankBalance.toFixed(2)}` },
        { label: latest.checkinDate, value: `$${latest.totalBankBalance.toFixed(2)}` },
      ],
    })
  }

  // ── 4. DEBT & CREDIT HEALTH ──────────────────────────────────────────────
  if (totalDebt === 0 && input.accounts.length > 0) {
    insights.push({
      id: 'ins-zero-debt',
      type: 'success',
      category: 'debt',
      title: 'You are completely debt-free',
      description: 'Zero credit card or loan balances tracked. Every dollar you earn can go toward living well and building wealth.',
      metric: '$0 owed',
      recommendation: 'Protect this freedom by keeping your emergency cash runway funded.',
      actionLabel: 'View Goals',
      actionHref: '/goals',
      details: [],
    })
  }

  if (comparison && latest && previous) {
    if (comparison.debtDelta < 0) {
      const twoWeekStreak = third ? previous.totalDebt < third.totalDebt : false
      insights.push({
        id: `ins-debt-down-${latest.checkinDate}-${latest.id}`,
        type: 'success',
        category: 'debt',
        title: twoWeekStreak
          ? `Debt down again (−$${Math.abs(comparison.debtDelta).toFixed(2)}) — 2-week streak`
          : `Debt paid down by $${Math.abs(comparison.debtDelta).toFixed(2)}`,
        description: `Total debt fell from $${previous.totalDebt.toFixed(2)} to $${latest.totalDebt.toFixed(2)}.`,
        metric: `-$${Math.abs(comparison.debtDelta).toFixed(2)}`,
        recommendation: 'Every dollar cut from debt shrinks future interest and buys back freedom.',
        actionLabel: 'Track Payoff',
        actionHref: '/goals',
        details: comparison.items.debts
          .filter((d) => d.delta !== null && d.delta !== 0)
          .map((d) => ({
            label: d.label,
            value: `${d.delta! > 0 ? '+' : ''}$${d.delta!.toFixed(2)}`,
            note: `Now $${d.currentAmount.toFixed(2)}`,
          })),
      })
    } else if (comparison.debtDelta > 0) {
      const grew = comparison.items.debts.filter((d) => d.delta !== null && d.delta > 0)
      insights.push({
        id: `ins-debt-up-${latest.checkinDate}-${latest.id}`,
        type: 'alert',
        category: 'debt',
        title: `Debt increased by $${comparison.debtDelta.toFixed(2)}`,
        description: `Total debt climbed from $${previous.totalDebt.toFixed(2)} to $${latest.totalDebt.toFixed(2)}${grew.length > 0 ? ` (${grew.map((g) => g.label).join(', ')})` : ''}.`,
        metric: `+$${comparison.debtDelta.toFixed(2)}`,
        recommendation: 'Avoid putting new discretionary spend on cards carrying a balance while paying them down.',
        actionLabel: 'Review Debts',
        actionHref: '/accounts',
        details: grew.map((d) => ({
          label: d.label,
          value: `+$${d.delta!.toFixed(2)}`,
          note: `$${d.previousAmount?.toFixed(2) ?? '0'} → $${d.currentAmount.toFixed(2)}`,
        })),
      })
    }
  }

  for (const card of input.accounts.filter((a) => a.type === 'credit_card' && a.maxLimit && a.maxLimit > 0)) {
    const util = (card.balance / card.maxLimit!) * 100
    if (util >= 30) {
      const payToThirty = round2(Math.max(0, card.balance - card.maxLimit! * 0.3))
      insights.push({
        id: `ins-high-util-${card.id}-${Math.floor(util / 10) * 10}`,
        type: util >= 70 ? 'alert' : 'warning',
        category: 'debt',
        title: `${card.name} is at ${util.toFixed(1)}% utilization`,
        description: `You're using $${card.balance.toFixed(2)} of your $${card.maxLimit!.toFixed(2)} limit. Paying $${payToThirty.toFixed(2)} gets it back under 30%.`,
        metric: `${util.toFixed(0)}% used`,
        recommendation: 'Keeping cards under 30% utilization reduces interest drag and helps protect your credit score.',
        actionLabel: 'View Card',
        actionHref: '/accounts',
        details: [
          { label: 'Balance owed', value: `$${card.balance.toFixed(2)}` },
          { label: 'Credit limit', value: `$${card.maxLimit!.toFixed(2)}` },
          { label: 'Needed to hit 30%', value: `$${payToThirty.toFixed(2)}` },
        ],
      })
    }
  }

  if (totalDebt > 0 && (bankCash <= 0 || totalDebt / Math.max(1, bankCash) >= 2)) {
    insights.push({
      id: `ins-debt-to-cash-${Math.round(totalDebt / Math.max(1, bankCash))}`,
      type: 'warning',
      category: 'debt',
      title: bankCash <= 0 ? 'Debt with no cash cushion' : `Debt is ${(totalDebt / bankCash).toFixed(1)}× your bank cash`,
      description: `You owe $${totalDebt.toFixed(2)} against $${bankCash.toFixed(2)} in bank accounts. Build a small starter emergency buffer while steadily lowering high-interest balances.`,
      metric: bankCash > 0 ? `${(totalDebt / bankCash).toFixed(1)}× ratio` : 'No buffer',
      recommendation: 'Balance a starter cash cushion ($1,000+) alongside disciplined weekly debt payments.',
      actionLabel: 'Accounts & Debt',
      actionHref: '/accounts',
      details: [
        { label: 'Total debt', value: `$${totalDebt.toFixed(2)}` },
        { label: 'Total bank cash', value: `$${bankCash.toFixed(2)}` },
        { label: 'Net worth', value: `$${round2(bankCash - totalDebt).toFixed(2)}` },
      ],
    })
  }

  // Credit cards due within 7 days
  const todayDay = new Date().getUTCDate()
  for (const card of input.accounts.filter((a) => a.type === 'credit_card' && a.balance > 0 && a.dueDay)) {
    const dueIn = card.dueDay! >= todayDay ? card.dueDay! - todayDay : 31 - todayDay + card.dueDay!
    if (dueIn <= 7) {
      insights.push({
        id: `ins-card-due-${card.id}-${currentWeek}`,
        type: 'warning',
        category: 'debt',
        title: `${card.name} payment due in ${dueIn === 0 ? 'less than a day' : `${dueIn} day${dueIn === 1 ? '' : 's'}`}`,
        description: `Balance owed is $${card.balance.toFixed(2)} (due monthly on day ${card.dueDay}). Don't miss the minimum or statement payment.`,
        metric: dueIn === 0 ? 'Due today' : `In ${dueIn}d`,
        recommendation: 'Verify payment is scheduled before the cutoff to avoid late fees and penalty APR.',
        actionLabel: 'View Accounts',
        actionHref: '/accounts',
        details: [
          { label: 'Current balance', value: `$${card.balance.toFixed(2)}` },
          { label: 'Due day', value: `Day ${card.dueDay}` },
        ],
      })
    }
  }

  // ── 5. EMERGENCY RUNWAY ──────────────────────────────────────────────────
  if (weeklyAllRecurring > 0 && input.accounts.length > 0) {
    const runwayWeeks = bankCash / weeklyAllRecurring
    if (runwayWeeks < 4) {
      insights.push({
        id: `ins-runway-low-${Math.floor(runwayWeeks)}`,
        type: runwayWeeks < 2 ? 'alert' : 'warning',
        category: 'runway',
        title: `Cash runway covers only ${runwayWeeks.toFixed(1)} weeks of recurring bills`,
        description: `At $${weeklyAllRecurring.toFixed(2)}/wk in bills & subscriptions, $${bankCash.toFixed(2)} in bank cash leaves very little margin for surprises.`,
        metric: `${runwayWeeks.toFixed(1)} wks`,
        recommendation: 'Prioritize growing a 4-week starter buffer, then aim for 12+ weeks of essentials.',
        actionLabel: 'Build Buffer Goal',
        actionHref: '/goals',
        details: [
          { label: 'Bank cash', value: `$${bankCash.toFixed(2)}` },
          { label: 'Weekly recurring cost', value: `$${weeklyAllRecurring.toFixed(2)}/wk` },
          { label: 'Target 12-week buffer', value: `$${round2(weeklyAllRecurring * 12).toFixed(2)}` },
        ],
      })
    } else if (runwayWeeks >= 12) {
      insights.push({
        id: 'ins-runway-strong',
        type: 'success',
        category: 'runway',
        title: `Solid ${Math.round(runwayWeeks)}-week recurring bill runway`,
        description: `Your bank cash ($${bankCash.toFixed(2)}) covers over ${(runwayWeeks / WEEKS_PER_MONTH).toFixed(1)} months of your tracked bills and subscriptions.`,
        metric: `${Math.round(runwayWeeks)} wks`,
        recommendation: 'Great cushion — you can safely direct extra cash toward debt payoff or bigger goals.',
        actionLabel: 'Review Goals',
        actionHref: '/goals',
        details: [
          { label: 'Bank cash', value: `$${bankCash.toFixed(2)}` },
          { label: 'Monthly recurring', value: `$${monthlyAllRecurring.toFixed(2)}/mo` },
        ],
      })
    }
  }

  // ── 6. GOALS & DISCIPLINE ────────────────────────────────────────────────
  if (input.goals.length === 0) {
    insights.push({
      id: 'ins-no-goals',
      type: 'info',
      category: 'goals',
      title: 'Set your first savings or debt payoff goal',
      description: 'Money without a target disappears. Giving your extra cash a clear goal makes weekly check-ins stick.',
      recommendation: 'Create an Emergency Fund or link a credit card payoff goal.',
      actionLabel: 'Create Goal',
      actionHref: '/goals',
      details: [],
    })
  } else {
    const totalWeeklyGoalTargets = round2(input.goals.reduce((s, g) => s + g.weeklyContribution, 0))
    if (weeklyPay > 0 && totalWeeklyGoalTargets + weeklyAllRecurring > weeklyPay) {
      const gap = round2(totalWeeklyGoalTargets + weeklyAllRecurring - weeklyPay)
      insights.push({
        id: `ins-goals-overcommitted-${Math.round(gap)}`,
        type: 'warning',
        category: 'goals',
        title: 'Your weekly goal targets exceed your free cash',
        description: `Recurring bills ($${weeklyAllRecurring.toFixed(2)}/wk) plus goal targets ($${totalWeeklyGoalTargets.toFixed(2)}/wk) overshoot your $${weeklyPay.toFixed(2)}/wk pay pace by $${gap.toFixed(2)}/wk.`,
        metric: `-$${gap.toFixed(0)}/wk gap`,
        recommendation: 'Lower weekly targets to a sustainable number you can actually hit every week without burning out.',
        actionLabel: 'Adjust Goals',
        actionHref: '/goals',
        details: [
          { label: 'Weekly pay pace', value: `$${weeklyPay.toFixed(2)}` },
          { label: 'Weekly bills & subs', value: `$${weeklyAllRecurring.toFixed(2)}` },
          { label: 'Weekly goal targets', value: `$${totalWeeklyGoalTargets.toFixed(2)}` },
        ],
      })
    }

    for (const goal of input.goals) {
      const pct = goal.targetAmount > 0 ? (goal.currentAmount / goal.targetAmount) * 100 : 0
      if (pct >= 100) {
        insights.push({
          id: `ins-goal-done-${goal.id}`,
          type: 'success',
          category: 'goals',
          title: `Goal achieved: ${goal.name}!`,
          description:
            goal.type === 'debt_payoff'
              ? `You hit 100% on ${goal.name}. You followed through with discipline and freed yourself from this balance.`
              : `You reached your $${goal.targetAmount.toFixed(2)} target for ${goal.name}.`,
          metric: '100%',
          recommendation: 'Celebrate the win, then decide where that weekly contribution should go next.',
          actionLabel: 'View Goals',
          actionHref: '/goals',
          details: [
            { label: 'Target', value: `$${goal.targetAmount.toFixed(2)}` },
            { label: 'Completed', value: `$${goal.currentAmount.toFixed(2)}` },
          ],
        })
      } else if (pct >= 80) {
        insights.push({
          id: `ins-goal-near-${goal.id}`,
          type: 'success',
          category: 'goals',
          title: `Almost there: ${goal.name} (${pct.toFixed(0)}%)`,
          description: `Only $${round2(goal.targetAmount - goal.currentAmount).toFixed(2)} left to cross the finish line.`,
          metric: `${pct.toFixed(0)}%`,
          recommendation: 'Stay locked in — the last 20% feels amazing.',
          actionLabel: 'View Goal',
          actionHref: '/goals',
          details: [
            { label: 'Progress', value: `$${goal.currentAmount.toFixed(2)} / $${goal.targetAmount.toFixed(2)}` },
            { label: 'Remaining', value: `$${round2(goal.targetAmount - goal.currentAmount).toFixed(2)}` },
          ],
        })
      } else if (goal.status === 'behind') {
        insights.push({
          id: `ins-goal-behind-${goal.id}`,
          type: 'warning',
          category: 'goals',
          title: `Goal behind schedule: ${goal.name}`,
          description: `At $${goal.weeklyContribution.toFixed(2)}/week, you may miss your target date of ${goal.deadline ?? 'your deadline'}.`,
          metric: `${pct.toFixed(0)}%`,
          recommendation: 'Either bump your weekly contribution slightly or extend the deadline to something realistic.',
          actionLabel: 'Edit Goal',
          actionHref: '/goals',
          details: [
            { label: 'Progress', value: `$${goal.currentAmount.toFixed(2)} / $${goal.targetAmount.toFixed(2)}` },
            { label: 'Weekly target', value: `$${goal.weeklyContribution.toFixed(2)}/wk` },
            { label: 'Deadline', value: goal.deadline ?? 'None' },
          ],
        })
      }
    }
  }

  // Sort: alerts first, then warnings, info, successes
  const order = { alert: 0, warning: 1, info: 2, success: 3 }
  return insights.sort((a, b) => order[a.type] - order[b.type])
}

function computeHealthScore(input: {
  accounts: AppAccount[]
  goals: AppGoal[]
  subscriptions: AppSubscription[]
  checkins: CheckinDTO[]
  paySettings: AppPaySettings
}): { score: number; label: string; factors: Array<{ label: string; status: 'good' | 'warn' | 'alert'; detail: string }> } {
  let score = 50
  const factors: Array<{ label: string; status: 'good' | 'warn' | 'alert'; detail: string }> = []

  const bankCash = input.accounts.filter((a) => !isDebtType(a.type)).reduce((s, a) => s + a.balance, 0)
  const totalDebt = input.accounts.filter((a) => isDebtType(a.type)).reduce((s, a) => s + Math.max(0, a.balance), 0)
  const activeSubs = input.subscriptions.filter((s) => s.isActive && s.kind === 'subscription')
  const weeklyRecurring = input.subscriptions.filter((s) => s.isActive).reduce((s, x) => s + x.weeklyAmount, 0)
  const monthlyPay = input.paySettings.weeklyPayEquivalent * WEEKS_PER_MONTH

  // Runway
  if (weeklyRecurring > 0) {
    const weeks = bankCash / weeklyRecurring
    if (weeks >= 12) {
      score += 18
      factors.push({ label: 'Cash Runway', status: 'good', detail: `${Math.round(weeks)} wks covered` })
    } else if (weeks >= 4) {
      score += 8
      factors.push({ label: 'Cash Runway', status: 'warn', detail: `${weeks.toFixed(1)} wks covered` })
    } else {
      score -= 12
      factors.push({ label: 'Cash Runway', status: 'alert', detail: `${weeks.toFixed(1)} wks covered` })
    }
  }

  // Debt health
  if (totalDebt === 0 && input.accounts.length > 0) {
    score += 18
    factors.push({ label: 'Debt', status: 'good', detail: 'Debt-free' })
  } else if (totalDebt > 0) {
    const maxUtil = input.accounts
      .filter((a) => a.type === 'credit_card' && a.maxLimit && a.maxLimit > 0)
      .reduce((m, c) => Math.max(m, (c.balance / c.maxLimit!) * 100), 0)
    if (maxUtil >= 70) {
      score -= 15
      factors.push({ label: 'Card Utilization', status: 'alert', detail: `Peak ${maxUtil.toFixed(0)}%` })
    } else if (maxUtil >= 30) {
      score -= 6
      factors.push({ label: 'Card Utilization', status: 'warn', detail: `Peak ${maxUtil.toFixed(0)}%` })
    } else {
      score += 8
      factors.push({ label: 'Card Utilization', status: 'good', detail: 'Under 30%' })
    }
  }

  // Subscriptions load
  const monthlySubs = activeSubs.reduce((s, x) => s + x.monthlyAmount, 0)
  if (activeSubs.length >= 8 || (monthlyPay > 0 && monthlySubs / monthlyPay >= 0.2)) {
    score -= 12
    factors.push({ label: 'Subscriptions', status: 'alert', detail: `${activeSubs.length} active ($${monthlySubs.toFixed(0)}/mo)` })
  } else if (activeSubs.length >= 5 || (monthlyPay > 0 && monthlySubs / monthlyPay >= 0.1)) {
    score -= 5
    factors.push({ label: 'Subscriptions', status: 'warn', detail: `${activeSubs.length} active ($${monthlySubs.toFixed(0)}/mo)` })
  } else {
    score += 8
    factors.push({ label: 'Subscriptions', status: 'good', detail: `${activeSubs.length} active ($${monthlySubs.toFixed(0)}/mo)` })
  }

  // Check-in consistency
  if (input.checkins.length >= 3) {
    score += 10
    factors.push({ label: 'Tracking Habit', status: 'good', detail: `${input.checkins.length} check-ins` })
  } else if (input.checkins.length >= 1) {
    score += 4
    factors.push({ label: 'Tracking Habit', status: 'warn', detail: `${input.checkins.length} check-in${input.checkins.length === 1 ? '' : 's'}` })
  } else {
    factors.push({ label: 'Tracking Habit', status: 'warn', detail: 'No check-ins yet' })
  }

  const finalScore = Math.max(0, Math.min(100, Math.round(score)))
  const label = finalScore >= 80 ? 'Strong' : finalScore >= 60 ? 'Steady' : finalScore >= 40 ? 'Needs Focus' : 'At Risk'
  return { score: finalScore, label, factors }
}

// ─── Health check ───────────────────────────────────────────────────────────

api.get('/health', (c) => c.json({ ok: true, timestamp: Date.now() }))

// ─── Auth Routes (Google OAuth) ─────────────────────────────────────────────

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

// ─── Admin Routes ───────────────────────────────────────────────────────────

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

// ─── Pay Settings Routes ────────────────────────────────────────────────────

api.get('/pay-settings', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized' }, 401)
  return c.json({ paySettings: await getUserPaySettings(user.id) })
})

api.put('/pay-settings', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized' }, 401)

  const body = await c.req.json()
  const payFrequency: PayFrequency = body?.payFrequency === 'biweekly' ? 'biweekly' : 'weekly'
  const payAmount = Math.max(0, safeNumber(body?.payAmount))
  const nextPayDate = body?.nextPayDate === null ? null : isIsoDate(body?.nextPayDate) ? body.nextPayDate : undefined
  const checkinDay = body?.checkinDay !== undefined ? safeCheckinDay(body.checkinDay, 0) : undefined

  const paySettings = await upsertUserPaySettings(user.id, { payAmount, payFrequency, nextPayDate, checkinDay })
  return c.json({ paySettings })
})

// ─── Account Routes (Manual Bank Accounts & Debt) ───────────────────────────

api.get('/accounts', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized', accounts: [] }, 401)
  return c.json({ accounts: await getUserAccounts(user.id) })
})

api.post('/accounts', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized' }, 401)

  const body = await c.req.json()
  const rawType = String(body?.type ?? 'checking')
  const accountType: AccountType =
    rawType === 'savings' || rawType === 'credit_card' || rawType === 'loan' ? rawType : 'checking'
  const rawBalance = safeNumber(body?.balance)
  const balance = isDebtType(accountType) ? Math.abs(rawBalance) : rawBalance
  const parsedMaxLimit = safeNumber(body?.maxLimit)
  const dueDay = safeDueDay(body?.dueDay)

  const created = await appDb.accounts.create({
    userId: user.id,
    name: String(body?.name ?? 'Account').trim() || 'Account',
    institution: String(body?.institution ?? '').trim() || 'Personal',
    type: accountType,
    balance: String(round2(balance)),
    creditLimit: accountType === 'credit_card' && parsedMaxLimit > 0 ? String(round2(parsedMaxLimit)) : null,
    dueDay: accountType === 'credit_card' ? dueDay ?? null : null,
    mask: body?.mask ? String(body.mask).slice(-4) : null,
  })

  return c.json({ account: serializeAccount(created) })
})

api.put('/accounts/:id', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized' }, 401)

  const id = Number(c.req.param('id'))
  if (!Number.isFinite(id)) return c.json({ error: 'Invalid account id' }, 400)
  const existing = await appDb.accounts.getOne({ id, userId: user.id })
  if (!existing) return c.json({ error: 'Account not found' }, 404)

  const body = await c.req.json()
  const rawType = body?.type ? String(body.type) : String(existing.type)
  const nextType: AccountType =
    rawType === 'savings' || rawType === 'credit_card' || rawType === 'loan' ? rawType : 'checking'

  const rawBalance = body?.balance !== undefined ? safeNumber(body.balance) : safeNumber(existing.balance)
  const nextBalance = isDebtType(nextType) ? Math.abs(rawBalance) : rawBalance
  const nextMaxLimit = body?.maxLimit !== undefined ? safeNumber(body.maxLimit) : safeNumber(existing.creditLimit)

  const updated = await appDb.accounts.update(id, {
    name: body?.name !== undefined ? String(body.name).trim() || existing.name : existing.name,
    institution:
      body?.institution !== undefined ? String(body.institution).trim() || existing.institution : existing.institution,
    type: nextType,
    balance: String(round2(nextBalance)),
    creditLimit: nextType === 'credit_card' && nextMaxLimit > 0 ? String(round2(nextMaxLimit)) : null,
    dueDay:
      nextType === 'credit_card'
        ? body?.dueDay !== undefined
          ? safeDueDay(body.dueDay) ?? null
          : existing.dueDay
        : null,
    mask: body?.mask !== undefined ? (body.mask ? String(body.mask).slice(-4) : null) : existing.mask,
  })

  return c.json({ account: serializeAccount(updated ?? existing) })
})

api.delete('/accounts/:id', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized' }, 401)

  const id = Number(c.req.param('id'))
  if (!Number.isFinite(id)) return c.json({ error: 'Invalid account id' }, 400)
  const deleted = await appDb.accounts.deleteWhere({ id, userId: user.id })
  return c.json({ deleted, id })
})

// ─── Subscriptions & Recurring Bills Routes ─────────────────────────────────

api.get('/subscriptions', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized', subscriptions: [] }, 401)

  const subscriptions = await getUserSubscriptions(user.id)
  const active = subscriptions.filter((s) => s.isActive)
  const monthlyTotal = round2(active.reduce((sum, s) => sum + s.monthlyAmount, 0))
  const weeklyTotal = round2(active.reduce((sum, s) => sum + s.weeklyAmount, 0))
  const dueNext7Days = round2(active.filter((s) => s.daysUntilNext <= 7).reduce((sum, s) => sum + s.amount, 0))

  return c.json({
    subscriptions,
    summary: {
      activeCount: active.length,
      monthlyTotal,
      weeklyTotal,
      dueNext7Days,
    },
  })
})

api.post('/subscriptions', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized' }, 401)

  const body = await c.req.json()
  const name = String(body?.name ?? '').trim()
  if (!name) return c.json({ error: 'Name is required' }, 400)

  const billingCycle: BillingCycle =
    body?.billingCycle === 'weekly' || body?.billingCycle === 'yearly' ? body.billingCycle : 'monthly'
  const kind: SubscriptionKind = body?.kind === 'bill' ? 'bill' : 'subscription'
  const nextBillingDate = isIsoDate(body?.nextBillingDate) ? body.nextBillingDate : todayIso()
  const billingDay = safeDueDay(body?.billingDay) ?? parseIsoUtc(nextBillingDate).getUTCDate()

  const created = await appDb.subscriptions.create({
    userId: user.id,
    name,
    amount: String(round2(Math.max(0, safeNumber(body?.amount)))),
    category: String(body?.category ?? (kind === 'bill' ? 'Bills' : 'Subscriptions')).trim() || 'Subscriptions',
    billingDay,
    nextBillingDate,
    billingCycle,
    kind,
    isActive: body?.isActive !== false,
  })

  return c.json({ subscription: serializeSubscription(created) })
})

api.put('/subscriptions/:id', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized' }, 401)

  const id = Number(c.req.param('id'))
  if (!Number.isFinite(id)) return c.json({ error: 'Invalid subscription id' }, 400)
  const existing = await appDb.subscriptions.getOne({ id, userId: user.id })
  if (!existing) return c.json({ error: 'Subscription not found' }, 404)

  const body = await c.req.json()
  const nextBillingDate =
    body?.nextBillingDate && isIsoDate(body.nextBillingDate) ? body.nextBillingDate : existing.nextBillingDate
  const billingCycle: BillingCycle =
    body?.billingCycle === 'weekly' || body?.billingCycle === 'monthly' || body?.billingCycle === 'yearly'
      ? body.billingCycle
      : existing.billingCycle
  const kind: SubscriptionKind =
    body?.kind === 'bill' || body?.kind === 'subscription' ? body.kind : existing.kind
  const billingDay =
    body?.billingDay !== undefined
      ? safeDueDay(body.billingDay) ?? parseIsoUtc(nextBillingDate).getUTCDate()
      : parseIsoUtc(nextBillingDate).getUTCDate()

  const updated = await appDb.subscriptions.update(id, {
    name: body?.name !== undefined ? String(body.name).trim() || existing.name : existing.name,
    amount: body?.amount !== undefined ? String(round2(Math.max(0, safeNumber(body.amount)))) : existing.amount,
    category: body?.category !== undefined ? String(body.category).trim() || existing.category : existing.category,
    billingDay,
    nextBillingDate,
    billingCycle,
    kind,
    isActive: body?.isActive !== undefined ? Boolean(body.isActive) : existing.isActive,
  })

  return c.json({ subscription: serializeSubscription(updated ?? existing) })
})

api.delete('/subscriptions/:id', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized' }, 401)

  const id = Number(c.req.param('id'))
  if (!Number.isFinite(id)) return c.json({ error: 'Invalid subscription id' }, 400)
  const deleted = await appDb.subscriptions.deleteWhere({ id, userId: user.id })
  return c.json({ deleted, id })
})

// ─── Goal Routes ────────────────────────────────────────────────────────────

api.get('/goals', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized', goals: [] }, 401)
  return c.json({ goals: await getUserGoals(user.id) })
})

api.post('/goals', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized' }, 401)

  const body = await c.req.json()
  const name = String(body?.name ?? '').trim()
  if (!name) return c.json({ error: 'Goal name is required' }, 400)

  const accounts = await getUserAccounts(user.id)
  const type: GoalType = body?.type === 'debt_payoff' ? 'debt_payoff' : 'savings'
  const rawScope = String(body?.debtScope ?? 'custom')
  const debtScope: GoalDebtScope =
    type === 'debt_payoff' && (rawScope === 'account' || rawScope === 'all_credit_cards')
      ? rawScope
      : 'custom'

  let linkedAccountId: number | null = null
  let autoTarget = 0
  if (debtScope === 'account') {
    const candidateId = Number(body?.linkedAccountId)
    const owned = accounts.find((a) => a.id === candidateId)
    if (!owned) return c.json({ error: 'Selected card account not found' }, 400)
    linkedAccountId = owned.id
    autoTarget = round2(Math.max(0, owned.balance))
  } else if (debtScope === 'all_credit_cards') {
    autoTarget = round2(
      accounts.filter((a) => a.type === 'credit_card').reduce((sum, a) => sum + Math.max(0, a.balance), 0),
    )
  }

  const enteredTarget = round2(Math.max(0, safeNumber(body?.targetAmount)))
  const targetAmount = debtScope !== 'custom' && enteredTarget <= 0 ? autoTarget : enteredTarget
  const currentAmount =
    debtScope !== 'custom'
      ? round2(Math.max(0, targetAmount - autoTarget))
      : round2(Math.max(0, safeNumber(body?.currentAmount)))

  const hasWeekly = body?.weeklyContribution !== undefined && body?.weeklyContribution !== ''
  const weeklyContribution = hasWeekly
    ? round2(Math.max(0, safeNumber(body?.weeklyContribution)))
    : round2(Math.max(0, safeNumber(body?.monthlyContribution)) / WEEKS_PER_MONTH)
  const monthlyContribution = round2(weeklyContribution * WEEKS_PER_MONTH)
  const deadlineStr = isIsoDate(body?.deadline) ? body.deadline : null
  const status = computeGoalStatus({ targetAmount, currentAmount, weeklyContribution, deadline: deadlineStr })

  const created = await appDb.goals.create({
    userId: user.id,
    name,
    targetAmount: String(targetAmount),
    currentAmount: String(currentAmount),
    weeklyContribution: String(weeklyContribution),
    monthlyContribution: String(monthlyContribution),
    deadline: deadlineStr ? parseIsoUtc(deadlineStr) : null,
    type,
    debtScope,
    linkedAccountId,
    status,
  })

  return c.json({ goal: serializeGoal(created, accounts) })
})

api.put('/goals/:id', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized' }, 401)

  const id = Number(c.req.param('id'))
  if (!Number.isFinite(id)) return c.json({ error: 'Invalid goal id' }, 400)
  const existing = await appDb.goals.getOne({ id, userId: user.id })
  if (!existing) return c.json({ error: 'Goal not found' }, 404)

  const accounts = await getUserAccounts(user.id)
  const body = await c.req.json()
  const type: GoalType = body?.type === 'debt_payoff' || body?.type === 'savings' ? body.type : existing.type
  const rawScope = body?.debtScope !== undefined ? String(body.debtScope) : String(existing.debtScope ?? 'custom')
  const debtScope: GoalDebtScope =
    type === 'debt_payoff' && (rawScope === 'account' || rawScope === 'all_credit_cards')
      ? rawScope
      : 'custom'

  let linkedAccountId: number | null = null
  let currentOwed = 0
  if (debtScope === 'account') {
    const candidateId = body?.linkedAccountId !== undefined ? Number(body.linkedAccountId) : Number(existing.linkedAccountId)
    const owned = accounts.find((a) => a.id === candidateId)
    if (!owned) return c.json({ error: 'Selected card account not found' }, 400)
    linkedAccountId = owned.id
    currentOwed = round2(Math.max(0, owned.balance))
  } else if (debtScope === 'all_credit_cards') {
    currentOwed = round2(
      accounts.filter((a) => a.type === 'credit_card').reduce((sum, a) => sum + Math.max(0, a.balance), 0),
    )
  }

  const rawTarget =
    body?.targetAmount !== undefined ? round2(Math.max(0, safeNumber(body.targetAmount))) : safeNumber(existing.targetAmount)
  const targetAmount = debtScope !== 'custom' && rawTarget <= 0 ? currentOwed : rawTarget
  const currentAmount =
    debtScope !== 'custom'
      ? round2(Math.max(0, targetAmount - currentOwed))
      : body?.currentAmount !== undefined
        ? round2(Math.max(0, safeNumber(body.currentAmount)))
        : safeNumber(existing.currentAmount)

  const existingWeekly = safeNumber(existing.weeklyContribution) || safeNumber(existing.monthlyContribution) / WEEKS_PER_MONTH
  const weeklyContribution =
    body?.weeklyContribution !== undefined
      ? round2(Math.max(0, safeNumber(body.weeklyContribution)))
      : body?.monthlyContribution !== undefined
        ? round2(Math.max(0, safeNumber(body.monthlyContribution)) / WEEKS_PER_MONTH)
        : round2(existingWeekly)
  const monthlyContribution = round2(weeklyContribution * WEEKS_PER_MONTH)
  const deadlineStr =
    body?.deadline !== undefined
      ? isIsoDate(body.deadline)
        ? body.deadline
        : null
      : existing.deadline
        ? formatDateIso(new Date(existing.deadline))
        : null
  const status = computeGoalStatus({ targetAmount, currentAmount, weeklyContribution, deadline: deadlineStr })

  const updated = await appDb.goals.update(id, {
    name: body?.name !== undefined ? String(body.name).trim() || existing.name : existing.name,
    targetAmount: String(targetAmount),
    currentAmount: String(currentAmount),
    weeklyContribution: String(weeklyContribution),
    monthlyContribution: String(monthlyContribution),
    deadline: deadlineStr ? parseIsoUtc(deadlineStr) : null,
    type,
    debtScope,
    linkedAccountId,
    status,
  })

  return c.json({ goal: serializeGoal(updated ?? existing, accounts) })
})

api.delete('/goals/:id', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized' }, 401)

  const id = Number(c.req.param('id'))
  if (!Number.isFinite(id)) return c.json({ error: 'Invalid goal id' }, 400)
  const deleted = await appDb.goals.deleteWhere({ id, userId: user.id })
  return c.json({ deleted, id })
})

// ─── Weekly Check-Ins Routes ────────────────────────────────────────────────

api.get('/checkins', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized', checkins: [] }, 401)

  const checkins = await getUserCheckins(user.id)
  const enriched = checkins.map((entry, idx) => {
    const previous = checkins[idx + 1] ?? null
    return {
      ...entry,
      comparison: previous ? compareCheckins(entry, previous) : null,
    }
  })

  return c.json({ checkins: enriched })
})

api.get('/checkins/latest', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized' }, 401)

  const [checkins, paySettings, accounts, goals, subscriptions] = await Promise.all([
    getUserCheckins(user.id),
    getUserPaySettings(user.id),
    getUserAccounts(user.id),
    getUserGoals(user.id),
    getUserSubscriptions(user.id),
  ])

  const latest = checkins[0] ?? null
  const previous = checkins[1] ?? null
  const comparison = latest && previous ? compareCheckins(latest, previous) : null
  const currentWeekStart = getWeekStartIso(todayIso())
  const schedule = computeCheckinSchedule(paySettings.checkinDay, latest?.checkinDate ?? null)
  const hasCurrentWeekCheckin = schedule.completedThisCycle
  const daysSinceLastCheckin = latest ? diffDays(latest.checkinDate, todayIso()) : null

  return c.json({
    latest,
    previous,
    comparison,
    currentWeekStart,
    hasCurrentWeekCheckin,
    schedule,
    daysSinceLastCheckin,
    checkinCount: checkins.length,
    paySettings,
    accounts,
    goals,
    subscriptions,
  })
})

api.post('/checkins', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized' }, 401)

  const body = await c.req.json()
  const checkinDate = isIsoDate(body?.checkinDate) ? body.checkinDate : todayIso()
  const weekStart = getWeekStartIso(checkinDate)
  const payFrequency: PayFrequency = body?.payFrequency === 'biweekly' ? 'biweekly' : 'weekly'
  const payAmount = round2(Math.max(0, safeNumber(body?.payAmount)))
  const gotPaidThisWeek = body?.gotPaidThisWeek !== undefined ? Boolean(body.gotPaidThisWeek) : true
  const weeklyPayEquivalent = computeWeeklyPayEquivalent(payAmount, payFrequency)
  const notes = typeof body?.notes === 'string' && body.notes.trim() ? body.notes.trim() : null

  const checkinDay = body?.checkinDay !== undefined ? safeCheckinDay(body.checkinDay, 0) : undefined

  // Save pay & check-in schedule settings
  await upsertUserPaySettings(user.id, {
    payAmount,
    payFrequency,
    checkinDay,
  })

  const snapshotItems: Array<{
    itemType: CheckinItemType
    refId: number | null
    label: string
    amount: number
    meta: Record<string, any>
  }> = []

  // Bank accounts
  const bankInputs = Array.isArray(body?.bankAccounts) ? body.bankAccounts : []
  let totalBankBalance = 0
  for (const input of bankInputs) {
    const label = String(input?.name ?? '').trim()
    if (!label) continue
    const amount = round2(safeNumber(input?.balance))
    const type: AccountType = input?.type === 'savings' ? 'savings' : 'checking'
    const institution = String(input?.institution ?? '').trim() || 'Bank'
    const mask = input?.mask ? String(input.mask).slice(-4) : null
    let refId: number | null = Number.isFinite(Number(input?.id)) && Number(input?.id) > 0 ? Number(input.id) : null

    if (refId) {
      const existing = await appDb.accounts.getOne({ id: refId, userId: user.id })
      if (existing) {
        await appDb.accounts.update(refId, {
          name: label,
          institution,
          type,
          balance: String(amount),
          mask,
        })
      } else {
        refId = null
      }
    }
    if (!refId) {
      const created = await appDb.accounts.create({
        userId: user.id,
        name: label,
        institution,
        type,
        balance: String(amount),
        mask,
      })
      refId = created.id
    }

    totalBankBalance += amount
    snapshotItems.push({
      itemType: 'bank_account',
      refId,
      label,
      amount,
      meta: { type, institution, mask },
    })
  }
  totalBankBalance = round2(totalBankBalance)

  // Debts
  const debtInputs = Array.isArray(body?.debts) ? body.debts : []
  let totalDebt = 0
  for (const input of debtInputs) {
    const label = String(input?.name ?? '').trim()
    if (!label) continue
    const amount = round2(Math.abs(safeNumber(input?.balance)))
    const type: AccountType = input?.type === 'loan' ? 'loan' : 'credit_card'
    const institution = String(input?.institution ?? '').trim() || 'Lender'
    const maxLimit = safeNumber(input?.maxLimit)
    const dueDay = safeDueDay(input?.dueDay) ?? null
    const mask = input?.mask ? String(input.mask).slice(-4) : null
    let refId: number | null = Number.isFinite(Number(input?.id)) && Number(input?.id) > 0 ? Number(input.id) : null

    if (refId) {
      const existing = await appDb.accounts.getOne({ id: refId, userId: user.id })
      if (existing) {
        await appDb.accounts.update(refId, {
          name: label,
          institution,
          type,
          balance: String(amount),
          creditLimit: type === 'credit_card' && maxLimit > 0 ? String(round2(maxLimit)) : existing.creditLimit,
          dueDay: type === 'credit_card' ? (dueDay ?? existing.dueDay) : null,
          mask: mask ?? existing.mask,
        })
      } else {
        refId = null
      }
    }
    if (!refId) {
      const created = await appDb.accounts.create({
        userId: user.id,
        name: label,
        institution,
        type,
        balance: String(amount),
        creditLimit: type === 'credit_card' && maxLimit > 0 ? String(round2(maxLimit)) : null,
        dueDay: type === 'credit_card' ? dueDay : null,
        mask,
      })
      refId = created.id
    }

    totalDebt += amount
    snapshotItems.push({
      itemType: 'debt',
      refId,
      label,
      amount,
      meta: { type, institution, maxLimit: maxLimit > 0 ? round2(maxLimit) : undefined, dueDay: dueDay ?? undefined },
    })
  }
  totalDebt = round2(totalDebt)

  // Refresh accounts so linked debt_payoff goals read freshly updated card balances
  const freshAccounts = await getUserAccounts(user.id)

  // Savings / payoff goals
  const goalInputs = Array.isArray(body?.goals) ? body.goals : []
  let totalSavingsGoalsCurrent = 0
  let totalSavingsGoalsTarget = 0
  for (const input of goalInputs) {
    const label = String(input?.name ?? '').trim()
    if (!label) continue
    const type: GoalType = input?.type === 'debt_payoff' ? 'debt_payoff' : 'savings'
    const rawScope = String(input?.debtScope ?? 'custom')
    const debtScope: GoalDebtScope =
      type === 'debt_payoff' && (rawScope === 'account' || rawScope === 'all_credit_cards')
        ? rawScope
        : 'custom'
    const linkedAccountId =
      debtScope === 'account' && Number.isFinite(Number(input?.linkedAccountId))
        ? Number(input.linkedAccountId)
        : null

    let targetAmount = round2(Math.max(0, safeNumber(input?.targetAmount)))
    let currentAmount = round2(Math.max(0, safeNumber(input?.currentAmount)))

    if (debtScope === 'account' && linkedAccountId) {
      const card = freshAccounts.find((a) => a.id === linkedAccountId)
      const owed = card ? round2(Math.max(0, card.balance)) : 0
      if (targetAmount <= 0) targetAmount = owed
      currentAmount = round2(Math.max(0, targetAmount - owed))
    } else if (debtScope === 'all_credit_cards') {
      const owed = round2(
        freshAccounts.filter((a) => a.type === 'credit_card').reduce((s, a) => s + Math.max(0, a.balance), 0),
      )
      if (targetAmount <= 0) targetAmount = owed
      currentAmount = round2(Math.max(0, targetAmount - owed))
    }

    const weeklyContribution = round2(Math.max(0, safeNumber(input?.weeklyContribution)))
    const monthlyContribution = round2(weeklyContribution * WEEKS_PER_MONTH)
    const deadlineStr = isIsoDate(input?.deadline) ? input.deadline : null
    const status = computeGoalStatus({ targetAmount, currentAmount, weeklyContribution, deadline: deadlineStr })
    let refId: number | null = Number.isFinite(Number(input?.id)) && Number(input?.id) > 0 ? Number(input.id) : null

    if (refId) {
      const existing = await appDb.goals.getOne({ id: refId, userId: user.id })
      if (existing) {
        await appDb.goals.update(refId, {
          name: label,
          type,
          debtScope,
          linkedAccountId,
          targetAmount: String(targetAmount),
          currentAmount: String(currentAmount),
          weeklyContribution: String(weeklyContribution),
          monthlyContribution: String(monthlyContribution),
          deadline: deadlineStr ? parseIsoUtc(deadlineStr) : existing.deadline,
          status,
        })
      } else {
        refId = null
      }
    }
    if (!refId) {
      const created = await appDb.goals.create({
        userId: user.id,
        name: label,
        type,
        debtScope,
        linkedAccountId,
        targetAmount: String(targetAmount),
        currentAmount: String(currentAmount),
        weeklyContribution: String(weeklyContribution),
        monthlyContribution: String(monthlyContribution),
        deadline: deadlineStr ? parseIsoUtc(deadlineStr) : null,
        status,
      })
      refId = created.id
    }

    if (type === 'savings') {
      totalSavingsGoalsCurrent += currentAmount
      totalSavingsGoalsTarget += targetAmount
    }
    snapshotItems.push({
      itemType: 'goal',
      refId,
      label,
      amount: currentAmount,
      meta: { type, debtScope, linkedAccountId, targetAmount, weeklyContribution, deadline: deadlineStr },
    })
  }
  totalSavingsGoalsCurrent = round2(totalSavingsGoalsCurrent)
  totalSavingsGoalsTarget = round2(totalSavingsGoalsTarget)

  // Subscriptions & Bills — checked off as paid during this check-in (no editing list required)
  const paidSubsInput = Array.isArray(body?.paidSubscriptions) ? body.paidSubscriptions : []
  const paidMap = new Map<number, { paidAmount: number; deductFromBalance: boolean }>()
  for (const p of paidSubsInput) {
    const sid = Number(p?.id)
    if (!Number.isFinite(sid) || sid <= 0) continue
    paidMap.set(sid, {
      paidAmount: round2(Math.max(0, safeNumber(p?.paidAmount))),
      deductFromBalance: Boolean(p?.deductFromBalance),
    })
  }

  let bankDeduction = 0
  const allUserSubs = await appDb.subscriptions.get({ userId: user.id })
  let totalSubscriptionsMonthly = 0
  let totalSubscriptionsWeekly = 0

  for (const subRow of allUserSubs) {
    const sub = serializeSubscription(subRow)
    if (sub.isActive) {
      totalSubscriptionsMonthly += sub.monthlyAmount
      totalSubscriptionsWeekly += sub.weeklyAmount
    }

    const paidInfo = paidMap.get(sub.id)
    if (paidInfo) {
      if (paidInfo.deductFromBalance) {
        bankDeduction += paidInfo.paidAmount
      }
      // Advance billing date by one cycle when marked paid during check-in
      if (diffDays(checkinDate, sub.nextBillingDate) <= 14) {
        const nextDate = advanceDateByCycle(sub.nextBillingDate, sub.billingCycle)
        await appDb.subscriptions.update(sub.id, {
          nextBillingDate: nextDate,
          billingDay: parseIsoUtc(nextDate).getUTCDate(),
        })
      }
      snapshotItems.push({
        itemType: 'subscription',
        refId: sub.id,
        label: sub.name,
        amount: paidInfo.paidAmount,
        meta: {
          paid: true,
          expectedAmount: sub.amount,
          dueDate: sub.nextBillingDate,
          billingCycle: sub.billingCycle,
          kind: sub.kind,
          deductedFromBalance: paidInfo.deductFromBalance,
        },
      })
    } else if (sub.isActive) {
      snapshotItems.push({
        itemType: 'subscription',
        refId: sub.id,
        label: sub.name,
        amount: sub.amount,
        meta: {
          paid: false,
          dueDate: sub.nextBillingDate,
          billingCycle: sub.billingCycle,
          kind: sub.kind,
        },
      })
    }
  }

  totalSubscriptionsMonthly = round2(totalSubscriptionsMonthly)
  totalSubscriptionsWeekly = round2(totalSubscriptionsWeekly)

  if (bankDeduction > 0) {
    totalBankBalance = round2(totalBankBalance - bankDeduction)
  }

  const netWorth = round2(totalBankBalance - totalDebt)

  // Save the weekly check-in snapshot
  const checkinRow = await appDb.weeklyCheckins.create({
    userId: user.id,
    weekStart,
    checkinDate,
    payAmount: String(payAmount),
    payFrequency,
    gotPaidThisWeek,
    weeklyPayEquivalent: String(weeklyPayEquivalent),
    totalBankBalance: String(totalBankBalance),
    totalDebt: String(totalDebt),
    totalSavingsGoalsCurrent: String(totalSavingsGoalsCurrent),
    totalSavingsGoalsTarget: String(totalSavingsGoalsTarget),
    totalSubscriptionsMonthly: String(totalSubscriptionsMonthly),
    totalSubscriptionsWeekly: String(totalSubscriptionsWeekly),
    netWorth: String(netWorth),
    notes,
  })

  for (const item of snapshotItems) {
    await appDb.weeklyCheckinItems.create({
      checkinId: checkinRow.id,
      userId: user.id,
      itemType: item.itemType,
      refId: item.refId,
      label: item.label,
      amount: String(item.amount),
      metaJson: JSON.stringify(item.meta),
    })
  }

  const allCheckins = await getUserCheckins(user.id)
  const savedIdx = allCheckins.findIndex((x) => x.id === checkinRow.id)
  const saved = allCheckins[savedIdx]!
  const previous = savedIdx >= 0 ? (allCheckins[savedIdx + 1] ?? null) : null
  const comparison = previous ? compareCheckins(saved, previous) : null

  return c.json({ checkin: saved, previous, comparison })
})

api.delete('/checkins/:id', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized' }, 401)

  const id = Number(c.req.param('id'))
  if (!Number.isFinite(id)) return c.json({ error: 'Invalid check-in id' }, 400)
  await appDb.weeklyCheckinItems.deleteWhere({ checkinId: id, userId: user.id })
  const deleted = await appDb.weeklyCheckins.deleteWhere({ id, userId: user.id })
  return c.json({ deleted, id })
})

// ─── Transaction Routes (Optional Manual Expense Log) ───────────────────────

api.get('/transactions', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized', transactions: [], total: 0 }, 401)

  const month = c.req.query('month')
  const category = c.req.query('category')
  const limit = Number(c.req.query('limit') ?? '200')
  const offset = Number(c.req.query('offset') ?? '0')

  const all = await getUserTransactions(user.id)
  const filtered = all
    .filter((tx) => (month ? tx.date.startsWith(month) : true))
    .filter((tx) => (category ? tx.category === category : true))

  return c.json({
    transactions: filtered.slice(offset, offset + Math.max(limit, 1)),
    total: filtered.length,
  })
})

api.post('/transactions', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized' }, 401)

  const body = await c.req.json()
  const amount = round2(safeNumber(body?.amount))
  const dateStr = isIsoDate(body?.date) ? body.date : todayIso()
  const rawAccountId = Number(body?.accountId)
  let accountId: number | null = null
  if (Number.isFinite(rawAccountId) && rawAccountId > 0) {
    const owned = await appDb.accounts.getOne({ id: rawAccountId, userId: user.id })
    if (owned) accountId = owned.id
  }

  const created = await appDb.transactions.create({
    userId: user.id,
    accountId,
    description: String(body?.description ?? 'Transaction').trim() || 'Transaction',
    amount: String(amount),
    category: String(body?.category ?? 'Other').trim() || 'Other',
    date: parseIsoUtc(dateStr),
    isLargeExpense: amount < 0 && Math.abs(amount) >= 300,
  })

  return c.json({ transaction: serializeTransaction(created) })
})

api.delete('/transactions/:id', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized' }, 401)

  const id = Number(c.req.param('id'))
  if (!Number.isFinite(id)) return c.json({ error: 'Invalid transaction id' }, 400)
  const deleted = await appDb.transactions.deleteWhere({ id, userId: user.id })
  return c.json({ deleted, id })
})

// ─── Overview / History / Insights / Planner Routes ─────────────────────────

api.get('/overview', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized' }, 401)

  const [accounts, goals, subscriptions, checkins, paySettings] = await Promise.all([
    getUserAccounts(user.id),
    getUserGoals(user.id),
    getUserSubscriptions(user.id),
    getUserCheckins(user.id),
    getUserPaySettings(user.id),
  ])

  const totalAssets = round2(accounts.filter((a) => !isDebtType(a.type)).reduce((s, a) => s + a.balance, 0))
  const totalDebt = round2(accounts.filter((a) => isDebtType(a.type)).reduce((s, a) => s + a.balance, 0))
  const netWorth = round2(totalAssets - totalDebt)

  const activeSubs = subscriptions.filter((s) => s.isActive)
  const monthlySubscriptions = round2(activeSubs.reduce((s, x) => s + x.monthlyAmount, 0))
  const weeklySubscriptions = round2(activeSubs.reduce((s, x) => s + x.weeklyAmount, 0))
  const upcomingSubscriptions = activeSubs.filter((s) => s.daysUntilNext <= 14).slice(0, 6)

  const savingsGoals = goals.filter((g) => g.type === 'savings')
  const totalGoalsCurrent = round2(savingsGoals.reduce((s, g) => s + g.currentAmount, 0))
  const totalGoalsTarget = round2(savingsGoals.reduce((s, g) => s + g.targetAmount, 0))

  const latest = checkins[0] ?? null
  const previous = checkins[1] ?? null
  const comparison = latest && previous ? compareCheckins(latest, previous) : null
  const currentWeekStart = getWeekStartIso(todayIso())
  const schedule = computeCheckinSchedule(paySettings.checkinDay, latest?.checkinDate ?? null)
  const hasCurrentWeekCheckin = schedule.completedThisCycle
  const daysSinceLastCheckin = latest ? diffDays(latest.checkinDate, todayIso()) : null

  return c.json({
    totalAssets,
    totalDebt,
    netWorth,
    paySettings,
    monthlySubscriptions,
    weeklySubscriptions,
    upcomingSubscriptions,
    totalGoalsCurrent,
    totalGoalsTarget,
    goalsCount: goals.length,
    accountsCount: accounts.length,
    checkinCount: checkins.length,
    currentWeekStart,
    hasCurrentWeekCheckin,
    schedule,
    daysSinceLastCheckin,
    latestCheckin: latest,
    previousCheckin: previous,
    comparison,
  })
})

api.get('/overview/history', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized', history: [] }, 401)

  const limit = Number(c.req.query('limit') ?? '12')
  const checkins = await getUserCheckins(user.id)
  const chronological = [...checkins].reverse().slice(-Math.max(1, limit))

  return c.json({
    history: chronological.map((entry) => ({
      id: entry.id,
      weekStart: entry.weekStart,
      checkinDate: entry.checkinDate,
      bankBalance: entry.totalBankBalance,
      debt: entry.totalDebt,
      netWorth: entry.netWorth,
      payAmount: entry.payAmount,
      weeklyPay: entry.weeklyPayEquivalent,
      subscriptionsWeekly: entry.totalSubscriptionsWeekly,
      goalsCurrent: entry.totalSavingsGoalsCurrent,
    })),
  })
})

api.get('/insights', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized', insights: [] }, 401)

  const [accounts, goals, subscriptions, checkins, paySettings, ackRows] = await Promise.all([
    getUserAccounts(user.id),
    getUserGoals(user.id),
    getUserSubscriptions(user.id),
    getUserCheckins(user.id),
    getUserPaySettings(user.id),
    appDb.insightAcknowledgments.get({ userId: user.id }),
  ])

  const ackMap = new Map<string, InsightAckStatus>()
  for (const row of ackRows) {
    ackMap.set(String(row.insightKey), row.status as InsightAckStatus)
  }

  const rawInsights = buildInsights({ accounts, goals, subscriptions, checkins, paySettings })
  const insights: AppInsight[] = rawInsights.map((ins) => {
    const canDismiss = isDismissibleInsight(ins)
    const savedStatus = ackMap.get(ins.id) ?? 'active'
    return {
      ...ins,
      canDismiss,
      // Urgent / non-dismissible insights can never stay hidden as dismissed
      status: !canDismiss && savedStatus === 'dismissed' ? 'acknowledged' : savedStatus,
    }
  })

  const health = computeHealthScore({ accounts, goals, subscriptions, checkins, paySettings })

  return c.json({
    insights,
    health,
    summary: {
      total: insights.length,
      active: insights.filter((i) => i.status === 'active').length,
      acknowledged: insights.filter((i) => i.status === 'acknowledged').length,
      dismissed: insights.filter((i) => i.status === 'dismissed').length,
      alerts: insights.filter((i) => i.status === 'active' && i.type === 'alert').length,
      locked: insights.filter((i) => !i.canDismiss).length,
    },
  })
})

api.post('/insights/:key/status', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized' }, 401)

  const insightKey = decodeURIComponent(c.req.param('key'))
  const body = await c.req.json()
  const requested: InsightAckStatus =
    body?.status === 'dismissed' || body?.status === 'active' ? body.status : 'acknowledged'

  // Check if this insight is allowed to be cleared/dismissed
  const [accounts, goals, subscriptions, checkins, paySettings] = await Promise.all([
    getUserAccounts(user.id),
    getUserGoals(user.id),
    getUserSubscriptions(user.id),
    getUserCheckins(user.id),
    getUserPaySettings(user.id),
  ])
  const match = buildInsights({ accounts, goals, subscriptions, checkins, paySettings }).find(
    (i) => i.id === insightKey,
  )
  const canDismiss = match ? isDismissibleInsight(match) : !insightKey.startsWith('ins-high-util-')
  const status: InsightAckStatus = requested === 'dismissed' && !canDismiss ? 'acknowledged' : requested

  const existing = await appDb.insightAcknowledgments.getOne({ userId: user.id, insightKey })
  if (status === 'active') {
    if (existing) await appDb.insightAcknowledgments.delete(existing.id)
  } else if (existing) {
    await appDb.insightAcknowledgments.update(existing.id, { status })
  } else {
    await appDb.insightAcknowledgments.create({ userId: user.id, insightKey, status })
  }

  return c.json({ ok: true, id: insightKey, status, canDismiss })
})

api.post('/insights/acknowledge-all', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized' }, 401)

  const body = await c.req.json().catch(() => ({}))
  const keys = Array.isArray(body?.keys) ? body.keys.map(String) : []
  const requested: InsightAckStatus = body?.status === 'dismissed' ? 'dismissed' : 'acknowledged'

  const [accounts, goals, subscriptions, checkins, paySettings] = await Promise.all([
    getUserAccounts(user.id),
    getUserGoals(user.id),
    getUserSubscriptions(user.id),
    getUserCheckins(user.id),
    getUserPaySettings(user.id),
  ])
  const currentMap = new Map(
    buildInsights({ accounts, goals, subscriptions, checkins, paySettings }).map((i) => [i.id, i]),
  )

  for (const insightKey of keys) {
    const match = currentMap.get(insightKey)
    const canDismiss = match ? isDismissibleInsight(match) : !insightKey.startsWith('ins-high-util-')
    const status: InsightAckStatus = requested === 'dismissed' && !canDismiss ? 'acknowledged' : requested
    const existing = await appDb.insightAcknowledgments.getOne({ userId: user.id, insightKey })
    if (existing) {
      await appDb.insightAcknowledgments.update(existing.id, { status })
    } else {
      await appDb.insightAcknowledgments.create({ userId: user.id, insightKey, status })
    }
  }

  return c.json({ ok: true, count: keys.length })
})

api.get('/planner/recommendation', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized' }, 401)

  const [accounts, goals, subscriptions, paySettings] = await Promise.all([
    getUserAccounts(user.id),
    getUserGoals(user.id),
    getUserSubscriptions(user.id),
    getUserPaySettings(user.id),
  ])

  const overrideRaw = c.req.query('bankBalance')
  const bankBalanceOverride = overrideRaw !== undefined && overrideRaw !== '' ? safeNumber(overrideRaw) : undefined

  return c.json(
    computeWeeklyPlanFromData({
      accounts,
      goals,
      subscriptions,
      paySettings,
      bankBalanceOverride,
    }),
  )
})

export default api
