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

type StoredTellerConnection = {
  id?: number
  accessToken: string
  enrollment: unknown
}

const TELLER_BASE_URL = 'https://api.teller.io'
const GOOGLE_AUTH_BASE = 'https://accounts.google.com/o/oauth2/v2/auth'
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token'
const GOOGLE_USERINFO_URL = 'https://www.googleapis.com/oauth2/v2/userinfo'
const SESSION_COOKIE_NAME = 'spendful_session'
const OAUTH_STATE_COOKIE_NAME = 'spendful_oauth_state'
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7
const MAX_TELLER_CONNECTIONS_PER_USER = 5
const TELLER_ACCOUNTS_TTL_MS = 30_000
const TELLER_TRANSACTIONS_TTL_MS = 20_000
const TELLER_RATE_LIMIT_FALLBACK_MS = 30_000

function getTellerEnvConfig() {
  const environment = process.env.TELLER_ENV ?? 'sandbox'
  const applicationId = process.env.TELLER_APPLICATION_ID ?? ''
  const certPath = process.env.TELLER_CERT_PATH ?? ''
  const keyPath = process.env.TELLER_KEY_PATH ?? ''
  const mtlsRequired = environment === 'development' || environment === 'production'
  const mtlsConfigured =
    !!certPath &&
    !!keyPath &&
    fs.existsSync(certPath) &&
    fs.existsSync(keyPath)
  const products = (process.env.TELLER_PRODUCTS ?? 'transactions,balance')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)

  return {
    environment,
    applicationId,
    certPath,
    keyPath,
    mtlsRequired,
    mtlsConfigured,
    products,
    configured: !!applicationId,
  }
}

const tellerRateLimitUntilByUser = new Map<number, number>()
const tellerAccountsCacheByUser = new Map<number, CacheEntry<AppAccount[]>>()
const tellerTransactionsCacheByUser = new Map<number, Map<string, CacheEntry<AppTransaction[]>>>()
const tellerAccountTokenByUser = new Map<number, Map<string, string>>()
const tellerInFlight = new Map<string, Promise<unknown>>()

const memoryTellerConnections = new Map<number, StoredTellerConnection[]>()

const manualAccounts: AppAccount[] = []
const manualTransactions: AppTransaction[] = []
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

function monthStartIso(date = new Date()): string {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1)).toISOString().slice(0, 10)
}

