import { and, desc, eq, gte, inArray, isNull, lte, or, sql } from 'drizzle-orm';

import { appConfig } from '@/config';
import {
  classifySelfTransferHeuristic,
  computeEnrichmentPatch,
  findDuplicateTransaction,
  findPairedSelfTransfers,
  parseMessage,
  type ParseResult,
  type RawInputMessage,
  resolveCategoryId,
  type SelfTransferStatus,
} from '@/parser';

import {
  daysAgoMs,
  endOfMonthMs,
  formatShortDate,
  isWithinMinutes,
  previousMonthRangeMs,
  startOfDayMs,
  startOfMonthMs,
} from '@/utils/date';
import { isEmergencyAlertMessage } from '@/utils/emergencyAlerts';
import {
  type ExportableTransaction,
  type FullBackupPayload,
} from '@/utils/exportFormat';
import { computeMessageFingerprint } from '@/utils/hash';
import { expandThreadAddressVariants, normalizeThreadAddress } from '@/utils/phone';

import { db } from './client';
import {
  type AccountRow,
  accounts,
  categories,
  type CategoryRow,
  merchantRules,
  type RawMessageRow,
  rawMessages,
  transactions,
} from './schema';

export async function ensureBaseSeeds(): Promise<void> {
  const defaultCategories = appConfig.categories.defaults;
  const defaultCategoryKeywords = appConfig.categories.keywords;
  const existingCats = await db.select().from(categories);
  if (existingCats.length === 0) {
    await db
      .insert(categories)
      .values(
        defaultCategories.map((c) => ({
          name: c.name,
          icon: c.icon,
          color: c.color,
          monthlyBudget: c.monthlyBudget,
          isDefault: true,
        }))
      )
      .onConflictDoNothing();
  }

  const allCats = await db.select().from(categories);
  const byName = new Map(allCats.map((c) => [c.name.toLowerCase(), c.id]));

  const existingRules = await db.select().from(merchantRules);
  const existingByKeyword = new Map(existingRules.map((r) => [r.keyword.toLowerCase(), r]));
  const toInsert: Array<{ keyword: string; categoryId: number; isCustom: boolean }> = [];

  for (const [catName, keywords] of Object.entries(defaultCategoryKeywords)) {
    const catId = byName.get(catName.toLowerCase());
    if (!catId) continue;
    for (const kw of keywords) {
      const normalizedKw = kw.trim().toLowerCase();
      const existing = existingByKeyword.get(normalizedKw);
      if (!existing) {
        toInsert.push({ keyword: normalizedKw, categoryId: catId, isCustom: false });
      } else if (!existing.isCustom && existing.categoryId !== catId) {
        await db
          .update(merchantRules)
          .set({ categoryId: catId })
          .where(eq(merchantRules.id, existing.id));
      }
    }
  }

  if (toInsert.length > 0) {
    await db.insert(merchantRules).values(toInsert).onConflictDoNothing();
  }

  const missingThread = await db
    .select({ id: rawMessages.id, sender: rawMessages.sender })
    .from(rawMessages)
    .where(sql`${rawMessages.threadAddress} IS NULL OR ${rawMessages.threadAddress} = ''`);

  if (missingThread.length > 0) {
    db.transaction((tx) => {
      for (const row of missingThread) {
        tx.update(rawMessages)
          .set({ threadAddress: normalizeThreadAddress(row.sender) })
          .where(eq(rawMessages.id, row.id))
          .run();
      }
    });
  }
}

type DbExecutor = Pick<typeof db, 'select' | 'insert' | 'update' | 'delete'>;

function upsertAccountSync(
  executor: DbExecutor,
  bankName: string,
  last4: string | undefined,
  accountType: 'bank' | 'credit_card' | 'wallet',
  balance: number | undefined,
  timestamp: number
): number {
  const cleanLast4 = last4 || '0000';
  const existing = executor
    .select()
    .from(accounts)
    .where(and(eq(accounts.bankName, bankName), eq(accounts.last4Digits, cleanLast4)))
    .limit(1)
    .get();

  if (existing) {
    if (balance !== undefined && timestamp >= existing.updatedAt) {
      executor
        .update(accounts)
        .set({ currentBalance: balance, updatedAt: timestamp })
        .where(eq(accounts.id, existing.id))
        .run();
    }
    return existing.id;
  }

  const inserted = executor
    .insert(accounts)
    .values({
      bankName,
      last4Digits: cleanLast4,
      type: accountType,
      currentBalance: balance ?? null,
      updatedAt: timestamp,
    })
    .returning({ id: accounts.id })
    .get();
  return inserted.id;
}

export interface IngestOutcome {
  status: 'inserted' | 'deduplicated' | 'classified' | 'skipped_existing';
  parseResult: ParseResult;
  transactionId?: number;
  rawMessageId?: number;
}

function shouldTransitionDeliveryStatus(
  current: string | null | undefined,
  incoming: string | null | undefined
): incoming is 'sending' | 'sent' | 'delivered' | 'failed' {
  if (!incoming || incoming === current) return false;
  if (incoming === 'delivered') return current !== 'delivered';
  if (incoming === 'failed') return current === 'sending' || current === 'sent';
  if (incoming === 'sent') return current === 'sending';
  return false;
}

/**
 * Parses an incoming SMS, MMS, or notification and inserts the raw_messages row and
 * (when applicable) deduplicated transaction + account balance atomically in SQLite.
 */
