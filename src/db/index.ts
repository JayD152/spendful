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
    manual_mode INTEGER DEFAULT 0,
    created_at INTEGER DEFAULT (unixepoch() * 1000),
    updated_at INTEGER DEFAULT (unixepoch() * 1000)
);

CREATE TABLE IF NOT EXISTS accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    institution TEXT NOT NULL,
    type TEXT NOT NULL,
    balance TEXT NOT NULL DEFAULT '0',
    mask TEXT,
    teller_account_id TEXT,
    teller_access_token TEXT,
    is_manual INTEGER DEFAULT 0,
    last_synced INTEGER,
    created_at INTEGER DEFAULT (unixepoch() * 1000),
    updated_at INTEGER DEFAULT (unixepoch() * 1000),
    FOREIGN KEY(user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    account_id INTEGER NOT NULL,
    description TEXT NOT NULL,
    amount TEXT NOT NULL,
    category TEXT,
    date INTEGER NOT NULL,
    teller_transaction_id TEXT,
    is_manual INTEGER DEFAULT 0,
    is_large_expense INTEGER DEFAULT 0,
    created_at INTEGER DEFAULT (unixepoch() * 1000),
    FOREIGN KEY(user_id) REFERENCES users(id),
    FOREIGN KEY(account_id) REFERENCES accounts(id)
);

CREATE TABLE IF NOT EXISTS goals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    target_amount TEXT NOT NULL,
    current_amount TEXT NOT NULL DEFAULT '0',
    monthly_contribution TEXT DEFAULT '0',
    deadline INTEGER,
    type TEXT NOT NULL,
    status TEXT DEFAULT 'on_track',
    created_at INTEGER DEFAULT (unixepoch() * 1000),
    updated_at INTEGER DEFAULT (unixepoch() * 1000),
    FOREIGN KEY(user_id) REFERENCES users(id)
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
    FOREIGN KEY(user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS teller_user_connections (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    access_token TEXT NOT NULL,
    enrollment_json TEXT,
    created_at INTEGER DEFAULT (unixepoch() * 1000),
    updated_at INTEGER DEFAULT (unixepoch() * 1000),
    FOREIGN KEY(user_id) REFERENCES users(id)
);
`);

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
    accounts: DBTable<Type.Account>;
    transactions: DBTable<Type.Transaction>;
    goals: DBTable<Type.Goal>;
    insights: DBTable<Type.Insight>;
    tellerConnections: DBTable<Type.TellerConnection>;

    constructor() {
        this.users = new DBTable<Type.User>(table.usersTable);
        this.accounts = new DBTable<Type.Account>(table.accountsTable);
        this.transactions = new DBTable<Type.Transaction>(table.transactionsTable);
        this.goals = new DBTable<Type.Goal>(table.goalsTable);
        this.insights = new DBTable<Type.Insight>(table.insightsTable);
        this.tellerConnections = new DBTable<Type.TellerConnection>(table.tellerConnectionsTable);
    }
}

const dbInstance = new DB();
export { db as _db, dbInstance as db };
