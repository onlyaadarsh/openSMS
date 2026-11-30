import type { TransactionType } from './types';

export interface DefaultCategorySpec {
  name: string;
  icon: string;
  color: string;
  monthlyBudget: number;
}

export const DEFAULT_CATEGORIES: DefaultCategorySpec[] = [
  { name: 'Food', icon: 'Utensils', color: '#10B981', monthlyBudget: 8000 },
  { name: 'Travel', icon: 'Car', color: '#3B82F6', monthlyBudget: 5000 },
  { name: 'Shopping', icon: 'ShoppingBag', color: '#8B5CF6', monthlyBudget: 10000 },
  { name: 'Bills', icon: 'Receipt', color: '#F59E0B', monthlyBudget: 7000 },
  { name: 'Subscriptions', icon: 'Repeat', color: '#EC4899', monthlyBudget: 2500 },
  { name: 'Transfer', icon: 'ArrowLeftRight', color: '#64748B', monthlyBudget: 0 },
  { name: 'Salary', icon: 'Briefcase', color: '#059669', monthlyBudget: 0 },
  { name: 'Other', icon: 'Sparkles', color: '#71717A', monthlyBudget: 4000 },
];

export const DEFAULT_CATEGORY_KEYWORDS: Record<string, string[]> = {
  Food: [
    'swiggy',
    'zomato',
    'blinkit',
    'blink commerce',
    'zepto',
    'instamart',
    'bigbasket',
    'licious',
    'dominos',
    'starbucks',
    'blue tokai',
    'third wave',
    'chai point',
    'mcdonald',
    'kfc',
    'burger king',
    'haldiram',
    'eatfit',
    'daalchini',
    'bikaner',
    'cafe',
    'bakery',
    'restaurant',
    'dining',
    'bistro',
    'pizza',
    'biryani',
    'bhura food',
    'vegetable',
    'fruits',
    'multi grain',
    'wholesale store',
    'general store',
    'kirana',
  ],
  Travel: [
    'uber',
    'ola',
    'rapido',
    'namma yatri',
    'irctc',
    'indian railways',
    'indigo',
    'air india',
    'vistara',
    'akasa',
    'redbus',
    'makemytrip',
    'goibibo',
    'metro',
    'noida metro',
    'fastag',
    'hpcl',
    'bpcl',
    'iocl',
    'indian oil',
    'shell',
    'petrol',
    'fuel',
    'service station',
    'kisan seva kendra',
    'parking',
  ],
  Shopping: [
    'amazonpay',
    'amazon pay',
    'amazon',
    'flipkart',
    'myntra',
    'ajio',
    'nykaa',
    'meesho',
    'tatacliq',
    'croma',
    'reliance digital',
    'decathlon',
    'ikea',
    'uniqlo',
    'zara',
    'dmart',
    'apple store',
    'supermarket',
    'pay later',
    'axio pay later',
  ],
  Bills: [
    'credit card payment',
    'cred club',
    'dreamplug',
    'credpay',
    'cred bill',
    'bharti airt',
    'airtel',
    'jio',
    'vodafone',
    'vi prepaid',
    'bsnl',
    'act fibernet',
    'hathway',
    'bescom',
    'tata power',
    'adani electricity',
    'mahavitaran',
    'piped gas',
    'indane',
    'hp gas',
    'bharat gas',
    'electricity',
    'broadband',
    'rent',
    'nobroker',
    'water bill',
    'amity directorate',
  ],
  Subscriptions: [
    'netflix',
    'spotify',
    'jiosaavn',
    'youtube',
    'youtube premium',
    'youtube music',
    'prime video',
    'amazon prime',
    'hotstar',
    'jiohotstar',
    'sonyliv',
    'sony liv',
    'zee5',
    'audible',
    'kindle',
    'apple.com/bill',
    'apple services',
    'itunes',
    'google one',
    'google play',
    'play store',
    'google cloud',
    'aws india',
    'spaceship',
    'icloud',
    'chatgpt',
    'openai',
    'claude',
    'anthropic',
    'cursor',
    'perplexity',
    'midjourney',
    'github',
    'notion',
    'figma',
    'canva',
    'adobe',
    'microsoft',
    'dropbox',
    'hostinger',
    'godaddy',
    'cloudflare',
    'vercel',
    'digitalocean',
    'hetzner',
    'discord',
    'linkedin',
    'swiggy one',
    'zomato gold',
    'naukri',
    'speakx',
    'cult.fit',
    'gym',
  ],
  Transfer: [
    'self transfer',
    'to self',
    'self a/c',
    'own account',
    'internal transfer',
    'wallet load',
    'cred wallet',
    'lendenclub',
    'acct xx',
  ],
  Salary: ['salary', 'payroll', 'stipend', 'dividend', 'interest credited', 'monthly interest', 'bonus credited'],
};