export async function insertRawMessageAndTransaction(
  msg: RawInputMessage
): Promise<IngestOutcome> {
  await ensureBaseSeeds();
  const direction = msg.direction ?? 'inbound';
  const threadAddress = normalizeThreadAddress(msg.sender);
  const parseResult: ParseResult =
    direction === 'outbound'
      ? {
          bucket: 'personal',
          reason: 'Outbound sent message',
          matchedParserId: 'outbound-message',
        }
      : parseMessage(msg);

  const fingerprint = computeMessageFingerprint(
    msg.source,
    threadAddress || msg.sender,
    msg.body || msg.mediaUri || '',
    msg.receivedAt,
    direction
  );

  return db.transaction((tx) => {
    let duplicateRaw = tx
      .select({
        id: rawMessages.id,
        bucket: rawMessages.bucket,
        deliveryStatus: rawMessages.deliveryStatus,
        systemSmsId: rawMessages.systemSmsId,
        subscriptionId: rawMessages.subscriptionId,
      })
      .from(rawMessages)
      .where(
        msg.systemSmsId
          ? sql`(${rawMessages.fingerprint} = ${fingerprint}) OR (${rawMessages.systemSmsId} = ${msg.systemSmsId})`
          : eq(rawMessages.fingerprint, fingerprint)
      )
      .limit(1)
      .get();

    if (
      !duplicateRaw &&
      direction === 'outbound' &&
      (msg.deliveryStatus === 'sent' ||
        msg.deliveryStatus === 'delivered' ||
        msg.deliveryStatus === 'failed')
    ) {
      duplicateRaw = tx
        .select({
          id: rawMessages.id,
          bucket: rawMessages.bucket,
          deliveryStatus: rawMessages.deliveryStatus,
          systemSmsId: rawMessages.systemSmsId,
          subscriptionId: rawMessages.subscriptionId,
        })
        .from(rawMessages)
        .where(
          and(
            eq(rawMessages.direction, 'outbound'),
            eq(rawMessages.threadAddress, threadAddress),
            eq(rawMessages.body, msg.body),
            gte(rawMessages.receivedAt, msg.receivedAt - 300_000),
            inArray(rawMessages.deliveryStatus, ['sending', 'sent']),
            msg.systemSmsId
              ? or(isNull(rawMessages.systemSmsId), eq(rawMessages.systemSmsId, msg.systemSmsId))
              : sql`1 = 1`
          )
        )
        .orderBy(desc(rawMessages.receivedAt))
        .limit(1)
        .get();
    }

    if (duplicateRaw) {
      const shouldBackfillSubId =
        msg.subscriptionId != null && duplicateRaw.subscriptionId == null;
      if (direction === 'outbound') {
        const shouldUpdateStatus = shouldTransitionDeliveryStatus(
          duplicateRaw.deliveryStatus,
          msg.deliveryStatus
        );
        const shouldBackfillSysId = Boolean(msg.systemSmsId && !duplicateRaw.systemSmsId);
        if (shouldUpdateStatus || shouldBackfillSysId || shouldBackfillSubId) {
          tx.update(rawMessages)
            .set({
              ...(shouldUpdateStatus ? { deliveryStatus: msg.deliveryStatus } : {}),
              ...(shouldBackfillSysId ? { systemSmsId: msg.systemSmsId } : {}),
              ...(shouldBackfillSubId ? { subscriptionId: msg.subscriptionId } : {}),
            })
            .where(eq(rawMessages.id, duplicateRaw.id))
            .run();
        }
      } else if (shouldBackfillSubId) {
        tx.update(rawMessages)
          .set({ subscriptionId: msg.subscriptionId })
          .where(eq(rawMessages.id, duplicateRaw.id))
          .run();
      }
      if (
        (duplicateRaw.bucket === 'personal' || duplicateRaw.bucket === 'promo') &&
        parseResult.bucket === 'otp'
      ) {
        tx.update(rawMessages)
          .set({
            bucket: 'otp',
            otpCode: parseResult.otp?.code ?? null,
            isArchived: !isWithinMinutes(
              msg.receivedAt,
              appConfig.parser.otpExpirationMinutes
            ),
          })
          .where(eq(rawMessages.id, duplicateRaw.id))
          .run();
      }
      return { status: 'skipped_existing', parseResult, rawMessageId: duplicateRaw.id };
    }

    const isRead = direction === 'outbound' ? true : (msg.isRead ?? false);
    const deliveryStatus =
      msg.deliveryStatus ?? (direction === 'outbound' ? 'sent' : 'received');

    const insertedRaw = tx
      .insert(rawMessages)
      .values({
        source: msg.source,
        sender: msg.sender,
        threadAddress,
        direction,
        deliveryStatus,
        body: msg.body,
        mediaUri: msg.mediaUri ?? null,
        mediaMimeType: msg.mediaMimeType ?? null,
        receivedAt: msg.receivedAt,
        bucket: parseResult.bucket,
        isParsed:
          direction === 'inbound' &&
          parseResult.bucket === 'transaction' &&
          Boolean(parseResult.transaction),
        isRead,
        otpCode: parseResult.otp?.code ?? null,
        billAmount: parseResult.bill?.amount ?? null,
        billDueDate: parseResult.bill?.dueDate ?? null,
        isArchived:
          parseResult.bucket === 'otp'
            ? !isWithinMinutes(msg.receivedAt, appConfig.parser.otpExpirationMinutes)
            : false,
        systemSmsId: msg.systemSmsId ?? null,
        subscriptionId: msg.subscriptionId ?? null,
        fingerprint,
      })
      .returning({ id: rawMessages.id })
      .get();

    const rawMessageId = insertedRaw.id;

    if (direction === 'outbound' || parseResult.bucket !== 'transaction' || !parseResult.transaction) {
      return { status: 'classified', parseResult, rawMessageId };
    }

    const parsed = parseResult.transaction;
    const accountId = upsertAccountSync(
      tx,
      parsed.bankName,
      parsed.accountLast4,
      parsed.accountType ?? 'bank',
      parsed.balance,
      parsed.timestamp
    );

    const windowStart = parsed.timestamp - appConfig.parser.deduplicationWindowMs;
    const windowEnd = parsed.timestamp + appConfig.parser.deduplicationWindowMs;

    const nearbyCandidates = tx
      .select({
        id: transactions.id,
        amount: transactions.amount,
        type: transactions.type,
        merchant: transactions.merchant,
        paymentMethod: transactions.paymentMethod,
        accountId: transactions.accountId,
        referenceId: transactions.referenceId,
        timestamp: transactions.timestamp,
      })
      .from(transactions)
      .where(
        parsed.referenceId
          ? sql`(${transactions.timestamp} BETWEEN ${windowStart} AND ${windowEnd}) OR (${transactions.referenceId} = ${parsed.referenceId})`
          : and(
              gte(transactions.timestamp, windowStart),
              lte(transactions.timestamp, windowEnd)
            )
      )
      .all();

    const dup = findDuplicateTransaction(parsed, nearbyCandidates);
    if (dup) {
      const patch = computeEnrichmentPatch(dup.matchedTransaction, parsed, accountId);
      if (Object.keys(patch).length > 0) {
        tx.update(transactions)
          .set(patch)
          .where(eq(transactions.id, dup.matchedTransaction.id))
          .run();
      }
      return {
        status: 'deduplicated',
        parseResult,
        transactionId: dup.matchedTransaction.id,
        rawMessageId,
      };
    }

    const allCategories = tx.select().from(categories).all();
    const allRules = tx.select().from(merchantRules).all();

    const categoryId = resolveCategoryId(
      parsed.merchant,
      msg.body,
      parsed.type,
      allRules,
      allCategories
    );

    const catObj = allCategories.find((c) => c.id === categoryId);
    let selfTransferStatus: SelfTransferStatus = classifySelfTransferHeuristic({
      merchant: parsed.merchant,
      body: msg.body,
      type: parsed.type,
      categoryName: catObj?.name ?? null,
    });

    const pairStart = parsed.timestamp - appConfig.parser.selfTransferConfirmedWindowMs;
    const pairEnd = parsed.timestamp + appConfig.parser.selfTransferConfirmedWindowMs;
    const oppositeType = parsed.type === 'debit' ? 'credit' : 'debit';
    const pairCandidates = tx
      .select({
        id: transactions.id,
        amount: transactions.amount,
        accountId: transactions.accountId,
        selfTransferStatus: transactions.selfTransferStatus,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.type, oppositeType),
          gte(transactions.timestamp, pairStart),
          lte(transactions.timestamp, pairEnd)
        )
      )
      .all();

    const matchedPartner = pairCandidates.find(
      (p) =>
        p.selfTransferStatus !== 'not_self_transfer' &&
        Math.abs(p.amount - parsed.amount) <= appConfig.parser.selfTransferAmountTolerance &&
        p.accountId !== null &&
        accountId !== null &&
        p.accountId !== accountId
    );

    const transferCategory = allCategories.find((c) => c.name.toLowerCase() === 'transfer');
    let finalCategoryId = categoryId;
    if (matchedPartner) {
      selfTransferStatus = 'confirmed';
      if (transferCategory) {
        finalCategoryId = transferCategory.id;
      }
      tx.update(transactions)
        .set({
          selfTransferStatus: 'confirmed',
          isExcluded: true,
          ...(transferCategory ? { categoryId: transferCategory.id } : {}),
        })
        .where(eq(transactions.id, matchedPartner.id))
        .run();
    } else if (selfTransferStatus === 'confirmed' && transferCategory) {
      finalCategoryId = transferCategory.id;
    }

    const insertedTxn = tx
      .insert(transactions)
      .values({
        amount: parsed.amount,
        currency: parsed.currency,
        type: parsed.type,
        merchant: parsed.merchant,
        categoryId: finalCategoryId,
        accountId,
        paymentMethod: parsed.paymentMethod,
        referenceId: parsed.referenceId ?? null,
        timestamp: parsed.timestamp,
        isExcluded: selfTransferStatus === 'confirmed',
        selfTransferStatus,
        notes: null,
        rawMessageId,
        createdAt: Date.now(),
      })
      .returning({ id: transactions.id })
      .get();

    return {
      status: 'inserted',
      parseResult,
      transactionId: insertedTxn.id,
      rawMessageId,
    };
  });
}

