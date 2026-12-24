import { index, integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const categories = sqliteTable('categories', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().unique(),
  icon: text('icon').notNull(),
  color: text('color').notNull(),
  monthlyBudget: real('monthly_budget').notNull().default(0),
  isDefault: integer('is_default', { mode: 'boolean' }).notNull().default(false),
});

export const accounts = sqliteTable(
  'accounts',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    bankName: text('bank_name').notNull(),
    last4Digits: text('last4_digits').notNull(),
    type: text('type', { enum: ['bank', 'credit_card', 'wallet'] })
      .notNull()
      .default('bank'),
    currentBalance: real('current_balance'),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [index('accounts_bank_last4_idx').on(table.bankName, table.last4Digits)]
);

export const rawMessages = sqliteTable(
  'raw_messages',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    source: text('source', { enum: ['sms', 'mms', 'notification'] }).notNull(),
    sender: text('sender').notNull(),
    threadAddress: text('thread_address'),
    direction: text('direction', { enum: ['inbound', 'outbound'] })
      .notNull()
      .default('inbound'),
    deliveryStatus: text('delivery_status', {
      enum: ['received', 'sending', 'sent', 'delivered', 'failed'],
    })
      .notNull()
      .default('received'),
    body: text('body').notNull(),
    mediaUri: text('media_uri'),
    mediaMimeType: text('media_mime_type'),
    receivedAt: integer('received_at').notNull(),
    bucket: text('bucket', {
      enum: ['personal', 'transaction', 'otp', 'bill', 'promo'],
    }).notNull(),
    isParsed: integer('is_parsed', { mode: 'boolean' }).notNull().default(false),
    isRead: integer('is_read', { mode: 'boolean' }).notNull().default(false),
    otpCode: text('otp_code'),
    billAmount: real('bill_amount'),
    billDueDate: text('bill_due_date'),
    isArchived: integer('is_archived', { mode: 'boolean' }).notNull().default(false),
    isStarred: integer('is_starred', { mode: 'boolean' }).notNull().default(false),
    systemSmsId: text('system_sms_id'),
    subscriptionId: integer('subscription_id'),
    fingerprint: text('fingerprint').unique(),
  },
  (table) => [
    index('raw_messages_bucket_received_idx').on(table.bucket, table.receivedAt),
    index('raw_messages_received_idx').on(table.receivedAt),
    index('raw_messages_thread_idx').on(table.threadAddress, table.receivedAt),
    index('raw_messages_starred_idx').on(table.isStarred, table.receivedAt),
  ]
);

export const transactions = sqliteTable(
  'transactions',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    amount: real('amount').notNull(),
    currency: text('currency').notNull().default('INR'),
    type: text('type', { enum: ['debit', 'credit'] }).notNull(),
    merchant: text('merchant').notNull(),
    categoryId: integer('category_id').references(() => categories.id, {
      onDelete: 'set null',
    }),
    accountId: integer('account_id').references(() => accounts.id, {
      onDelete: 'set null',
    }),
    paymentMethod: text('payment_method', {
      enum: ['UPI', 'Card', 'NetBanking', 'ATM', 'Wallet', 'Unknown'],
    })
      .notNull()
      .default('Unknown'),
    referenceId: text('reference_id'),
    timestamp: integer('timestamp').notNull(),
    isExcluded: integer('is_excluded', { mode: 'boolean' }).notNull().default(false),
    selfTransferStatus: text('self_transfer_status', {
      enum: ['none', 'suspected', 'confirmed', 'not_self_transfer'],
    })
      .notNull()
      .default('none'),
    notes: text('notes'),
    rawMessageId: integer('raw_message_id').references(() => rawMessages.id, {
      onDelete: 'set null',
    }),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    index('transactions_timestamp_idx').on(table.timestamp),
    index('transactions_category_idx').on(table.categoryId),
    index('transactions_account_idx').on(table.accountId),
    index('transactions_ref_idx').on(table.referenceId),
    index('transactions_self_transfer_idx').on(table.selfTransferStatus),
  ]
);

export const merchantRules = sqliteTable('merchant_rules', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  keyword: text('keyword').notNull().unique(),
  categoryId: integer('category_id')
    .notNull()
    .references(() => categories.id, { onDelete: 'cascade' }),
  isCustom: integer('is_custom', { mode: 'boolean' }).notNull().default(false),
});

export type CategoryRow = typeof categories.$inferSelect;
export type NewCategoryRow = typeof categories.$inferInsert;
export type AccountRow = typeof accounts.$inferSelect;
export type NewAccountRow = typeof accounts.$inferInsert;
export type RawMessageRow = typeof rawMessages.$inferSelect;
export type NewRawMessageRow = typeof rawMessages.$inferInsert;
export type TransactionRow = typeof transactions.$inferSelect;
export type NewTransactionRow = typeof transactions.$inferInsert;
export type MerchantRuleRow = typeof merchantRules.$inferSelect;
export type NewMerchantRuleRow = typeof merchantRules.$inferInsert;