function safeNumber(value: unknown): number {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

async function loadTellerConnectionsForUser(userId: number): Promise<StoredTellerConnection[]> {
  try {
    const rows = await appDb.tellerConnections.get({ userId }, { limit: MAX_TELLER_CONNECTIONS_PER_USER + 5 })
    return rows
      .filter((row: any) => !!row?.accessToken)
      .map((row: any) => {
        let enrollment: unknown = null
        if (row.enrollmentJson) {
          try {
            enrollment = JSON.parse(String(row.enrollmentJson))
          } catch {
            enrollment = null
          }
        }

        return {
          id: Number(row.id),
          accessToken: String(row.accessToken),
          enrollment,
        } satisfies StoredTellerConnection
      })
  } catch {
    return memoryTellerConnections.get(userId) ?? []
  }
}

async function upsertTellerConnectionForUser(userId: number, connection: StoredTellerConnection): Promise<void> {
  const enrollmentJson = connection.enrollment ? JSON.stringify(connection.enrollment) : null

  try {
    const existing = await appDb.tellerConnections.get({ userId }, { limit: MAX_TELLER_CONNECTIONS_PER_USER + 5 })
    const duplicate = existing.find((row: any) => String(row.accessToken) === connection.accessToken)

    if (duplicate) {
      await appDb.tellerConnections.update(Number(duplicate.id), {
        enrollmentJson,
      })
      return
    }

    if (existing.length >= MAX_TELLER_CONNECTIONS_PER_USER) {
      throw new Error(`You can link up to ${MAX_TELLER_CONNECTIONS_PER_USER} banks per user.`)
    }

    await appDb.tellerConnections.create({
      userId,
      accessToken: connection.accessToken,
      enrollmentJson,
    })
    return
  } catch (error: any) {
    if (String(error?.message ?? '').includes(`up to ${MAX_TELLER_CONNECTIONS_PER_USER} banks`)) {
      throw error
    }

    const existing = memoryTellerConnections.get(userId) ?? []
    const duplicateIndex = existing.findIndex((row) => row.accessToken === connection.accessToken)

    if (duplicateIndex >= 0) {
      existing[duplicateIndex] = {
        ...existing[duplicateIndex],
        enrollment: connection.enrollment,
      }
      memoryTellerConnections.set(userId, existing)
      return
    }

    if (existing.length >= MAX_TELLER_CONNECTIONS_PER_USER) {
      throw new Error(`You can link up to ${MAX_TELLER_CONNECTIONS_PER_USER} banks per user.`)
    }

    existing.push(connection)
    memoryTellerConnections.set(userId, existing)
  }
}

async function clearTellerConnectionsForUser(userId: number): Promise<void> {
  try {
    await appDb.tellerConnections.deleteWhere({ userId })
  } catch {
    memoryTellerConnections.delete(userId)
  }
}

function clearTellerCachesForUser(userId: number) {
  tellerAccountsCacheByUser.delete(userId)
  tellerTransactionsCacheByUser.delete(userId)
  tellerAccountTokenByUser.delete(userId)
  tellerRateLimitUntilByUser.delete(userId)
  tellerInFlight.clear()
}

function isRateLimitedError(error: any): boolean {
  return Number(error?.status ?? 0) === 429 || String(error?.message ?? '').includes('Teller API 429')
}

function getCacheValue<T>(entry: CacheEntry<T> | null): T | null {
  if (!entry) return null
  return Date.now() <= entry.expiresAt ? entry.value : null
}

function getUserTransactionsCache(userId: number) {
  let map = tellerTransactionsCacheByUser.get(userId)
  if (!map) {
    map = new Map<string, CacheEntry<AppTransaction[]>>()
    tellerTransactionsCacheByUser.set(userId, map)
  }
  return map
}

async function getActiveTellerConnectionsForUser(userId: number): Promise<StoredTellerConnection[]> {
  const connections = await loadTellerConnectionsForUser(userId)
  return connections.filter((connection) => !!connection.accessToken)
}

function getTellerTlsOptions() {
  const cfg = getTellerEnvConfig()
  if (!cfg.mtlsRequired) return null

  if (!cfg.certPath || !cfg.keyPath) {
    throw new Error('Teller mTLS requires TELLER_CERT_PATH and TELLER_KEY_PATH in development/production.')
  }

  if (!fs.existsSync(cfg.certPath) || !fs.existsSync(cfg.keyPath)) {
    throw new Error('Teller mTLS certificate files were not found at configured paths.')
  }

  const BunRuntime = (globalThis as any)?.Bun
  if (BunRuntime?.file) {
    return {
      cert: BunRuntime.file(cfg.certPath),
      key: BunRuntime.file(cfg.keyPath),
    }
  }

  return {
    cert: fs.readFileSync(cfg.certPath, 'utf8'),
    key: fs.readFileSync(cfg.keyPath, 'utf8'),
  }
}

async function tellerGet(
  userId: number,
  accessToken: string,
  path: string,
  params?: Record<string, string | number | undefined>,
) {
  const rateLimitUntil = tellerRateLimitUntilByUser.get(userId) ?? 0
  if (Date.now() < rateLimitUntil) {
    const waitMs = rateLimitUntil - Date.now()
    throw new Error(`Teller API is rate-limited. Retry in ${Math.max(1, Math.ceil(waitMs / 1000))}s.`)
  }

  const query = new URLSearchParams()
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null && `${value}`.length > 0) {
        query.set(key, String(value))
      }
    }
  }

  const url = `${TELLER_BASE_URL}${path}${query.toString().length ? `?${query.toString()}` : ''}`
  const auth = Buffer.from(`${accessToken}:`).toString('base64')
  const tls = getTellerTlsOptions()
  const fetchInit: any = {
    method: 'GET',
    headers: {
      Authorization: `Basic ${auth}`,
      Accept: 'application/json',
    },
  }

  if (tls) fetchInit.tls = tls

  const response = await fetch(url, {
    ...fetchInit,
  })

  if (!response.ok) {
    if (response.status === 429) {
      const retryAfterHeader = response.headers.get('retry-after')
      const retryAfterSec = Number(retryAfterHeader ?? '0')
      const retryAfterMs =
        Number.isFinite(retryAfterSec) && retryAfterSec > 0
          ? retryAfterSec * 1000
          : TELLER_RATE_LIMIT_FALLBACK_MS
      tellerRateLimitUntilByUser.set(userId, Date.now() + retryAfterMs)
    }

    const text = await response.text().catch(() => '')
    const err = new Error(`Teller API ${response.status}: ${text}`) as Error & { status?: number }
    err.status = response.status
    throw err
  }
  return await response.json()
}