export const ingestMessage = insertRawMessageAndTransaction;

export interface BatchIngestSummary {
  inserted: number;
  deduplicated: number;
  otp: number;
  bill: number;
  promo: number;
  skipped: number;
}

export async function ingestBatchMessages(
  messages: RawInputMessage[]
): Promise<BatchIngestSummary> {
  const sorted = [...messages].sort((a, b) => a.receivedAt - b.receivedAt);
  const summary: BatchIngestSummary = {
    inserted: 0,
    deduplicated: 0,
    otp: 0,
    bill: 0,
    promo: 0,
    skipped: 0,
  };

  for (const msg of sorted) {
    const res = await ingestMessage(msg);
    if (res.status === 'skipped_existing') {
      summary.skipped++;
    } else if (res.status === 'inserted') {
      summary.inserted++;
    } else if (res.status === 'deduplicated') {
      summary.deduplicated++;
    } else if (res.parseResult.bucket === 'otp') {
      summary.otp++;
    } else if (res.parseResult.bucket === 'bill') {
      summary.bill++;
    } else {
      summary.promo++;
    }
  }
  return summary;
}

export async function insertOutboundMessage(params: {
  source: 'sms' | 'mms';
  recipientAddress: string;
  body: string;
  mediaUri?: string | null;
  mediaMimeType?: string | null;
  deliveryStatus?: 'sending' | 'sent' | 'delivered' | 'failed';
  receivedAt?: number;
  systemSmsId?: string | null;
  subscriptionId?: number | null;
}): Promise<number> {
  await ensureBaseSeeds();
  const receivedAt = params.receivedAt ?? Date.now();
  const threadAddress = normalizeThreadAddress(params.recipientAddress);
  const uniqueSuffix = `${receivedAt}_${Math.random().toString(36).slice(2, 8)}`;
  const fingerprint = computeMessageFingerprint(
    params.source,
    threadAddress || params.recipientAddress,
    `${params.body}|${params.mediaUri ?? ''}|${uniqueSuffix}`,
    receivedAt,
    'outbound'
  );

  const inserted = await db
    .insert(rawMessages)
    .values({
      source: params.source,
      sender: params.recipientAddress.trim(),
      threadAddress,
      direction: 'outbound',
      deliveryStatus: params.deliveryStatus ?? 'sending',
      body: params.body,
      mediaUri: params.mediaUri ?? null,
      mediaMimeType: params.mediaMimeType ?? null,
      receivedAt,
      bucket: 'personal',
      isParsed: false,
      isRead: true,
      otpCode: null,
      billAmount: null,
      billDueDate: null,
      isArchived: false,
      systemSmsId: params.systemSmsId ?? null,
      subscriptionId: params.subscriptionId ?? null,
      fingerprint,
    })
    .returning({ id: rawMessages.id });

  return inserted[0].id;
}

export async function updateRawMessageDeliveryStatus(
  id: number,
  deliveryStatus: 'sending' | 'sent' | 'delivered' | 'failed',
  systemSmsId?: string | null
): Promise<void> {
  await db
    .update(rawMessages)
    .set({
      deliveryStatus,
      ...(systemSmsId !== undefined ? { systemSmsId } : {}),
    })
    .where(eq(rawMessages.id, id));
}

export async function markThreadMessagesRead(threadAddress: string): Promise<number> {
  const variants = expandThreadAddressVariants(threadAddress);
  if (variants.length === 0) return 0;
  const whereThread =
    variants.length === 1
      ? eq(rawMessages.threadAddress, variants[0])
      : sql`(${inArray(rawMessages.threadAddress, variants)} OR ${inArray(rawMessages.sender, variants)})`;
  const res = await db
    .update(rawMessages)
    .set({ isRead: true })
    .where(and(whereThread, eq(rawMessages.isRead, false)));
  return Number((res as { changes?: number } | undefined)?.changes ?? 0);
}

export async function getRawMessageSnippet(
  rawMessageId: number
): Promise<{ sender: string; body: string; source: 'sms' | 'mms' | 'notification' } | null> {
  const row = await db
    .select({
      sender: rawMessages.sender,
      body: rawMessages.body,
      source: rawMessages.source,
    })
    .from(rawMessages)
    .where(eq(rawMessages.id, rawMessageId))
    .limit(1)
    .get();
  return row ?? null;
}

export async function getRawMessageDetails(rawMessageId: number): Promise<RawMessageRow | null> {
  const row = await db
    .select()
    .from(rawMessages)
    .where(eq(rawMessages.id, rawMessageId))
    .limit(1)
    .get();
  return row ?? null;
}

export async function markThreadsUnread(threadAddresses: string[]): Promise<number> {
  if (threadAddresses.length === 0) return 0;

  const targetIds = new Set<number>();
  for (const rawAddr of threadAddresses) {
    const variants = expandThreadAddressVariants(rawAddr);
    if (variants.length === 0) continue;

    const whereThread =
      variants.length === 1
        ? sql`(${rawMessages.threadAddress} = ${variants[0]} OR ${rawMessages.sender} = ${variants[0]})`
        : sql`(${inArray(rawMessages.threadAddress, variants)} OR ${inArray(rawMessages.sender, variants)})`;

    const candidates = await db
      .select({
        id: rawMessages.id,
        bucket: rawMessages.bucket,
        direction: rawMessages.direction,
        receivedAt: rawMessages.receivedAt,
      })
      .from(rawMessages)
      .where(whereThread)
      .orderBy(desc(rawMessages.receivedAt))
      .limit(appConfig.db.unreadThreadMessageScanLimit);

    if (candidates.length === 0) continue;

    // Mark latest overall message unread plus latest message per bucket so active filter tabs update immediately.
    targetIds.add(candidates[0].id);
    const seenBuckets = new Set<string>([candidates[0].bucket]);
    for (let i = 1; i < candidates.length; i++) {
      const row = candidates[i];
      if (!seenBuckets.has(row.bucket)) {
        seenBuckets.add(row.bucket);
        targetIds.add(row.id);
      }
    }
  }

  if (targetIds.size === 0) return 0;

  const idList = Array.from(targetIds);
  const res = await db
    .update(rawMessages)
    .set({ isRead: false })
    .where(inArray(rawMessages.id, idList));
  return Number((res as { changes?: number } | undefined)?.changes ?? idList.length);
}

export async function markAllRead(): Promise<number> {
  const res = await db
    .update(rawMessages)
    .set({ isRead: true })
    .where(eq(rawMessages.isRead, false));

  return Number((res as { changes?: number } | undefined)?.changes ?? 0);
}

