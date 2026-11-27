export type MessageSource = 'sms' | 'notification';
export type MessageBucket = 'transaction' | 'otp' | 'bill' | 'promo';
export type TransactionType = 'debit' | 'credit';
export type PaymentMethod = 'UPI' | 'Card' | 'NetBanking' | 'ATM' | 'Wallet' | 'Unknown';
export type AccountType = 'bank' | 'credit_card' | 'wallet';

export interface RawInputMessage {
  source: MessageSource;
  sender: string;
  body: string;
  receivedAt: number;
  packageName?: string;
}

export interface ParsedTransaction {
  amount: number;
  currency: string;
  type: TransactionType;
  merchant: string;
  paymentMethod: PaymentMethod;
  bankName: string;
  accountLast4?: string;
  accountType?: AccountType;
  balance?: number;
  referenceId?: string;
  timestamp: number;
  confidence: number;
  matchedBankId: string;
}

export interface OtpExtract {
  code: string;
  purpose?: string;
  expiresAt: number;
}

export interface BillExtract {
  amount?: number;
  minDue?: number;
  dueDate?: string;
  issuer?: string;
}

export interface ParseResult {
  bucket: MessageBucket;
  transaction?: ParsedTransaction;
  otp?: OtpExtract;
  bill?: BillExtract;
  reason: string;
  matchedParserId?: string;
}

export interface BankParser {
  id: string;
  bankName: string;
  senderPatterns: RegExp[];
  packagePatterns?: string[];
  bodyKeywords?: RegExp[];
  parse: (msg: RawInputMessage) => ParsedTransaction | null;
}