async function getTellerAccountsWithBalances(userId: number, connections: StoredTellerConnection[]): Promise<AppAccount[]> {
  if (connections.length === 0) return []

  const cachedAccounts = getCacheValue(tellerAccountsCacheByUser.get(userId) ?? null)
  if (cachedAccounts) return cachedAccounts

  const inFlightKey = `accounts:${userId}`
  const existing = tellerInFlight.get(inFlightKey)
  if (existing) return await existing as AppAccount[]

  const promise = (async () => {
    try {
      const accountTokenMap = new Map<string, string>()

      const byConnection = await Promise.all(
        connections.map(async (connection) => {
          const tellerAccounts = await tellerGet(userId, connection.accessToken, '/accounts')
          if (!Array.isArray(tellerAccounts)) return [] as AppAccount[]

          return await Promise.all(
            tellerAccounts.map(async (account: any) => {
              let ledger = 0
              try {
                const balance = await tellerGet(userId, connection.accessToken, `/accounts/${account.id}/balances`)
                ledger = safeNumber(balance?.ledger ?? balance?.available)
              } catch {
                ledger = 0
              }

              const accountId = String(account.id)
              accountTokenMap.set(accountId, connection.accessToken)

              return {
                id: accountId,
                name: String(account.name ?? 'Connected Account'),
                institution: String(account?.institution?.name ?? account?.institution?.id ?? 'Connected Bank'),
                type: mapAccountType(account),
                balance: ledger,
                mask: String(account.last_four ?? '0000'),
                lastSynced: new Date().toISOString(),
              } satisfies AppAccount
            }),
          )
        }),
      )

      const accounts = byConnection.flat()
      tellerAccountTokenByUser.set(userId, accountTokenMap)

      tellerAccountsCacheByUser.set(userId, {
        value: accounts,
        expiresAt: Date.now() + TELLER_ACCOUNTS_TTL_MS,
      })
      return accounts
    } catch (error) {
      const stale = tellerAccountsCacheByUser.get(userId)?.value
      if (isRateLimitedError(error) && stale?.length) {
        return stale
      }
      throw error
    } finally {
      tellerInFlight.delete(inFlightKey)
    }
  })()

  tellerInFlight.set(inFlightKey, promise)
  return await promise
}

async function resolveAccessTokenForAccount(
  userId: number,
  accountId: string,
  connections: StoredTellerConnection[],
): Promise<string | null> {
  const map = tellerAccountTokenByUser.get(userId)
  if (map?.has(accountId)) {
    return map.get(accountId) ?? null
  }

  for (const connection of connections) {
    try {
      await tellerGet(userId, connection.accessToken, `/accounts/${accountId}`)
      return connection.accessToken
    } catch {
      continue
    }
  }

  return null
}

