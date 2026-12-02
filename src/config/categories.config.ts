export interface DefaultCategorySpec {
  name: string;
  icon: string;
  color: string;
  monthlyBudget: number;
}

export const CATEGORIES_CONFIG = {
  defaults: [
    { name: 'Food', icon: 'Utensils', color: '#10B981', monthlyBudget: 8000 },
    { name: 'Travel', icon: 'Car', color: '#3B82F6', monthlyBudget: 5000 },
    { name: 'Shopping', icon: 'ShoppingBag', color: '#8B5CF6', monthlyBudget: 10000 },
    { name: 'Bills', icon: 'Receipt', color: '#F59E0B', monthlyBudget: 7000 },
    { name: 'Subscriptions', icon: 'Repeat', color: '#EC4899', monthlyBudget: 2500 },
    { name: 'Transfer', icon: 'ArrowLeftRight', color: '#64748B', monthlyBudget: 0 },
    { name: 'Salary', icon: 'Briefcase', color: '#059669', monthlyBudget: 0 },
    { name: 'Other', icon: 'Sparkles', color: '#71717A', monthlyBudget: 4000 },
  ] satisfies DefaultCategorySpec[],
  keywords: {
    Food: [
      'swiggy', 'zomato', 'blinkit', 'blink commerce', 'zepto', 'instamart', 'bigbasket',
      'licious', 'dominos', 'starbucks', 'blue tokai', 'third wave', 'chai point',
      'mcdonald', 'kfc', 'burger king', 'haldiram', 'eatfit', 'daalchini', 'bikaner',
      'cafe', 'bakery', 'restaurant', 'dining', 'bistro', 'pizza', 'biryani', 'bhura food',
      'vegetable', 'fruits', 'multi grain', 'wholesale store', 'general store', 'kirana',
    ],
    Travel: [
      'uber', 'ola', 'rapido', 'namma yatri', 'irctc', 'indian railways', 'indigo',
      'air india', 'vistara', 'akasa', 'redbus', 'makemytrip', 'goibibo', 'metro',
      'noida metro', 'fastag', 'hpcl', 'bpcl', 'iocl', 'indian oil', 'shell', 'petrol',
      'fuel', 'service station', 'kisan seva kendra', 'parking',
    ],
    Shopping: [
      'amazonpay', 'amazon pay', 'amazon', 'flipkart', 'myntra', 'ajio', 'nykaa', 'meesho',
      'tatacliq', 'croma', 'reliance digital', 'decathlon', 'ikea', 'uniqlo', 'zara',
      'dmart', 'apple store', 'supermarket', 'pay later', 'axio pay later',
    ],
    Bills: [
      'mobile recharge', 'prepaid recharge', 'phone recharge', 'airtime recharge',
      'mobile top up', 'prepaid top up', 'credit card payment', 'cred club', 'dreamplug',
      'credpay', 'cred bill', 'bharti airt',
      'airtel', 'jio', 'vodafone', 'vi prepaid', 'bsnl', 'act fibernet', 'hathway', 'bescom',
      'tata power', 'adani electricity', 'mahavitaran', 'piped gas', 'indane', 'hp gas',
      'bharat gas', 'electricity', 'broadband', 'rent', 'nobroker', 'water bill',
      'amity directorate',
    ],
    Subscriptions: [
      'netflix', 'spotify', 'jiosaavn', 'youtube', 'youtube premium', 'youtube music',
      'prime video', 'amazon prime', 'hotstar', 'jiohotstar', 'sonyliv', 'sony liv', 'zee5',
      'audible', 'kindle', 'apple.com/bill', 'apple services', 'itunes', 'google one',
      'google play', 'play store', 'google cloud', 'aws india', 'spaceship', 'icloud',
      'chatgpt', 'openai', 'claude', 'anthropic', 'cursor', 'perplexity', 'midjourney',
      'github', 'notion', 'figma', 'canva', 'adobe', 'microsoft', 'dropbox', 'hostinger',
      'godaddy', 'cloudflare', 'vercel', 'digitalocean', 'hetzner', 'discord', 'linkedin',
      'swiggy one', 'zomato gold', 'naukri', 'speakx', 'cult.fit', 'gym',
    ],
    Transfer: [
      'self transfer', 'to self', 'self a/c', 'own account', 'internal transfer', 'wallet load',
      'cred wallet', 'lendenclub', 'acct xx',
    ],
    Salary: [
      'salary', 'payroll', 'stipend', 'dividend', 'interest credited', 'monthly interest',
      'bonus credited',
    ],
  } satisfies Record<string, string[]>,
};
