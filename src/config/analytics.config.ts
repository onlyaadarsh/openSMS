export const ANALYTICS_CONFIG = {
  creditCardBillPaymentMerchantPattern:
    '\\b(?:cred\\s*club|dreamplug|credpay|credit\\s*card|cc\\s*bill)\\b',
  knownSubscriptionMerchantPattern:
    '\\b(?:netflix|spotify|jiosaavn|youtube\\s*(?:premium|music)?|prime\\s*video|amazon\\s*prime|jiohotstar|hotstar|sony\\s*liv|sonyliv|zee5|audible|kindle|apple\\.com\\/bill|apple\\s+services|apple\\s+media|itunes|icloud\\+?|google\\s*one|google\\s*play|play\\s*store|google\\s*cloud|aws|spaceship|chatgpt|openai|claude|anthropic|cursor|perplexity|midjourney|github|notion|figma|canva|adobe|microsoft|dropbox|hostinger|godaddy|cloudflare|vercel|digitalocean|hetzner|discord|linkedin|swiggy\\s*one|zomato\\s*gold|cult\\.?fit|speakx|naukri)\\b',
  mandateOrSubscriptionSmsPattern:
    '\\b(?:subscription|auto[\\s-]?pay|e[\\s-]?mandate|upi[\\s-]?mandate|standing\\s+instruction|si\\s+debit|auto[\\s-]?renew(?:al|ed)?|membership\\s+(?:fee|plan|renew(?:ed|al)?)|recurring\\s+(?:payment|charge|mandate)|nach\\s+debit|monthly\\s+plan|annual\\s+plan|yearly\\s+plan)\\b',
  dashboardTrendDays: 14,
  dashboardTopMerchantsLimit: 8,
  topCategoriesDisplayLimit: 5,
  insightsTopMerchantsLimit: 6,
  recurringMinimumOccurrences: 2,
  recurringMinimumSpanDays: 18,
  monthlyCadenceMinimumSpanDays: 20,
  recurringAmountAbsoluteTolerance: 50,
  recurringAmountRelativeTolerance: 0.15,
  monthlyCadenceMinimumDays: 24,
  monthlyCadenceMaximumDays: 36,
  monthlyCadenceDayTolerance: 5,
  weeklyCadenceMinimumDays: 5.5,
  weeklyCadenceMaximumDays: 9,
  quarterlyCadenceMinimumDays: 78,
  quarterlyCadenceMaximumDays: 102,
  yearlyCadenceMinimumDays: 345,
  yearlyCadenceMaximumDays: 382,
};