async function getTellerTransactions(
  userId: number,
  connections: StoredTellerConnection[],
  startDate?: string,
  endDate?: string,
): Promise<AppTransaction[]> {
  if (connections.length === 0) return []
  const transactionsCache = getUserTransactionsCache(userId)
  const txCacheKey = `${startDate ?? ''}|${endDate ?? ''}`
  const cachedTransactions = getCacheValue(transactionsCache.get(txCacheKey) ?? null)
  if (cachedTransactions) return cachedTransactions

  const inFlightKey = `transactions:${userId}:${txCacheKey}`
  const existing = tellerInFlight.get(inFlightKey)
  if (existing) return await existing as AppTransaction[]

  const promise = (async () => {
    try {
      const accounts = await getTellerAccountsWithBalances(userId, connections)
      const accountTokenMap = tellerAccountTokenByUser.get(userId) ?? new Map<string, string>()

      const txByAccount = await Promise.all(
        accounts.map(async (account) => {
          const token = accountTokenMap.get(account.id)
          if (!token) return [] as AppTransaction[]

          const rawTxs = await tellerGet(userId, token, `/accounts/${account.id}/transactions`, {
            start_date: startDate,
            end_date: endDate,
            count: 200,
          })

          if (!Array.isArray(rawTxs)) return [] as AppTransaction[]

          return rawTxs.map((tx: any) => {
            const description =
              String(tx.description ?? tx.details?.counterparty?.name ?? tx.details?.name ?? 'Transaction')
            const amount = safeNumber(tx.amount)
            const date = String(tx.date ?? new Date().toISOString().slice(0, 10))

            return {
              id: String(tx.id ?? `${account.id}-${date}-${description}`),
              date,
              description,
              amount,
              category: categorizeTransaction(description, amount),
              accountId: account.id,
              isLargeExpense: amount < 0 && Math.abs(amount) >= 300,
            } satisfies AppTransaction
          })
        }),
      )

      const transactions = txByAccount.flat()
      transactionsCache.set(txCacheKey, {
        value: transactions,
        expiresAt: Date.now() + TELLER_TRANSACTIONS_TTL_MS,
      })
      return transactions
    } catch (error) {
      const stale = transactionsCache.get(txCacheKey)?.value
      if (isRateLimitedError(error) && stale) return stale
      throw error
    } finally {
      tellerInFlight.delete(inFlightKey)
    }
  })()

  tellerInFlight.set(inFlightKey, promise)
  return await promise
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

// ─── Teller Integration Routes (Placeholders) ───────────────────────────────
// Teller provides direct bank connections with real-time transaction data,
// account balances, identity verification, and more via a simple REST API.
// Docs: https://teller.io/docs

api.get('/teller/config', async (c) => {
  const cfg = getTellerEnvConfig()
  return c.json({
    applicationId: cfg.applicationId,
    environment: cfg.environment,
    products: cfg.products,
    configured: cfg.configured,
    mtlsRequired: cfg.mtlsRequired,
    mtlsConfigured: cfg.mtlsConfigured,
  })
})

api.get('/teller/status', async (c) => {
  const cfg = getTellerEnvConfig()
  const user = await getSessionUser(c)
  const connections = user ? await getActiveTellerConnectionsForUser(user.id) : []
  const rateLimitedUntil = user ? (tellerRateLimitUntilByUser.get(user.id) ?? null) : null

  return c.json({
    connected: connections.length > 0,
    hasEnrollment: connections.some((connection) => !!connection.enrollment),
    linkedBanks: connections.length,
    maxLinkedBanks: MAX_TELLER_CONNECTIONS_PER_USER,
    environment: cfg.environment,
    configured: cfg.configured,
    mtlsRequired: cfg.mtlsRequired,
    mtlsConfigured: cfg.mtlsConfigured,
    rateLimitedUntil,
  })
})

api.post('/teller/enrollment', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized' }, 401)

  const body = await c.req.json()
  const enrollment = body?.enrollment ?? null
  const accessTokenRaw =
    body?.accessToken ??
    body?.access_token ??
    enrollment?.accessToken ??
    enrollment?.access_token ??
    enrollment?.token ??
    ''
  const accessToken = String(accessTokenRaw)

  if (!accessToken) {
    return c.json({ error: 'Missing accessToken' }, 400)
  }

  try {
    await upsertTellerConnectionForUser(user.id, {
      accessToken,
      enrollment,
    })
    clearTellerCachesForUser(user.id)
  } catch (error: any) {
    return c.json({ error: String(error?.message ?? error) }, 400)
  }

  const connections = await getActiveTellerConnectionsForUser(user.id)

  return c.json({
    ok: true,
    connected: true,
    linkedBanks: connections.length,
    maxLinkedBanks: MAX_TELLER_CONNECTIONS_PER_USER,
  })
})

api.get('/teller/accounts', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized' }, 401)

  try {
    const connections = await getActiveTellerConnectionsForUser(user.id)
    if (connections.length === 0) return c.json({ error: 'No Teller account connected' }, 400)

    const accounts = await getTellerAccountsWithBalances(user.id, connections)
    return c.json({ accounts })
  } catch (error: any) {
    return c.json({
      error: 'Failed to fetch Teller accounts',
      detail: String(error?.message ?? error),
    }, 500)
  }
})

