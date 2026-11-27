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
    'zepto',
    'instamart',
    'bigbasket',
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
    'cafe',
    'bakery',
    'restaurant',
    'dining',
    'bistro',
    'pizza',
    'biryani',
  ],
  Travel: [
    'uber',
    'ola',
    'rapido',
    'namma yatri',
    'irctc',
    'indigo',
    'air india',
    'vistara',
    'akasa',
    'redbus',
    'makemytrip',
    'goibibo',
    'metro',
    'fastag',
    'hpcl',
    'bpcl',
    'iocl',
    'indian oil',
    'shell',
    'petrol',
    'fuel',
    'parking',
  ],
  Shopping: [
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
  ],
  Bills: [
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
    'cred bill',
    'water bill',
  ],
  Subscriptions: [
    'netflix',
    'spotify',
    'youtube',
    'prime video',
    'hotstar',
    'jiohotstar',
    'apple.com/bill',
    'google one',
    'icloud',
    'chatgpt',
    'openai',
    'claude',
    'github',
    'notion',
    'figma',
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
  ],
  Salary: ['salary', 'payroll', 'dividend', 'interest credited', 'bonus'],
};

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

  // Sort custom overrides first, then longest keyword first for specificity.
  const sorted = [...rules].sort((a, b) => {
    if (a.isCustom !== b.isCustom) {
      return a.isCustom ? -1 : 1;
    }
    return b.keyword.length - a.keyword.length;
  });

  for (const rule of sorted) {
    const kw = rule.keyword.trim().toLowerCase();
    if (kw && haystack.includes(kw)) {
      return rule.categoryId;
    }
  }

  // Fallback to default keyword table if DB rules are not provided/incomplete
  const byName = new Map(categories.map((c) => [c.name.toLowerCase(), c.id]));
  for (const [catName, keywords] of Object.entries(DEFAULT_CATEGORY_KEYWORDS)) {
    for (const kw of keywords) {
      if (haystack.includes(kw)) {
        const id = byName.get(catName.toLowerCase());
        if (id !== undefined) {
          return id;
        }
      }
    }
  }

  if (type === 'credit') {
    return byName.get('salary') ?? byName.get('other') ?? null;
  }
  return byName.get('other') ?? null;
}
