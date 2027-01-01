import 'dotenv/config';
import type * as Type from './types';
import fs from 'node:fs';
import path from 'node:path';
import { Database } from 'bun:sqlite';
import { and, eq, inArray, sql } from 'drizzle-orm';
import * as table from './schema';
import { drizzle } from 'drizzle-orm/bun-sqlite';

function resolveDbPath() {
    const configured = process.env.DB_FILE ?? process.env.DB_FILE_NAME;
    if (configured && !configured.includes('://')) {
        return path.resolve(process.cwd(), configured);
    }
    return path.resolve(process.cwd(), 'private/spendful.sqlite');
}

const dbPath = resolveDbPath();
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

const sqlite = new Database(dbPath, { create: true });
sqlite.exec('PRAGMA foreign_keys = ON;');
sqlite.exec(`
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    google_id TEXT UNIQUE,
    avatar TEXT,
    created_at INTEGER DEFAULT (unixepoch() * 1000),
    updated_at INTEGER DEFAULT (unixepoch() * 1000)
);

CREATE TABLE IF NOT EXISTS pay_settings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL UNIQUE,
    pay_amount TEXT NOT NULL DEFAULT '0',
    pay_frequency TEXT NOT NULL DEFAULT 'weekly',
    next_pay_date TEXT,
    checkin_day INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER DEFAULT (unixepoch() * 1000),
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    institution TEXT NOT NULL,
    type TEXT NOT NULL,
    balance TEXT NOT NULL DEFAULT '0',
    credit_limit TEXT,
    due_day INTEGER,
    mask TEXT,
    created_at INTEGER DEFAULT (unixepoch() * 1000),
    updated_at INTEGER DEFAULT (unixepoch() * 1000),
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    account_id INTEGER,
    description TEXT NOT NULL,
    amount TEXT NOT NULL,
    category TEXT,
    date INTEGER NOT NULL,
    is_large_expense INTEGER DEFAULT 0,
    created_at INTEGER DEFAULT (unixepoch() * 1000),
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY(account_id) REFERENCES accounts(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS goals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    target_amount TEXT NOT NULL,
    current_amount TEXT NOT NULL DEFAULT '0',
    weekly_contribution TEXT DEFAULT '0',
    monthly_contribution TEXT DEFAULT '0',
    deadline INTEGER,
    type TEXT NOT NULL,
    debt_scope TEXT NOT NULL DEFAULT 'custom',
    linked_account_id INTEGER,
    status TEXT DEFAULT 'on_track',
    created_at INTEGER DEFAULT (unixepoch() * 1000),
    updated_at INTEGER DEFAULT (unixepoch() * 1000),
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY(linked_account_id) REFERENCES accounts(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS subscriptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    amount TEXT NOT NULL DEFAULT '0',
    category TEXT NOT NULL DEFAULT 'Subscriptions',
    billing_day INTEGER NOT NULL DEFAULT 1,
    next_billing_date TEXT NOT NULL,
    billing_cycle TEXT NOT NULL DEFAULT 'monthly',
    kind TEXT NOT NULL DEFAULT 'subscription',
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER DEFAULT (unixepoch() * 1000),
    updated_at INTEGER DEFAULT (unixepoch() * 1000),
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS weekly_checkins (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    week_start TEXT NOT NULL,
    checkin_date TEXT NOT NULL,
    pay_amount TEXT NOT NULL DEFAULT '0',
    pay_frequency TEXT NOT NULL DEFAULT 'weekly',
    got_paid_this_week INTEGER NOT NULL DEFAULT 1,
    weekly_pay_equivalent TEXT NOT NULL DEFAULT '0',
    total_bank_balance TEXT NOT NULL DEFAULT '0',
    total_debt TEXT NOT NULL DEFAULT '0',
    total_savings_goals_current TEXT NOT NULL DEFAULT '0',
    total_savings_goals_target TEXT NOT NULL DEFAULT '0',
    total_subscriptions_monthly TEXT NOT NULL DEFAULT '0',
    total_subscriptions_weekly TEXT NOT NULL DEFAULT '0',
    net_worth TEXT NOT NULL DEFAULT '0',
    notes TEXT,
    created_at INTEGER DEFAULT (unixepoch() * 1000),
    updated_at INTEGER DEFAULT (unixepoch() * 1000),
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS weekly_checkin_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    checkin_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    item_type TEXT NOT NULL,
    ref_id INTEGER,
    label TEXT NOT NULL,
    amount TEXT NOT NULL DEFAULT '0',
    meta_json TEXT,
    FOREIGN KEY(checkin_id) REFERENCES weekly_checkins(id) ON DELETE CASCADE,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS insights (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    category TEXT,
    action_label TEXT,
    is_read INTEGER DEFAULT 0,
    created_at INTEGER DEFAULT (unixepoch() * 1000),
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS insight_acknowledgments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    insight_key TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'acknowledged',
    updated_at INTEGER DEFAULT (unixepoch() * 1000),
    UNIQUE(user_id, insight_key),
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_insight_acks_user ON insight_acknowledgments(user_id);

CREATE INDEX IF NOT EXISTS idx_weekly_checkins_user_date ON weekly_checkins(user_id, checkin_date DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_weekly_checkin_items_checkin ON weekly_checkin_items(checkin_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_user ON subscriptions(user_id);
CREATE INDEX IF NOT EXISTS idx_accounts_user ON accounts(user_id);
CREATE INDEX IF NOT EXISTS idx_goals_user ON goals(user_id);
CREATE INDEX IF NOT EXISTS idx_transactions_user ON transactions(user_id);
`);