export async function setMessagesStarred(
  messageIds: number[],
  isStarred: boolean
): Promise<number> {
  if (messageIds.length === 0) return 0;
  const res = await db
    .update(rawMessages)
    .set({ isStarred })
    .where(inArray(rawMessages.id, messageIds));
  return Number((res as { changes?: number } | undefined)?.changes ?? 0);
}

export interface DeletedRawMessageDescriptor {
  id: number;
  address: string;
  body: string;
  receivedAt: number;
  systemSmsId: string | null;
}

export async function deleteMessagesByIds(
  messageIds: number[]
): Promise<DeletedRawMessageDescriptor[]> {
  if (messageIds.length === 0) return [];
  const rows = await db
    .select({
      id: rawMessages.id,
      sender: rawMessages.sender,
      threadAddress: rawMessages.threadAddress,
      body: rawMessages.body,
      receivedAt: rawMessages.receivedAt,
      systemSmsId: rawMessages.systemSmsId,
    })
    .from(rawMessages)
    .where(inArray(rawMessages.id, messageIds));

  if (rows.length === 0) return [];

  db.transaction((tx) => {
    tx.delete(rawMessages).where(inArray(rawMessages.id, messageIds)).run();
  });

  return rows.map((r) => ({
    id: r.id,
    address: (r.threadAddress || r.sender).trim(),
    body: r.body,
    receivedAt: r.receivedAt,
    systemSmsId: r.systemSmsId,
  }));
}

export async function deleteMessageByNativeAction(params: {
  address: string;
  systemSmsId?: string | null;
  body?: string | null;
  receivedAt?: number | null;
}): Promise<number> {
  const cleanSysId = params.systemSmsId?.trim();
  if (cleanSysId) {
    const bySysId = await db
      .select({ id: rawMessages.id })
      .from(rawMessages)
      .where(eq(rawMessages.systemSmsId, cleanSysId));
    if (bySysId.length > 0) {
      const ids = bySysId.map((r) => r.id);
      db.transaction((tx) => {
        tx.delete(rawMessages).where(inArray(rawMessages.id, ids)).run();
      });
      return ids.length;
    }
  }

  const variants = expandThreadAddressVariants(params.address);
  if (variants.length === 0) return 0;

  const whereThread =
    variants.length === 1
      ? sql`(${rawMessages.threadAddress} = ${variants[0]} OR ${rawMessages.sender} = ${variants[0]})`
      : sql`(${inArray(rawMessages.threadAddress, variants)} OR ${inArray(rawMessages.sender, variants)})`;

  const candidates = await db
    .select({
      id: rawMessages.id,
      body: rawMessages.body,
      receivedAt: rawMessages.receivedAt,
      direction: rawMessages.direction,
    })
    .from(rawMessages)
    .where(whereThread)
    .orderBy(desc(rawMessages.receivedAt))
    .limit(25);

  if (candidates.length === 0) return 0;

  const cleanBody = params.body?.trim();
  const targetTs =
    typeof params.receivedAt === 'number' && params.receivedAt > 0 ? params.receivedAt : null;

  let match = candidates.find((c) => {
    const bodyOk = !cleanBody || c.body.trim() === cleanBody;
    const tsOk = targetTs === null || Math.abs(c.receivedAt - targetTs) <= 10_000;
    return bodyOk && tsOk;
  });

  if (!match && cleanBody) {
    match = candidates.find((c) => c.body.trim() === cleanBody);
  }
  if (!match) {
    match = candidates.find((c) => c.direction === 'inbound') ?? candidates[0];
  }
  if (!match) return 0;

  const matchId = match.id;
  db.transaction((tx) => {
    tx.delete(rawMessages).where(eq(rawMessages.id, matchId)).run();
  });
  return 1;
}

export async function deleteThreadsByAddresses(threadAddresses: string[]): Promise<{
  deletedCount: number;
  systemSmsIds: string[];
  addresses: string[];
}> {
  if (threadAddresses.length === 0) {
    return { deletedCount: 0, systemSmsIds: [], addresses: [] };
  }

  const allTargets = Array.from(
    new Set(
      threadAddresses.flatMap((addr) => {
        const raw = addr.trim();
        const norm = normalizeThreadAddress(raw);
        return [raw, norm].filter(Boolean);
      })
    )
  );

  if (allTargets.length === 0) {
    return { deletedCount: 0, systemSmsIds: [], addresses: [] };
  }

  const rows = await db
    .select({
      id: rawMessages.id,
      systemSmsId: rawMessages.systemSmsId,
      threadAddress: rawMessages.threadAddress,
      sender: rawMessages.sender,
    })
    .from(rawMessages)
    .where(inArray(rawMessages.threadAddress, allTargets));

  if (rows.length === 0) {
    return { deletedCount: 0, systemSmsIds: [], addresses: allTargets };
  }

  const rowIds = rows.map((r) => r.id);
  db.transaction((tx) => {
    tx.delete(rawMessages).where(inArray(rawMessages.id, rowIds)).run();
  });

  const systemSmsIds = Array.from(
    new Set(rows.map((r) => r.systemSmsId).filter((v): v is string => Boolean(v)))
  );
  const addresses = Array.from(
    new Set([
      ...allTargets,
      ...rows.map((r) => (r.threadAddress || r.sender).trim()).filter(Boolean),
    ])
  );

  return {
    deletedCount: rows.length,
    systemSmsIds,
    addresses,
  };
}

export interface TransactionDetailItem {
  id: number;
  amount: number;
  currency: string;
  type: 'debit' | 'credit';
  merchant: string;
  categoryId: number | null;
  categoryName: string;
  categoryIcon: string;
  categoryColor: string;
  accountId: number | null;
  bankName: string;
  accountLast4: string;
  paymentMethod: string;
  referenceId: string | null;
  timestamp: number;
  isExcluded: boolean;
  selfTransferStatus?: SelfTransferStatus;
  notes: string | null;
  rawMessageId: number | null;
  rawSender: string | null;
  rawBody: string | null;
  rawSource: 'sms' | 'mms' | 'notification' | null;
}

export interface TransactionFilterOptions {
  search?: string;
  type?: 'all' | 'debit' | 'credit';
  categoryId?: number | null;
  accountId?: number | null;
  startDate?: number | null;
  endDate?: number | null;
  includeExcluded?: boolean;
  limit?: number;
}

