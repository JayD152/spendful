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

async function getUserPaySettings(userId: number): Promise<AppPaySettings> {
  const row = await appDb.paySettings.getOne({ userId })
  const payAmount = row ? round2(safeNumber(row.payAmount)) : 0
  const payFrequency: PayFrequency = row?.payFrequency === 'biweekly' ? 'biweekly' : 'weekly'
  return {
    payAmount,
    payFrequency,
    weeklyPayEquivalent: computeWeeklyPayEquivalent(payAmount, payFrequency),
    nextPayDate: row?.nextPayDate ?? null,
  }
}

async function upsertUserPaySettings(
  userId: number,
  input: { payAmount: number; payFrequency: PayFrequency; nextPayDate?: string | null },
): Promise<AppPaySettings> {
  const existing = await appDb.paySettings.getOne({ userId })
  const cleanAmount = round2(Math.max(0, input.payAmount))
  const nextPayDate = input.nextPayDate && isIsoDate(input.nextPayDate) ? input.nextPayDate : null
  if (existing) {
    await appDb.paySettings.update(existing.id, {
      payAmount: String(cleanAmount),
      payFrequency: input.payFrequency,
      nextPayDate: input.nextPayDate === undefined ? existing.nextPayDate : nextPayDate,
    })
  } else {
    await appDb.paySettings.create({
      userId,
      payAmount: String(cleanAmount),
      payFrequency: input.payFrequency,
      nextPayDate,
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

function buildInsights(input: {
  accounts: AppAccount[]
  goals: AppGoal[]
  subscriptions: AppSubscription[]
  checkins: CheckinDTO[]
  paySettings: AppPaySettings
}): Array<{ id: string; type: 'alert' | 'warning' | 'success' | 'info'; title: string; description: string }> {
  const insights: Array<{ id: string; type: 'alert' | 'warning' | 'success' | 'info'; title: string; description: string }> = []
  const currentWeek = getWeekStartIso(todayIso())
  const latest = input.checkins[0] ?? null
  const previous = input.checkins[1] ?? null
  const comparison = latest && previous ? compareCheckins(latest, previous) : null

  if (!latest) {
    insights.push({
      id: 'ins-first-checkin',
      type: 'info',
      title: 'Start your first weekly check-in',
      description: 'Log your pay, bank balances, debt, goals, and subscriptions to unlock automatic week-over-week comparisons.',
    })
  } else if (latest.weekStart < currentWeek) {
    const daysAgo = diffDays(latest.checkinDate, todayIso())
    insights.push({
      id: 'ins-checkin-due',
      type: 'warning',
      title: 'Weekly check-in is due',
      description: `Your last entry was ${daysAgo} day${daysAgo === 1 ? '' : 's'} ago (${latest.checkinDate}). Update this week’s numbers to compare your progress.`,
    })
  }

  if (comparison) {
    if (comparison.netWorthDelta > 0) {
      insights.push({
        id: 'ins-nw-up',
        type: 'success',
        title: `Net worth grew $${comparison.netWorthDelta.toFixed(2)}`,
        description: `Compared to your check-in on ${comparison.previousCheckinDate}, your net worth moved from $${previous!.netWorth.toFixed(2)} to $${latest!.netWorth.toFixed(2)}.`,
      })
    } else if (comparison.netWorthDelta < 0) {
      insights.push({
        id: 'ins-nw-down',
        type: 'warning',
        title: `Net worth dropped $${Math.abs(comparison.netWorthDelta).toFixed(2)}`,
        description: `Your net worth went from $${previous!.netWorth.toFixed(2)} to $${latest!.netWorth.toFixed(2)} since ${comparison.previousCheckinDate}.`,
      })
    }

    if (comparison.debtDelta < 0) {
      insights.push({
        id: 'ins-debt-down',
        type: 'success',
        title: `Debt paid down by $${Math.abs(comparison.debtDelta).toFixed(2)}`,
        description: `Great momentum — total debt decreased from $${previous!.totalDebt.toFixed(2)} to $${latest!.totalDebt.toFixed(2)}.`,
      })
    } else if (comparison.debtDelta > 0) {
      insights.push({
        id: 'ins-debt-up',
        type: 'alert',
        title: `Debt increased by $${comparison.debtDelta.toFixed(2)}`,
        description: `Total debt rose from $${previous!.totalDebt.toFixed(2)} to $${latest!.totalDebt.toFixed(2)} compared to last check-in.`,
      })
    }

    if (comparison.impliedSpending > input.paySettings.weeklyPayEquivalent && input.paySettings.weeklyPayEquivalent > 0) {
      insights.push({
        id: 'ins-overspend',
        type: 'alert',
        title: 'Estimated spending exceeded weekly pay pace',
        description: `Implied spending was $${comparison.impliedSpending.toFixed(2)} compared to your $${input.paySettings.weeklyPayEquivalent.toFixed(2)}/wk pay pace.`,
      })
    }
  }

  const upcomingSoon = input.subscriptions.filter((s) => s.isActive && s.daysUntilNext <= 7)
  if (upcomingSoon.length > 0) {
    const sumSoon = round2(upcomingSoon.reduce((s, x) => s + x.amount, 0))
    const names = upcomingSoon.slice(0, 3).map((s) => s.name).join(', ')
    insights.push({
      id: 'ins-subs-upcoming',
      type: 'info',
      title: `${upcomingSoon.length} recurring charge${upcomingSoon.length === 1 ? '' : 's'} due within 7 days`,
      description: `${names}${upcomingSoon.length > 3 ? ` +${upcomingSoon.length - 3} more` : ''} totaling $${sumSoon.toFixed(2)} coming up soon.`,
    })
  }

  const highUtilCard = input.accounts
    .filter((a) => a.type === 'credit_card' && a.maxLimit && a.maxLimit > 0)
    .map((a) => ({ account: a, util: (a.balance / (a.maxLimit ?? 1)) * 100 }))
    .sort((a, b) => b.util - a.util)[0]
  if (highUtilCard && highUtilCard.util >= 30) {
    insights.push({
      id: 'ins-high-util',
      type: 'warning',
      title: `High utilization on ${highUtilCard.account.name}`,
      description: `${highUtilCard.util.toFixed(1)}% of your $${highUtilCard.account.maxLimit?.toFixed(2)} credit limit is used. Keeping it under 30% helps lower interest and protect credit.`,
    })
  }

  const behindGoal = input.goals.find((g) => g.status === 'behind')
  if (behindGoal) {
    insights.push({
      id: 'ins-goal-behind',
      type: 'warning',
      title: `Goal behind schedule: ${behindGoal.name}`,
      description: `At $${behindGoal.weeklyContribution.toFixed(2)}/week, you may miss your target date of ${behindGoal.deadline ?? 'soon'}.`,
    })
  }

  return insights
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

  const paySettings = await upsertUserPaySettings(user.id, { payAmount, payFrequency, nextPayDate })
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
  const hasCurrentWeekCheckin = latest ? latest.weekStart === currentWeekStart : false
  const daysSinceLastCheckin = latest ? diffDays(latest.checkinDate, todayIso()) : null

  return c.json({
    latest,
    previous,
    comparison,
    currentWeekStart,
    hasCurrentWeekCheckin,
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

  // Save pay settings
  await upsertUserPaySettings(user.id, {
    payAmount,
    payFrequency,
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
  const hasCurrentWeekCheckin = latest ? latest.weekStart === currentWeekStart : false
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

  const [accounts, goals, subscriptions, checkins, paySettings] = await Promise.all([
    getUserAccounts(user.id),
    getUserGoals(user.id),
    getUserSubscriptions(user.id),
    getUserCheckins(user.id),
    getUserPaySettings(user.id),
  ])

  return c.json({
    insights: buildInsights({ accounts, goals, subscriptions, checkins, paySettings }),
  })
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
