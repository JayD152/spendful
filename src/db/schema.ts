import { sql } from 'drizzle-orm';
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const accountTypeEnumValues = ['checking', 'savings', 'credit_card', 'loan'] as const;
export const goalTypeEnumValues = ['savings', 'debt_payoff'] as const;
export const goalStatusEnumValues = ['on_track', 'behind', 'ahead'] as const;
export const insightTypeEnumValues = ['warning', 'success', 'info', 'alert'] as const;

type AccountType = (typeof accountTypeEnumValues)[number];
type GoalType = (typeof goalTypeEnumValues)[number];
type GoalStatus = (typeof goalStatusEnumValues)[number];
type InsightType = (typeof insightTypeEnumValues)[number];

export const usersTable = sqliteTable('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  googleId: text('google_id').unique(),
  avatar: text('avatar'),
  manualMode: integer('manual_mode', { mode: 'boolean' }).default(false),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).default(sql`(unixepoch() * 1000)`),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).default(sql`(unixepoch() * 1000)`),
});

export const accountsTable = sqliteTable('accounts', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => usersTable.id),
  name: text('name').notNull(),
  institution: text('institution').notNull(),
  type: text('type').$type<AccountType>().notNull(),
  balance: text('balance').notNull().default('0'),
  mask: text('mask'),
  tellerAccountId: text('teller_account_id'),
  tellerAccessToken: text('teller_access_token'),
  isManual: integer('is_manual', { mode: 'boolean' }).default(false),
  lastSynced: integer('last_synced', { mode: 'timestamp_ms' }),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).default(sql`(unixepoch() * 1000)`),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).default(sql`(unixepoch() * 1000)`),
});

export const transactionsTable = sqliteTable('transactions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => usersTable.id),
  accountId: integer('account_id').notNull().references(() => accountsTable.id),
  description: text('description').notNull(),
  amount: text('amount').notNull(),
  category: text('category'),
  date: integer('date', { mode: 'timestamp_ms' }).notNull(),
  tellerTransactionId: text('teller_transaction_id'),
  isManual: integer('is_manual', { mode: 'boolean' }).default(false),
  isLargeExpense: integer('is_large_expense', { mode: 'boolean' }).default(false),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).default(sql`(unixepoch() * 1000)`),
});

export const goalsTable = sqliteTable('goals', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => usersTable.id),
  name: text('name').notNull(),
  targetAmount: text('target_amount').notNull(),
  currentAmount: text('current_amount').notNull().default('0'),
  monthlyContribution: text('monthly_contribution').default('0'),
  deadline: integer('deadline', { mode: 'timestamp_ms' }),
  type: text('type').$type<GoalType>().notNull(),
  status: text('status').$type<GoalStatus>().default('on_track'),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).default(sql`(unixepoch() * 1000)`),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).default(sql`(unixepoch() * 1000)`),
});

export const insightsTable = sqliteTable('insights', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => usersTable.id),
  type: text('type').$type<InsightType>().notNull(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  category: text('category'),
  actionLabel: text('action_label'),
  isRead: integer('is_read', { mode: 'boolean' }).default(false),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).default(sql`(unixepoch() * 1000)`),
});

export const tellerConnectionsTable = sqliteTable('teller_user_connections', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => usersTable.id),
  accessToken: text('access_token').notNull(),
  enrollmentJson: text('enrollment_json'),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).default(sql`(unixepoch() * 1000)`),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).default(sql`(unixepoch() * 1000)`),
});