// Safe backfills for existing local SQLite databases without running migrations.
const safeAlterStatements = [
    "ALTER TABLE accounts ADD COLUMN credit_limit TEXT;",
    "ALTER TABLE accounts ADD COLUMN due_day INTEGER;",
    "ALTER TABLE goals ADD COLUMN weekly_contribution TEXT DEFAULT '0';",
    "ALTER TABLE goals ADD COLUMN debt_scope TEXT NOT NULL DEFAULT 'custom';",
    "ALTER TABLE goals ADD COLUMN linked_account_id INTEGER;",
    "ALTER TABLE pay_settings ADD COLUMN checkin_day INTEGER NOT NULL DEFAULT 0;",
];
for (const stmt of safeAlterStatements) {
    try {
        sqlite.exec(stmt);
    } catch {
        // Column already exists.
    }
}

const db = drizzle(sqlite);

class DBTable<T extends Record<string, any>> {
    table: any;

    constructor(table: any) {
        this.table = table;
    }

    async get(filters: Partial<T> = {}, options?: { limit?: number; offset?: number }): Promise<T[]> {
        let query = db.select().from(this.table);

        const conditions = Object.entries(filters)
            .filter(([_, value]) => value !== undefined)
            .map(([key, value]) => {
                if (Array.isArray(value)) {
                    if ((value as any[]).length === 0) return sql`1=0`;
                    return inArray(this.table[key], value as any[]);
                }
                return eq(this.table[key], value as any);
            });

        if (conditions.length > 0) {
            query = query.where(conditions.length === 1 ? conditions[0] : and(...conditions)) as any;
        }

        if (options?.limit) query = query.limit(options.limit) as any;
        if (options?.offset) query = query.offset(options.offset) as any;

        return await query as T[];
    }

    async getOne(filters: Partial<T> = {}): Promise<T | null> {
        const conditions = Object.entries(filters)
            .filter(([_, value]) => value !== undefined)
            .map(([key, value]) => eq(this.table[key], value));

        if (conditions.length === 0) return null;

        const rows = await db.select()
            .from(this.table)
            .where(conditions.length === 1 ? conditions[0] : and(...conditions))
            .limit(1);

        return rows.length > 0 ? rows[0] as T : null;
    }

    async create(item: Partial<T>): Promise<T> {
        const rows = await db.insert(this.table).values(item).returning() as [T];
        return rows[0];
    }

    async update(id: number, updates: Partial<T>): Promise<T | null> {
        const setObj: Partial<T> = { ...updates };
        if ('updatedAt' in this.table) {
            (setObj as any).updatedAt = new Date();
        }

        const rows = await db.update(this.table)
            .set(setObj)
            .where(eq(this.table.id, id))
            .returning() as T[];

        return rows.length > 0 ? rows[0]! : null;
    }

    async delete(id: number): Promise<boolean> {
        const rows = await db.delete(this.table)
            .where(eq(this.table.id, id))
            .returning({ id: this.table.id }) as Array<{ id: number }>;
        return rows.length > 0;
    }

    async deleteWhere(filters: Partial<T>): Promise<boolean> {
        const conditions = Object.entries(filters)
            .filter(([_, value]) => value !== undefined)
            .map(([key, value]) => eq(this.table[key], value));

        if (conditions.length === 0) return false;

        const rows = await db.delete(this.table)
            .where(conditions.length === 1 ? conditions[0] : and(...conditions))
            .returning({ id: this.table.id }) as Array<{ id: number }>;
        return rows.length > 0;
    }
}

class DB {
    users: DBTable<Type.User>;
    paySettings: DBTable<Type.PaySettings>;
    accounts: DBTable<Type.Account>;
    transactions: DBTable<Type.Transaction>;
    goals: DBTable<Type.Goal>;
    subscriptions: DBTable<Type.Subscription>;
    weeklyCheckins: DBTable<Type.WeeklyCheckin>;
    weeklyCheckinItems: DBTable<Type.WeeklyCheckinItem>;
    insights: DBTable<Type.Insight>;
    insightAcknowledgments: DBTable<Type.InsightAcknowledgment>;

    constructor() {
        this.users = new DBTable<Type.User>(table.usersTable);
        this.paySettings = new DBTable<Type.PaySettings>(table.paySettingsTable);
        this.accounts = new DBTable<Type.Account>(table.accountsTable);
        this.transactions = new DBTable<Type.Transaction>(table.transactionsTable);
        this.goals = new DBTable<Type.Goal>(table.goalsTable);
        this.subscriptions = new DBTable<Type.Subscription>(table.subscriptionsTable);
        this.weeklyCheckins = new DBTable<Type.WeeklyCheckin>(table.weeklyCheckinsTable);
        this.weeklyCheckinItems = new DBTable<Type.WeeklyCheckinItem>(table.weeklyCheckinItemsTable);
        this.insights = new DBTable<Type.Insight>(table.insightsTable);
        this.insightAcknowledgments = new DBTable<Type.InsightAcknowledgment>(table.insightAcknowledgmentsTable);
    }
}

const dbInstance = new DB();
export { db as _db, dbInstance as db, sqlite };
