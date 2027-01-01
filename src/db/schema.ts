import { sql } from 'drizzle-orm';
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const accountTypeEnumValues = ['checking', 'savings', 'credit_card', 'loan'] as const;
export const payFrequencyEnumValues = ['weekly', 'biweekly'] as const;
export const goalTypeEnumValues = ['savings', 'debt_payoff'] as const;
export const goalDebtScopeEnumValues = ['custom', 'account', 'all_credit_cards'] as const;
export const goalStatusEnumValues = ['on_track', 'behind', 'ahead'] as const;
export const billingCycleEnumValues = ['weekly', 'monthly', 'yearly'] as const;
export const subscriptionKindEnumValues = ['subscription', 'bill'] as const;
export const checkinItemTypeEnumValues = ['bank_account', 'debt', 'goal', 'subscription'] as const;
export const insightTypeEnumValues = ['warning', 'success', 'info', 'alert'] as const;

export type AccountType = (typeof accountTypeEnumValues)[number];
export type PayFrequency = (typeof payFrequencyEnumValues)[number];
export type GoalType = (typeof goalTypeEnumValues)[number];
export type GoalDebtScope = (typeof goalDebtScopeEnumValues)[number];
export type GoalStatus = (typeof goalStatusEnumValues)[number];
export type BillingCycle = (typeof billingCycleEnumValues)[number];
export type SubscriptionKind = (typeof subscriptionKindEnumValues)[number];
export type CheckinItemType = (typeof checkinItemTypeEnumValues)[number];
export type InsightType = (typeof insightTypeEnumValues)[number];

export const usersTable = sqliteTable('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  googleId: text('google_id').unique(),
  avatar: text('avatar'),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).default(sql`(unixepoch() * 1000)`),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).default(sql`(unixepoch() * 1000)`),
});

export const paySettingsTable = sqliteTable('pay_settings', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().unique().references(() => usersTable.id, { onDelete: 'cascade' }),
  payAmount: text('pay_amount').notNull().default('0'),
  payFrequency: text('pay_frequency').$type<PayFrequency>().notNull().default('weekly'),
  nextPayDate: text('next_pay_date'),
  checkinDay: integer('checkin_day').notNull().default(0),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).default(sql`(unixepoch() * 1000)`),
});

export const accountsTable = sqliteTable('accounts', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => usersTable.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  institution: text('institution').notNull(),
  type: text('type').$type<AccountType>().notNull(),
  balance: text('balance').notNull().default('0'),
  creditLimit: text('credit_limit'),
  dueDay: integer('due_day'),
  mask: text('mask'),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).default(sql`(unixepoch() * 1000)`),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).default(sql`(unixepoch() * 1000)`),
});

export const transactionsTable = sqliteTable('transactions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => usersTable.id, { onDelete: 'cascade' }),
  accountId: integer('account_id').references(() => accountsTable.id, { onDelete: 'set null' }),
  description: text('description').notNull(),
  amount: text('amount').notNull(),
  category: text('category'),
  date: integer('date', { mode: 'timestamp_ms' }).notNull(),
  isLargeExpense: integer('is_large_expense', { mode: 'boolean' }).default(false),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).default(sql`(unixepoch() * 1000)`),
});

export const goalsTable = sqliteTable('goals', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => usersTable.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  targetAmount: text('target_amount').notNull(),
  currentAmount: text('current_amount').notNull().default('0'),
  weeklyContribution: text('weekly_contribution').default('0'),
  monthlyContribution: text('monthly_contribution').default('0'),
  deadline: integer('deadline', { mode: 'timestamp_ms' }),
  type: text('type').$type<GoalType>().notNull(),
  debtScope: text('debt_scope').$type<GoalDebtScope>().notNull().default('custom'),
  linkedAccountId: integer('linked_account_id').references(() => accountsTable.id, { onDelete: 'set null' }),
  status: text('status').$type<GoalStatus>().default('on_track'),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).default(sql`(unixepoch() * 1000)`),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).default(sql`(unixepoch() * 1000)`),
});

export const subscriptionsTable = sqliteTable('subscriptions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => usersTable.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  amount: text('amount').notNull().default('0'),
  category: text('category').notNull().default('Subscriptions'),
  billingDay: integer('billing_day').notNull().default(1),
  nextBillingDate: text('next_billing_date').notNull(),
  billingCycle: text('billing_cycle').$type<BillingCycle>().notNull().default('monthly'),
  kind: text('kind').$type<SubscriptionKind>().notNull().default('subscription'),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).default(sql`(unixepoch() * 1000)`),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).default(sql`(unixepoch() * 1000)`),
});

export const weeklyCheckinsTable = sqliteTable('weekly_checkins', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => usersTable.id, { onDelete: 'cascade' }),
  weekStart: text('week_start').notNull(),
  checkinDate: text('checkin_date').notNull(),
  payAmount: text('pay_amount').notNull().default('0'),
  payFrequency: text('pay_frequency').$type<PayFrequency>().notNull().default('weekly'),
  gotPaidThisWeek: integer('got_paid_this_week', { mode: 'boolean' }).notNull().default(true),
  weeklyPayEquivalent: text('weekly_pay_equivalent').notNull().default('0'),
  totalBankBalance: text('total_bank_balance').notNull().default('0'),
  totalDebt: text('total_debt').notNull().default('0'),
  totalSavingsGoalsCurrent: text('total_savings_goals_current').notNull().default('0'),
  totalSavingsGoalsTarget: text('total_savings_goals_target').notNull().default('0'),
  totalSubscriptionsMonthly: text('total_subscriptions_monthly').notNull().default('0'),
  totalSubscriptionsWeekly: text('total_subscriptions_weekly').notNull().default('0'),
  netWorth: text('net_worth').notNull().default('0'),
  notes: text('notes'),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).default(sql`(unixepoch() * 1000)`),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).default(sql`(unixepoch() * 1000)`),
});

export const weeklyCheckinItemsTable = sqliteTable('weekly_checkin_items', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  checkinId: integer('checkin_id').notNull().references(() => weeklyCheckinsTable.id, { onDelete: 'cascade' }),
  userId: integer('user_id').notNull().references(() => usersTable.id, { onDelete: 'cascade' }),
  itemType: text('item_type').$type<CheckinItemType>().notNull(),
  refId: integer('ref_id'),
  label: text('label').notNull(),
  amount: text('amount').notNull().default('0'),
  metaJson: text('meta_json'),
});

export const insightsTable = sqliteTable('insights', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => usersTable.id, { onDelete: 'cascade' }),
  type: text('type').$type<InsightType>().notNull(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  category: text('category'),
  actionLabel: text('action_label'),
  isRead: integer('is_read', { mode: 'boolean' }).default(false),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).default(sql`(unixepoch() * 1000)`),
});

export const insightAckStatusEnumValues = ['active', 'acknowledged', 'dismissed'] as const;
export type InsightAckStatus = (typeof insightAckStatusEnumValues)[number];

export const insightAcknowledgmentsTable = sqliteTable('insight_acknowledgments', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => usersTable.id, { onDelete: 'cascade' }),
  insightKey: text('insight_key').notNull(),
  status: text('status').$type<InsightAckStatus>().notNull().default('acknowledged'),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).default(sql`(unixepoch() * 1000)`),
});