const CREDIT_CARD_BILL_RE =
  /(?:\b(?:payment|repayment|overdue\s+payment)\b[^.\n]{0,80}\b(?:credit\s*card|card\s+account|levelup\s*cc)\b|\b(?:thank\s+you\s+for\s+(?:your\s+)?payment|payment\s+of|repayment\s+of)[^.\n]{0,80}\btowards\s+your\s+[a-z0-9 ]*?(?:credit\s*card|levelup\s*cc)\b|^\s*(?:axis\s+bank|hdfc|icici|kotak|sbi|slice|idfc|cub)\s+credit\s*card\b|\bcred\s*club\b|\bdreamplug\b|\bcredpay)/i;

const SUBSCRIPTION_BRAND_OR_MANDATE_RE =
  /\b(?:netflix|spotify|jiosaavn|youtube\s*(?:premium|music)?|prime\s*video|amazon\s*prime|jiohotstar|hotstar|sony\s*liv|sonyliv|zee5|audible|apple\.com\/bill|apple\s+services|itunes|google\s*one|google\s*play|play\s*store|google\s*cloud|icloud|chatgpt|openai|claude|anthropic|cursor|perplexity|midjourney|github|notion|figma|canva|adobe|dropbox|hostinger|godaddy|cloudflare|vercel|digitalocean|hetzner|swiggy\s*one|zomato\s*gold|cult\.?fit|speakx)\b|\b(?:auto[\s-]?pay|e[\s-]?mandate|upi[\s-]?mandate|standing\s+instruction|si\s+debit|auto[\s-]?renew(?:al|ed)?|subscription\s+(?:renewed|charge|fee|plan|payment)|membership\s+(?:fee|plan|renew(?:ed|al)?)|recurring\s+(?:payment|charge|mandate))\b/i;

const SALARY_CREDIT_RE =
  /\b(?:salary|payroll|stipend|wages|sal[\s*_-]*(?:cr|credit)|dividend|monthly\s+interest|interest\s+credited)\b/i;

const ICICI_PAYROLL_CMS_RE = /\binfo\s+cms\*\s*cms\d+\*/i;
const LOAN_PLCC_RE = /\b(?:plcc|cc\s+icici\s+plcc|loan\s+disburs|pay\s*later)\b/i;

const TRANSFER_CONTEXT_RE =
  /(?:^acct\s+[*xX]*\d{3,4}$|&\s*acct\s+[*xX]*\d{3,4}\s+credited|\bself\s+transfer\b|\bto\s+self\b|\blinked\s+to\s+mobile\b|\bcred\s+wallet\b|\bupdate\s+from\s+cred\s+wallet\b|\blendenclub\b|\bgroww\s+withdraw\b)/i;

const P2P_CREDIT_CONTEXT_RE =
  /\b(?:credited\s+(?:with|for)\s+(?:₹|rs\.?|inr)\s*[\d,.]+\s+on\s+\S+\s+from|received\s+(?:₹|rs\.?|inr)\s*[\d,.]+\s+from|received\s+in\s+(?:slice\s+)?a\/c\b[^.\n]{0,40}\bfrom|credited\s+with\s+(?:₹|rs\.?|inr)\s*[\d,.]+\s+by\s+neft\s+from)\b/i;

export interface CategoryRuleEntry {
  keyword: string;
  categoryId: number;
  isCustom: boolean;
}

export interface CategoryLookup {
  id: number;
  name: string;
}

