import type {
  AccountRow,
  CategoryRow,
  MerchantRuleRow,
  RawMessageRow,
  TransactionRow,
} from '@/db/schema';

export interface ExportableTransaction {
  id: number;
  timestamp: number;
  type: 'debit' | 'credit';
  amount: number;
  currency: string;
  merchant: string;
  categoryName: string;
  paymentMethod: string;
  bankName: string;
  accountLast4: string;
  referenceId: string | null;
  isExcluded: boolean;
  notes: string | null;
}

export interface FullBackupPayload {
  version: 1;
  app: 'openSMS';
  exportedAt: number;
  categories: CategoryRow[];
  accounts: AccountRow[];
  merchantRules: MerchantRuleRow[];
  rawMessages: RawMessageRow[];
  transactions: TransactionRow[];
}

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  // Mitigate spreadsheet formula injection while preserving plain numbers and dates.
  const formulaSafe = /^[=+\-@\t\r]/.test(str) && typeof value !== 'number' ? `'${str}` : str;
  if (/[",\n\r]/.test(formulaSafe)) {
    return `"${formulaSafe.replace(/"/g, '""')}"`;
  }
  return formulaSafe;
}

export function transactionsToCsv(rows: ExportableTransaction[]): string {
  const headers = [
    'ID',
    'ISO Date',
    'Type',
    'Amount',
    'Currency',
    'Merchant',
    'Category',
    'Payment Method',
    'Bank',
    'Account Last4',
    'Reference ID',
    'Excluded',
    'Notes',
  ];

  const lines = [headers.join(',')];
  for (const row of rows) {
    lines.push(
      [
        row.id,
        new Date(row.timestamp).toISOString(),
        row.type,
        row.amount.toFixed(2),
        row.currency,
        row.merchant,
        row.categoryName,
        row.paymentMethod,
        row.bankName,
        row.accountLast4,
        row.referenceId ?? '',
        row.isExcluded ? 'true' : 'false',
        row.notes ?? '',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }
  return lines.join('\n');
}

export function createBackupPayload(data: Omit<FullBackupPayload, 'version' | 'app' | 'exportedAt'>): string {
  const payload: FullBackupPayload = {
    version: 1,
    app: 'openSMS',
    exportedAt: Date.now(),
    ...data,
  };
  return JSON.stringify(payload, null, 2);
}

export function parseBackupPayload(jsonText: string): FullBackupPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('Backup file is not valid JSON.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid backup structure.');
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.app !== 'openSMS' || obj.version !== 1) {
    throw new Error('Unsupported backup format or version.');
  }

  const arrayKeys = [
    'categories',
    'accounts',
    'merchantRules',
    'rawMessages',
    'transactions',
  ] as const;

  for (const key of arrayKeys) {
    if (!Array.isArray(obj[key])) {
      throw new Error(`Backup is missing "${key}" array.`);
    }
  }

  return parsed as FullBackupPayload;
}