api.get('/teller/accounts/:accountId/transactions', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized' }, 401)

  const connections = await getActiveTellerConnectionsForUser(user.id)
  if (connections.length === 0) return c.json({ error: 'No Teller account connected' }, 400)

  const accountId = c.req.param('accountId')
  const startDate = c.req.query('start_date')
  const endDate = c.req.query('end_date')
  try {
    const accessToken = await resolveAccessTokenForAccount(user.id, accountId, connections)
    if (!accessToken) return c.json({ error: 'Account is not linked to this user' }, 404)

    const rawTransactions = await tellerGet(user.id, accessToken, `/accounts/${accountId}/transactions`, {
      start_date: startDate,
      end_date: endDate,
      count: 200,
    })
    return c.json({ transactions: rawTransactions ?? [] })
  } catch (error: any) {
    return c.json({ error: String(error?.message ?? error) }, 500)
  }
})

api.get('/teller/accounts/:accountId/balances', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized' }, 401)

  const connections = await getActiveTellerConnectionsForUser(user.id)
  if (connections.length === 0) return c.json({ error: 'No Teller account connected' }, 400)

  const accountId = c.req.param('accountId')
  try {
    const accessToken = await resolveAccessTokenForAccount(user.id, accountId, connections)
    if (!accessToken) return c.json({ error: 'Account is not linked to this user' }, 404)

    const balances = await tellerGet(user.id, accessToken, `/accounts/${accountId}/balances`)
    return c.json({ balances, accountId })
  } catch (error: any) {
    return c.json({ error: String(error?.message ?? error) }, 500)
  }
})

api.post('/teller/disconnect', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized' }, 401)

  await clearTellerConnectionsForUser(user.id)
  clearTellerCachesForUser(user.id)
  return c.json({ ok: true, connected: false })
})

// ─── Account Routes ─────────────────────────────────────────────────────────

api.get('/accounts', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized', accounts: [] }, 401)

  try {
    const connections = await getActiveTellerConnectionsForUser(user.id)
    const tellerAccounts = connections.length > 0
      ? await getTellerAccountsWithBalances(user.id, connections)
      : []
    return c.json({ accounts: [...tellerAccounts, ...manualAccounts] })
  } catch (error: any) {
    return c.json({ error: String(error?.message ?? error), accounts: [...manualAccounts] }, 200)
  }
})

api.post('/accounts', async (c) => {
  const body = await c.req.json()
  const account: AppAccount = {
    id: `manual-account-${Date.now()}`,
    name: String(body?.name ?? 'Manual Account'),
    institution: String(body?.institution ?? 'Manual'),
    type: body?.type ?? 'checking',
    balance: safeNumber(body?.balance),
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
  return c.json({ account: { id, ...body }, message: 'Account updated' })
})

api.delete('/accounts/:id', async (c) => {
  const id = c.req.param('id')
  const index = manualAccounts.findIndex((account) => account.id === id)
  if (index >= 0) manualAccounts.splice(index, 1)
  return c.json({ deleted: true, id })
})

// ─── Transaction Routes ─────────────────────────────────────────────────────

api.get('/transactions', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized', transactions: [], total: 0 }, 401)

  const month = c.req.query('month')
  const category = c.req.query('category')
  const limit = Number(c.req.query('limit') ?? '100')
  const offset = Number(c.req.query('offset') ?? '0')

  let startDate: string | undefined
  let endDate: string | undefined
  if (month) {
    const d = new Date(`${month}-01T00:00:00.000Z`)
    const monthStart = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1))
    const nextMonth = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))
    startDate = monthStart.toISOString().slice(0, 10)
    endDate = nextMonth.toISOString().slice(0, 10)
  } else {
    startDate = monthStartIso()
  }

  try {
    const connections = await getActiveTellerConnectionsForUser(user.id)
    const tellerTransactions = connections.length > 0
      ? await getTellerTransactions(user.id, connections, startDate, endDate)
      : []
    const merged = [...tellerTransactions, ...manualTransactions]
      .filter((tx) => (category ? tx.category === category : true))
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    const paged = merged.slice(offset, offset + Math.max(limit, 1))
    return c.json({ transactions: paged, total: merged.length })
  } catch (error: any) {
    return c.json({ error: String(error?.message ?? error), transactions: [...manualTransactions], total: manualTransactions.length }, 200)
  }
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
  return c.json({ goals: [], message: 'Fetch from database' })
})