export async function getTransactionsWithDetails(
  filters: TransactionFilterOptions = {}
): Promise<TransactionDetailItem[]> {
  const rows = await db
    .select({
      id: transactions.id,
      amount: transactions.amount,
      currency: transactions.currency,
      type: transactions.type,
      merchant: transactions.merchant,
      categoryId: transactions.categoryId,
      categoryName: categories.name,
      categoryIcon: categories.icon,
      categoryColor: categories.color,
      accountId: transactions.accountId,
      bankName: accounts.bankName,
      accountLast4: accounts.last4Digits,
      paymentMethod: transactions.paymentMethod,
      referenceId: transactions.referenceId,
      timestamp: transactions.timestamp,
      isExcluded: transactions.isExcluded,
      selfTransferStatus: transactions.selfTransferStatus,
      notes: transactions.notes,
      rawMessageId: transactions.rawMessageId,
      rawSender: rawMessages.sender,
      rawBody: rawMessages.body,
      rawSource: rawMessages.source,
    })
    .from(transactions)
    .leftJoin(categories, eq(transactions.categoryId, categories.id))
    .leftJoin(accounts, eq(transactions.accountId, accounts.id))
    .leftJoin(rawMessages, eq(transactions.rawMessageId, rawMessages.id))
    .orderBy(desc(transactions.timestamp));

  const query = filters.search?.trim().toLowerCase() ?? '';
  const filtered = rows.filter((row) => {
    if (filters.includeExcluded === false && row.isExcluded) return false;
    if (filters.type && filters.type !== 'all' && row.type !== filters.type) return false;
    if (filters.categoryId && row.categoryId !== filters.categoryId) return false;
    if (filters.accountId && row.accountId !== filters.accountId) return false;
    if (filters.startDate && row.timestamp < filters.startDate) return false;
    if (filters.endDate && row.timestamp > filters.endDate) return false;
    if (query) {
      const hay = `${row.merchant} ${row.categoryName ?? ''} ${row.bankName ?? ''} ${row.notes ?? ''} ${row.referenceId ?? ''}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  const sliced = filters.limit ? filtered.slice(0, filters.limit) : filtered;
  return sliced.map((r) => ({
    ...r,
    categoryName: r.categoryName ?? 'Other',
    categoryIcon: r.categoryIcon ?? 'Sparkles',
    categoryColor: r.categoryColor ?? '#71717A',
    bankName: r.bankName ?? 'Unknown Bank',
    accountLast4: r.accountLast4 ?? '0000',
    rawSender: r.rawSender ?? null,
    rawBody: r.rawBody ?? null,
    rawSource: r.rawSource ?? null,
  }));
}

export interface CategoryBreakdownItem {
  categoryId: number;
  name: string;
  icon: string;
  color: string;
  spent: number;
  monthlyBudget: number;
  count: number;
  sharePercent: number;
}

export interface DailySpendPoint {
  dateMs: number;
  label: string;
  amount: number;
}

export interface DashboardSummary {
  monthSpend: number;
  prevMonthSpend: number;
  spendDeltaPercent: number | null;
  monthIncome: number;
  totalMonthlyBudget: number;
  budgetRemaining: number;
  budgetUsedPercent: number;
  transactionCount: number;
  dailyTrend: DailySpendPoint[];
  topCategories: CategoryBreakdownItem[];
  recentTransactions: TransactionDetailItem[];
}

export interface MonthlySpendTotals {
  monthSpend: number;
  prevMonthSpend: number;
  spendDeltaPercent: number | null;
  monthIncome: number;
  transactionCount: number;
}

export async function getMonthlySpendTotals(now = Date.now()): Promise<MonthlySpendTotals> {
  const currentDate = new Date(now);
  const monthStart = startOfMonthMs(currentDate);
  const monthEnd = endOfMonthMs(currentDate);
  const prevRange = previousMonthRangeMs(currentDate);

  const rows = await db
    .select({
      amount: transactions.amount,
      type: transactions.type,
      timestamp: transactions.timestamp,
      isExcluded: transactions.isExcluded,
    })
    .from(transactions)
    .where(gte(transactions.timestamp, prevRange.start));

  let monthSpend = 0;
  let prevMonthSpend = 0;
  let monthIncome = 0;
  let transactionCount = 0;

  for (const row of rows) {
    if (row.isExcluded) continue;
    if (row.timestamp >= monthStart && row.timestamp <= monthEnd) {
      if (row.type === 'debit') {
        monthSpend += row.amount;
        transactionCount++;
      } else {
        monthIncome += row.amount;
      }
    } else if (
      row.type === 'debit' &&
      row.timestamp >= prevRange.start &&
      row.timestamp <= prevRange.end
    ) {
      prevMonthSpend += row.amount;
    }
  }

  const spendDeltaPercent =
    prevMonthSpend > 0
      ? Math.round(((monthSpend - prevMonthSpend) / prevMonthSpend) * 1000) / 10
      : null;

  return {
    monthSpend: Math.round(monthSpend * 100) / 100,
    prevMonthSpend: Math.round(prevMonthSpend * 100) / 100,
    spendDeltaPercent,
    monthIncome: Math.round(monthIncome * 100) / 100,
    transactionCount,
  };
}

export async function getCategoryBreakdown(now = Date.now()): Promise<CategoryBreakdownItem[]> {
  await ensureBaseSeeds();
  const currentDate = new Date(now);
  const monthStart = startOfMonthMs(currentDate);
  const monthEnd = endOfMonthMs(currentDate);

  const [monthDebits, allCats] = await Promise.all([
    db
      .select({
        amount: transactions.amount,
        categoryId: transactions.categoryId,
        isExcluded: transactions.isExcluded,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.type, 'debit'),
          gte(transactions.timestamp, monthStart),
          lte(transactions.timestamp, monthEnd)
        )
      ),
    db.select().from(categories),
  ]);

  let totalSpend = 0;
  const catSpendMap = new Map<number, { spent: number; count: number }>();

  for (const row of monthDebits) {
    if (row.isExcluded) continue;
    totalSpend += row.amount;
    if (row.categoryId) {
      const prev = catSpendMap.get(row.categoryId) ?? { spent: 0, count: 0 };
      catSpendMap.set(row.categoryId, {
        spent: prev.spent + row.amount,
        count: prev.count + 1,
      });
    }
  }

  return allCats
    .map((cat) => {
      const stats = catSpendMap.get(cat.id) ?? { spent: 0, count: 0 };
      return {
        categoryId: cat.id,
        name: cat.name,
        icon: cat.icon,
        color: cat.color,
        spent: Math.round(stats.spent * 100) / 100,
        monthlyBudget: cat.monthlyBudget,
        count: stats.count,
        sharePercent: totalSpend > 0 ? Math.round((stats.spent / totalSpend) * 100) : 0,
      };
    })
    .filter((c) => c.spent > 0)
    .sort((a, b) => b.spent - a.spent);
}

export async function getRecentTransactions(
  limit = appConfig.db.recentTransactionsLimit
): Promise<TransactionDetailItem[]> {
  return getTransactionsWithDetails({ includeExcluded: true, limit });
}

export async function getDashboardSummary(now = Date.now()): Promise<DashboardSummary> {
  await ensureBaseSeeds();
  const trendDays = appConfig.analytics.dashboardTrendDays;
  const todayStart = startOfDayMs(now);

  const [totals, topCategories, recentTransactions, allCats, trendDebits] = await Promise.all([
    getMonthlySpendTotals(now),
    getCategoryBreakdown(now),
    getRecentTransactions(appConfig.db.recentTransactionsLimit),
    db.select().from(categories),
    db
      .select({
        amount: transactions.amount,
        timestamp: transactions.timestamp,
        isExcluded: transactions.isExcluded,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.type, 'debit'),
          gte(transactions.timestamp, daysAgoMs(trendDays - 1, todayStart))
        )
      ),
  ]);

  const dayBuckets = new Map<number, number>();
  for (let i = trendDays - 1; i >= 0; i--) {
    dayBuckets.set(todayStart - i * 86_400_000, 0);
  }

  for (const row of trendDebits) {
    if (row.isExcluded) continue;
    const bucketKey = startOfDayMs(row.timestamp);
    if (dayBuckets.has(bucketKey)) {
      dayBuckets.set(bucketKey, (dayBuckets.get(bucketKey) ?? 0) + row.amount);
    }
  }

  const totalMonthlyBudget = allCats.reduce((acc, c) => acc + (c.monthlyBudget || 0), 0);
  const budgetRemaining = Math.max(0, totalMonthlyBudget - totals.monthSpend);
  const budgetUsedPercent =
    totalMonthlyBudget > 0 ? Math.min(100, (totals.monthSpend / totalMonthlyBudget) * 100) : 0;

  const dailyTrend: DailySpendPoint[] = Array.from(dayBuckets.entries()).map(
    ([dateMs, amount]) => ({
      dateMs,
      label: formatShortDate(dateMs).split(' ')[0],
      amount: Math.round(amount * 100) / 100,
    })
  );

  return {
    monthSpend: totals.monthSpend,
    prevMonthSpend: totals.prevMonthSpend,
    spendDeltaPercent: totals.spendDeltaPercent,
    monthIncome: totals.monthIncome,
    totalMonthlyBudget,
    budgetRemaining: Math.round(budgetRemaining * 100) / 100,
    budgetUsedPercent,
    transactionCount: totals.transactionCount,
    dailyTrend,
    topCategories,
    recentTransactions,
  };
}

export interface MerchantSummary {
  merchant: string;
  totalSpent: number;
  count: number;
  lastTimestamp: number;
  categoryName?: string;
}

export interface RecurringSubscriptionItem {
  merchant: string;
  estimatedAmount: number;
  cadenceLabel: string;
  occurrences: number;
  categoryName: string;
  categoryColor: string;
  lastPaidAt: number;
}

export interface CategoryComparisonItem {
  categoryId: number;
  name: string;
  color: string;
  currentMonth: number;
  previousMonth: number;
  deltaPercent: number | null;
}

export interface SpendChannelBreakdownItem {
  key: string;
  label: string;
  subtitle: string;
  totalSpent: number;
  count: number;
  sharePercent: number;
  color: string;
}

export interface InsightsSummary {
  topMerchants: MerchantSummary[];
  recurringSubscriptions: RecurringSubscriptionItem[];
  categoryComparisons: CategoryComparisonItem[];
  spendChannels?: SpendChannelBreakdownItem[];
  creditCardRepaymentsTotal?: number;
  creditCardRepaymentsCount?: number;
}

export async function getInsightsSummary(now = Date.now()): Promise<InsightsSummary> {
  const currentDate = new Date(now);
  const monthStart = startOfMonthMs(currentDate);
  const monthEnd = endOfMonthMs(currentDate);
  const prevRange = previousMonthRangeMs(currentDate);

  const [allTxns, allCats] = await Promise.all([
    getTransactionsWithDetails({ includeExcluded: false, type: 'debit' }),
    db.select().from(categories),
  ]);

  const merchantMap = new Map<
    string,
    {
      displayName: string;
      total: number;
      count: number;
      lastTs: number;
      amounts: number[];
      timestamps: number[];
      categoryName: string;
      categoryColor: string;
    }
  >();

  const curCatMap = new Map<number, number>();
  const prevCatMap = new Map<number, number>();

  for (const txn of allTxns) {
    const key = txn.merchant.trim().toLowerCase();
    const existing = merchantMap.get(key) ?? {
      displayName: txn.merchant,
      total: 0,
      count: 0,
      lastTs: 0,
      amounts: [],
      timestamps: [],
      categoryName: txn.categoryName,
      categoryColor: txn.categoryColor,
    };
    existing.total += txn.amount;
    existing.count++;
    existing.lastTs = Math.max(existing.lastTs, txn.timestamp);
    existing.amounts.push(txn.amount);
    existing.timestamps.push(txn.timestamp);
    merchantMap.set(key, existing);

    if (txn.categoryId) {
      if (txn.timestamp >= monthStart && txn.timestamp <= monthEnd) {
        curCatMap.set(txn.categoryId, (curCatMap.get(txn.categoryId) ?? 0) + txn.amount);
      } else if (txn.timestamp >= prevRange.start && txn.timestamp <= prevRange.end) {
        prevCatMap.set(txn.categoryId, (prevCatMap.get(txn.categoryId) ?? 0) + txn.amount);
      }
    }
  }

  const topMerchants: MerchantSummary[] = Array.from(merchantMap.values())
    .map((m) => ({
      merchant: m.displayName,
      totalSpent: Math.round(m.total * 100) / 100,
      count: m.count,
      lastTimestamp: m.lastTs,
    }))
    .sort((a, b) => b.totalSpent - a.totalSpent)
    .slice(0, appConfig.analytics.insightsTopMerchantsLimit);

  const recurringSubscriptions: RecurringSubscriptionItem[] = [];
  for (const m of merchantMap.values()) {
    const isSubscriptionCat = m.categoryName.toLowerCase() === 'subscriptions';
    const hasRepeat = m.count >= appConfig.analytics.recurringMinimumOccurrences;
    if (!hasRepeat && !isSubscriptionCat) continue;

    const avg = m.total / m.count;
    const isConsistentAmount = m.amounts.every(
      (a) =>
        Math.abs(a - avg) <=
        Math.max(
          appConfig.analytics.recurringAmountAbsoluteTolerance,
          avg * appConfig.analytics.recurringAmountRelativeTolerance
        )
    );
    const spanDays =
      m.timestamps.length >= 2
        ? (Math.max(...m.timestamps) - Math.min(...m.timestamps)) / 86_400_000
        : 0;

    if (
      (hasRepeat && isConsistentAmount && spanDays >= appConfig.analytics.recurringMinimumSpanDays) ||
      isSubscriptionCat
    ) {
      recurringSubscriptions.push({
        merchant: m.displayName,
        estimatedAmount: Math.round(avg * 100) / 100,
        cadenceLabel:
          spanDays >= appConfig.analytics.monthlyCadenceMinimumSpanDays || isSubscriptionCat
            ? 'Monthly'
            : 'Recurring',
        occurrences: m.count,
        categoryName: m.categoryName,
        categoryColor: m.categoryColor,
        lastPaidAt: m.lastTs,
      });
    }
  }
  recurringSubscriptions.sort((a, b) => b.estimatedAmount - a.estimatedAmount);

  const categoryComparisons: CategoryComparisonItem[] = allCats
    .map((c) => {
      const currentMonth = Math.round((curCatMap.get(c.id) ?? 0) * 100) / 100;
      const previousMonth = Math.round((prevCatMap.get(c.id) ?? 0) * 100) / 100;
      const deltaPercent =
        previousMonth > 0
          ? Math.round(((currentMonth - previousMonth) / previousMonth) * 100)
          : null;
      return {
        categoryId: c.id,
        name: c.name,
        color: c.color,
        currentMonth,
        previousMonth,
        deltaPercent,
      };
    })
    .filter((c) => c.currentMonth > 0 || c.previousMonth > 0)
    .sort((a, b) => b.currentMonth - a.currentMonth);

  return {
    topMerchants,
    recurringSubscriptions,
    categoryComparisons,
  };
}

export async function updateTransactionCategory(
  id: number,
  categoryId: number,
  learnMerchant?: string
): Promise<void> {
  await updateTransactionDetails(
    id,
    { categoryId },
    learnMerchant ? { merchant: learnMerchant, categoryId } : undefined
  );
}

export async function toggleTransactionExcluded(
  id: number,
  explicitValue?: boolean
): Promise<boolean> {
  let nextValue = explicitValue;
  if (nextValue === undefined) {
    const existing = await db
      .select({ isExcluded: transactions.isExcluded })
      .from(transactions)
      .where(eq(transactions.id, id))
      .limit(1);
    nextValue = existing[0] ? !existing[0].isExcluded : true;
  }
  await updateTransactionDetails(id, { isExcluded: nextValue });
  return nextValue;
}

export async function updateTransactionDetails(
  id: number,
  patch: {
    categoryId?: number | null;
    notes?: string | null;
    isExcluded?: boolean;
    selfTransferStatus?: SelfTransferStatus;
  },
  learnRule?: { merchant: string; categoryId: number }
): Promise<void> {
  await db.update(transactions).set(patch).where(eq(transactions.id, id));

  if (learnRule) {
    const keyword = learnRule.merchant.trim().toLowerCase();
    if (keyword.length >= 2) {
      const existing = await db
        .select()
        .from(merchantRules)
        .where(eq(merchantRules.keyword, keyword))
        .limit(1);
      if (existing[0]) {
        await db
          .update(merchantRules)
          .set({ categoryId: learnRule.categoryId, isCustom: true })
          .where(eq(merchantRules.id, existing[0].id));
      } else {
        await db.insert(merchantRules).values({
          keyword,
          categoryId: learnRule.categoryId,
          isCustom: true,
        });
      }
    }
  }
}

/**
 * Resolves a suspected or ordinary transaction as either a confirmed Self Transfer
 * (excluded from Analytics spend/income) or explicitly Not a Self Transfer (counted in Analytics).
 */
export async function resolveSelfTransferStatus(
  transactionId: number,
  isSelfTransfer: boolean
): Promise<void> {
  if (isSelfTransfer) {
    const transferCat = await db
      .select({ id: categories.id })
      .from(categories)
      .where(eq(categories.name, 'Transfer'))
      .limit(1)
      .get();
    await db
      .update(transactions)
      .set({
        selfTransferStatus: 'confirmed',
        isExcluded: true,
        ...(transferCat ? { categoryId: transferCat.id } : {}),
      })
      .where(eq(transactions.id, transactionId));
    return;
  }

  await db
    .update(transactions)
    .set({
      selfTransferStatus: 'not_self_transfer',
      isExcluded: false,
    })
    .where(eq(transactions.id, transactionId));
}

export interface InboxData {
  messages: RawMessageRow[];
  counts: {
    personal: number;
    transaction: number;
    otp: number;
    bill: number;
    promo: number;
  };
}

export async function getTriageBucketMessages(
  bucket: 'personal' | 'transaction' | 'otp' | 'bill' | 'promo',
  now = Date.now()
): Promise<InboxData> {
  // Auto-archive OTPs after the configured expiry period.
  const otpCutoff = now - appConfig.parser.otpExpirationMinutes * 60_000;
  await db
    .update(rawMessages)
    .set({ isArchived: true })
    .where(
      and(
        eq(rawMessages.bucket, 'otp'),
        eq(rawMessages.isArchived, false),
        lte(rawMessages.receivedAt, otpCutoff)
      )
    );

  const all = await db
    .select()
    .from(rawMessages)
    .orderBy(desc(rawMessages.receivedAt));

  const counts = {
    personal: 0,
    transaction: 0,
    otp: 0,
    bill: 0,
    promo: 0,
  };

  for (const m of all) {
    if (m.bucket === 'otp') {
      if (!m.isArchived) counts.otp++;
    } else {
      counts[m.bucket]++;
    }
  }

  return {
    messages: all.filter((m) => m.bucket === bucket),
    counts,
  };
}

export const getInboxMessages = getTriageBucketMessages;

export async function setRawMessageArchived(id: number, archived: boolean): Promise<void> {
  await db
    .update(rawMessages)
    .set({ isArchived: archived })
    .where(eq(rawMessages.id, id));
}

export async function getAllCategories(): Promise<CategoryRow[]> {
  await ensureBaseSeeds();
  return db.select().from(categories);
}

export async function updateCategoryBudget(id: number, monthlyBudget: number): Promise<void> {
  await db
    .update(categories)
    .set({ monthlyBudget: Math.max(0, Math.round(monthlyBudget)) })
    .where(eq(categories.id, id));
}

export async function getAllAccounts(): Promise<AccountRow[]> {
  return db.select().from(accounts).orderBy(desc(accounts.updatedAt));
}

export async function getExportableTransactions(): Promise<ExportableTransaction[]> {
  const details = await getTransactionsWithDetails({ includeExcluded: true });
  return details.map((d) => ({
    id: d.id,
    timestamp: d.timestamp,
    type: d.type,
    amount: d.amount,
    currency: d.currency,
    merchant: d.merchant,
    categoryName: d.categoryName,
    paymentMethod: d.paymentMethod,
    bankName: d.bankName,
    accountLast4: d.accountLast4,
    referenceId: d.referenceId,
    isExcluded: d.isExcluded,
    notes: d.notes,
  }));
}

export async function getFullBackupData(): Promise<
  Omit<FullBackupPayload, 'version' | 'app' | 'exportedAt'>
> {
  const [cats, accts, rules, raw, txns] = await Promise.all([
    db.select().from(categories),
    db.select().from(accounts),
    db.select().from(merchantRules),
    db.select().from(rawMessages),
    db.select().from(transactions),
  ]);
  return {
    categories: cats,
    accounts: accts,
    merchantRules: rules,
    rawMessages: raw,
    transactions: txns,
  };
}

export async function restoreFullBackupData(payload: FullBackupPayload): Promise<void> {
  db.transaction((tx) => {
    tx.delete(transactions).run();
    tx.delete(merchantRules).run();
    tx.delete(rawMessages).run();
    tx.delete(accounts).run();
    tx.delete(categories).run();

    if (payload.categories.length > 0) {
      tx.insert(categories).values(payload.categories).run();
    }
    if (payload.accounts.length > 0) {
      tx.insert(accounts).values(payload.accounts).run();
    }
    if (payload.rawMessages.length > 0) {
      tx.insert(rawMessages)
        .values(
          payload.rawMessages.map((r) => ({
            ...r,
            isStarred: Boolean(r.isStarred),
          }))
        )
        .run();
    }
    if (payload.merchantRules.length > 0) {
      tx.insert(merchantRules).values(payload.merchantRules).run();
    }
    if (payload.transactions.length > 0) {
      tx.insert(transactions)
        .values(
          payload.transactions.map((t) => ({
            ...t,
            selfTransferStatus: t.selfTransferStatus ?? 'none',
          }))
        )
        .run();
    }
  });
}

export async function clearAllUserData(): Promise<void> {
  db.transaction((tx) => {
    tx.delete(transactions).run();
    tx.delete(rawMessages).run();
    tx.delete(accounts).run();
    tx.delete(merchantRules).where(eq(merchantRules.isCustom, true)).run();
  });
  await ensureBaseSeeds();
}

export const CURRENT_PARSER_MIGRATION_VERSION = 4;

/**
 * Re-parses previously ingested transactions against improved regex/merchant/categorizer rules
 * while preserving user notes and custom merchant rules, and removes false-positive non-transactions.
 */
export async function runParserReclassificationMigration(): Promise<{
  updated: number;
  removed: number;
}> {
  await ensureBaseSeeds();

  let updated = 0;
  let removed = 0;

  db.transaction((tx) => {
    const allCats = tx.select().from(categories).all();
    const allRules = tx.select().from(merchantRules).all();

    const joinedRows = tx
      .select({
        txnId: transactions.id,
        rawMessageId: transactions.rawMessageId,
        notes: transactions.notes,
        amount: transactions.amount,
        type: transactions.type,
        merchant: transactions.merchant,
        categoryId: transactions.categoryId,
        paymentMethod: transactions.paymentMethod,
        accountId: transactions.accountId,
        referenceId: transactions.referenceId,
        sender: rawMessages.sender,
        body: rawMessages.body,
        source: rawMessages.source,
        receivedAt: rawMessages.receivedAt,
        direction: rawMessages.direction,
      })
      .from(transactions)
      .innerJoin(rawMessages, eq(transactions.rawMessageId, rawMessages.id))
      .all();

    for (const row of joinedRows) {
      if (row.direction === 'outbound') continue;
      const reparsed = parseMessage({
        source: row.source,
        sender: row.sender,
        body: row.body,
        receivedAt: row.receivedAt,
        direction: row.direction,
      });

      if (reparsed.bucket !== 'transaction' || !reparsed.transaction) {
        if (!row.notes) {
          tx.delete(transactions).where(eq(transactions.id, row.txnId)).run();
          tx.update(rawMessages)
            .set({ bucket: reparsed.bucket, isParsed: false })
            .where(eq(rawMessages.id, row.rawMessageId!))
            .run();
          removed++;
        }
        continue;
      }

      const parsed = reparsed.transaction;
      const nextCatId = resolveCategoryId(
        parsed.merchant,
        row.body,
        parsed.type,
        allRules,
        allCats
      );

      const nextAccountId =
        parsed.bankName !== 'Bank / UPI'
          ? upsertAccountSync(
              tx,
              parsed.bankName,
              parsed.accountLast4,
              parsed.accountType ?? 'bank',
              parsed.balance,
              parsed.timestamp
            )
          : row.accountId;

      if (
        row.amount !== parsed.amount ||
        row.type !== parsed.type ||
        row.merchant !== parsed.merchant ||
        row.categoryId !== nextCatId ||
        row.paymentMethod !== parsed.paymentMethod ||
        row.accountId !== nextAccountId ||
        row.referenceId !== (parsed.referenceId ?? row.referenceId)
      ) {
        tx.update(transactions)
          .set({
            amount: parsed.amount,
            type: parsed.type,
            merchant: parsed.merchant,
            categoryId: nextCatId,
            paymentMethod: parsed.paymentMethod,
            accountId: nextAccountId,
            referenceId: parsed.referenceId ?? row.referenceId,
          })
          .where(eq(transactions.id, row.txnId))
          .run();
        updated++;
      }
    }

    // Backfill self-transfer statuses (explicit heuristics + paired cross-account debit/credit)
    const catNameById = new Map(allCats.map((c) => [c.id, c.name]));
    const transferCatId = allCats.find((c) => c.name.toLowerCase() === 'transfer')?.id ?? null;

    const allTxns = tx
      .select({
        id: transactions.id,
        amount: transactions.amount,
        type: transactions.type,
        merchant: transactions.merchant,
        categoryId: transactions.categoryId,
        accountId: transactions.accountId,
        referenceId: transactions.referenceId,
        timestamp: transactions.timestamp,
        isExcluded: transactions.isExcluded,
        selfTransferStatus: transactions.selfTransferStatus,
        rawBody: rawMessages.body,
      })
      .from(transactions)
      .leftJoin(rawMessages, eq(transactions.rawMessageId, rawMessages.id))
      .all();

    const { confirmedIds, suspectedIds } = findPairedSelfTransfers(
      allTxns.map((t) => ({
        id: t.id,
        amount: t.amount,
        type: t.type,
        timestamp: t.timestamp,
        accountId: t.accountId,
        referenceId: t.referenceId,
        merchant: t.merchant,
        categoryName: t.categoryId ? catNameById.get(t.categoryId) ?? null : null,
        rawBody: t.rawBody,
        selfTransferStatus: t.selfTransferStatus,
      }))
    );

    for (const t of allTxns) {
      if (t.selfTransferStatus === 'not_self_transfer') continue;

      const heuristic = classifySelfTransferHeuristic({
        merchant: t.merchant,
        body: t.rawBody,
        type: t.type,
        categoryName: t.categoryId ? catNameById.get(t.categoryId) ?? null : null,
      });

      const nextStatus: SelfTransferStatus =
        confirmedIds.has(t.id) || heuristic === 'confirmed'
          ? 'confirmed'
          : suspectedIds.has(t.id) || heuristic === 'suspected'
            ? 'suspected'
            : t.selfTransferStatus;

      if (nextStatus !== t.selfTransferStatus) {
        const nextExcluded = nextStatus === 'confirmed' ? true : t.isExcluded;
        const nextCat = nextStatus === 'confirmed' && transferCatId ? transferCatId : t.categoryId;
        tx.update(transactions)
          .set({
            selfTransferStatus: nextStatus,
            isExcluded: nextExcluded,
            categoryId: nextCat,
          })
          .where(eq(transactions.id, t.id))
          .run();
        updated++;
      }
    }
  });

  return { updated, removed };
}

export interface EmergencyAlertRawRecord {
  id: number;
  sender: string;
  body: string;
  receivedAt: number;
  systemSmsId: string | null;
}

export async function getEmergencyAlertRawMessages(): Promise<EmergencyAlertRawRecord[]> {
  const prefilter = or(
    sql`instr(lower(${rawMessages.sender}), 'ndma') > 0`,
    sql`instr(lower(${rawMessages.sender}), 'sdma') > 0`,
    sql`instr(lower(${rawMessages.sender}), 'sachet') > 0`,
    sql`instr(lower(${rawMessages.sender}), 'broadcast') > 0`,
    sql`instr(lower(${rawMessages.sender}), 'emergency') > 0`,
    sql`instr(lower(${rawMessages.sender}), 'gov') > 0`,
    inArray(rawMessages.sender, ['112', '1070', '1077', '1078']),
    sql`instr(lower(${rawMessages.body}), 'emergency alert') > 0`,
    sql`instr(lower(${rawMessages.body}), 'extreme alert') > 0`,
    sql`instr(lower(${rawMessages.body}), 'severe alert') > 0`,
    sql`instr(lower(${rawMessages.body}), 'presidential alert') > 0`,
    sql`instr(lower(${rawMessages.body}), 'national alert') > 0`,
    sql`instr(lower(${rawMessages.body}), 'public safety alert') > 0`,
    sql`instr(lower(${rawMessages.body}), 'amber alert') > 0`,
    sql`instr(lower(${rawMessages.body}), 'cell broadcast') > 0`,
    sql`instr(lower(${rawMessages.body}), 'disaster management') > 0`,
    sql`instr(lower(${rawMessages.body}), 'telecommunications') > 0`,
    sql`instr(lower(${rawMessages.body}), 'sachet') > 0`,
    sql`instr(lower(${rawMessages.body}), 'ndma') > 0`,
    sql`instr(lower(${rawMessages.body}), 'tsunami') > 0`,
    sql`instr(lower(${rawMessages.body}), 'earthquake') > 0`,
    sql`instr(lower(${rawMessages.body}), 'flash flood') > 0`,
    sql`instr(lower(${rawMessages.body}), 'cyclone') > 0`,
    sql`instr(lower(${rawMessages.body}), 'landslide') > 0`
  );

  const rows = await db
    .select({
      id: rawMessages.id,
      sender: rawMessages.sender,
      body: rawMessages.body,
      receivedAt: rawMessages.receivedAt,
      systemSmsId: rawMessages.systemSmsId,
    })
    .from(rawMessages)
    .where(and(eq(rawMessages.direction, 'inbound'), prefilter))
    .orderBy(desc(rawMessages.receivedAt))
    .limit(appConfig.db.emergencyAlertScanLimit);

  return rows.filter((row) => isEmergencyAlertMessage(row.sender, row.body));
}