export function resolveCategoryId(
  merchant: string,
  rawBody: string,
  type: TransactionType,
  rules: CategoryRuleEntry[],
  categories: CategoryLookup[]
): number | null {
  const haystack = `${merchant} ${rawBody}`.toLowerCase();
  const byName = new Map(categories.map((c) => [c.name.toLowerCase(), c.id]));

  // 1. User-taught custom rules always take highest priority (longest match first)
  const customRules = rules
    .filter((r) => r.isCustom)
    .sort((a, b) => b.keyword.length - a.keyword.length);

  for (const rule of customRules) {
    const kw = rule.keyword.trim().toLowerCase();
    if (kw && haystack.includes(kw)) {
      return rule.categoryId;
    }
  }

  // 2. Semantic transaction-type & banking-template rules (credit card bills, payroll salary, wallet/P2P transfers)
  if (CREDIT_CARD_BILL_RE.test(merchant) || CREDIT_CARD_BILL_RE.test(haystack)) {
    const billsId = byName.get('bills');
    if (billsId !== undefined) return billsId;
  }

  if (TRANSFER_CONTEXT_RE.test(merchant) || TRANSFER_CONTEXT_RE.test(haystack)) {
    const transferId = byName.get('transfer');
    if (transferId !== undefined) return transferId;
  }

  if (
    type === 'debit' &&
    (SUBSCRIPTION_BRAND_OR_MANDATE_RE.test(merchant) ||
      SUBSCRIPTION_BRAND_OR_MANDATE_RE.test(haystack))
  ) {
    const subId = byName.get('subscriptions');
    if (subId !== undefined) return subId;
  }

  if (type === 'credit' && (SALARY_CREDIT_RE.test(haystack) || ICICI_PAYROLL_CMS_RE.test(haystack)) && !LOAN_PLCC_RE.test(haystack)) {
    const salaryId = byName.get('salary');
    if (salaryId !== undefined) return salaryId;
  }

  // 3. Built-in / synced merchant keyword rules (prefer merchant name match first so refunds match the store, e.g. Zomato/Blinkit)
  const defaultRules = rules
    .filter((r) => !r.isCustom)
    .sort((a, b) => b.keyword.length - a.keyword.length);

  const merchantLower = merchant.toLowerCase();
  for (const rule of defaultRules) {
    const kw = rule.keyword.trim().toLowerCase();
    if (kw && merchantLower.includes(kw)) {
      return rule.categoryId;
    }
  }

  for (const [catName, keywords] of Object.entries(DEFAULT_CATEGORY_KEYWORDS)) {
    for (const kw of keywords) {
      if (merchantLower.includes(kw)) {
        const id = byName.get(catName.toLowerCase());
        if (id !== undefined) return id;
      }
    }
  }

  // 4. Body-level keyword rules (longest keyword first)
  for (const rule of defaultRules) {
    const kw = rule.keyword.trim().toLowerCase();
    if (kw && haystack.includes(kw)) {
      return rule.categoryId;
    }
  }

  // Sort hardcoded categories by longest keyword globally so specific keywords like "jiosaavn" beat "jio"
  const sortedStaticEntries: Array<{ kw: string; catName: string }> = [];
  for (const [catName, keywords] of Object.entries(DEFAULT_CATEGORY_KEYWORDS)) {
    for (const kw of keywords) {
      sortedStaticEntries.push({ kw: kw.toLowerCase(), catName: catName.toLowerCase() });
    }
  }
  sortedStaticEntries.sort((a, b) => b.kw.length - a.kw.length);

  for (const entry of sortedStaticEntries) {
    if (haystack.includes(entry.kw)) {
      const id = byName.get(entry.catName);
      if (id !== undefined) return id;
    }
  }

  // 5. Credits without an explicit salary/payroll marker: P2P incoming transfers go to Transfer; others go to Other (never Salary).
  if (type === 'credit') {
    if (P2P_CREDIT_CONTEXT_RE.test(haystack)) {
      const transferId = byName.get('transfer');
      if (transferId !== undefined) return transferId;
    }
    return byName.get('other') ?? null;
  }

  return byName.get('other') ?? null;
}