api.post('/goals', async (c) => {
  const body = await c.req.json()
  return c.json({ goal: body, message: 'Goal created' })
})

api.put('/goals/:id', async (c) => {
  const id = c.req.param('id')
  const body = await c.req.json()
  return c.json({ goal: { id, ...body }, message: 'Goal updated' })
})

api.delete('/goals/:id', async (c) => {
  const id = c.req.param('id')
  return c.json({ deleted: true, id })
})

// ─── Insights / Coaching Routes ─────────────────────────────────────────────

api.get('/insights', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized', insights: [] }, 401)

  try {
    const connections = await getActiveTellerConnectionsForUser(user.id)
    const accounts = connections.length > 0
      ? await getTellerAccountsWithBalances(user.id, connections)
      : []
    const transactions = connections.length > 0
      ? await getTellerTransactions(user.id, connections, monthStartIso(), undefined)
      : []
    const overview = computeOverview(accounts, transactions)

    const insights: Array<{ id: string; type: 'alert' | 'warning' | 'success' | 'info'; title: string; description: string }> = []

    const largePurchase = transactions.find((tx) => tx.amount < -300)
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

    const debt = accounts
      .filter((account) => account.type === 'credit_card' || account.type === 'loan')
      .reduce((sum, account) => sum + Math.abs(account.balance), 0)
    if (debt > 0) {
      insights.push({
        id: 'ins-debt',
        type: 'info',
        title: 'Debt Paydown Opportunity',
        description: `You currently carry $${debt.toFixed(2)} in debt. Prioritize highest-interest balances first.`,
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
  } catch {
    return c.json({ insights: [] })
  }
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
  const startDate = month ? `${month}-01` : monthStartIso()

  try {
    const connections = await getActiveTellerConnectionsForUser(user.id)
    const accounts = connections.length > 0
      ? await getTellerAccountsWithBalances(user.id, connections)
      : []
    const transactions = connections.length > 0
      ? await getTellerTransactions(user.id, connections, startDate, undefined)
      : []
    return c.json(computeOverview(accounts, transactions))
  } catch (error: any) {
    return c.json({ error: String(error?.message ?? error), income: 0, spending: 0, savingsRate: 0, netWorth: 0 }, 200)
  }
})

api.get('/overview/history', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized', history: [] }, 401)

  const months = Number(c.req.query('months') ?? '6')
  const monthCount = Number.isFinite(months) && months > 0 ? months : 6

  try {
    const start = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - (monthCount - 1), 1))
    const connections = await getActiveTellerConnectionsForUser(user.id)
    const transactions = connections.length > 0
      ? await getTellerTransactions(user.id, connections, start.toISOString().slice(0, 10), undefined)
      : []

    const history = Array.from({ length: monthCount }).map((_, idx) => {
      const d = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - (monthCount - 1 - idx), 1))
      const monthLabel = d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' })
      const monthKey = d.toISOString().slice(0, 7)
      const monthTransactions = transactions.filter((tx) => tx.date.startsWith(monthKey))
      const income = monthTransactions.filter((tx) => tx.amount > 0).reduce((sum, tx) => sum + tx.amount, 0)
      const spending = monthTransactions.filter((tx) => tx.amount < 0).reduce((sum, tx) => sum + Math.abs(tx.amount), 0)
      return { month: monthLabel, income: Number(income.toFixed(2)), spending: Number(spending.toFixed(2)) }
    })

    return c.json({ history })
  } catch {
    return c.json({ history: [] })
  }
})

api.get('/overview/categories', async (c) => {
  const user = await getSessionUser(c)
  if (!user) return c.json({ error: 'Unauthorized', categories: [] }, 401)

  try {
    const connections = await getActiveTellerConnectionsForUser(user.id)
    const transactions = connections.length > 0
      ? await getTellerTransactions(user.id, connections, monthStartIso(), undefined)
      : []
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
  } catch {
    return c.json({ categories: [] })
  }
})

export default api
