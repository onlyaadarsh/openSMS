export const PARSER_CONFIG = {
  confirmedSelfTransferPattern:
    '\\b(?:self\\s*transfer|to\\s+self|self\\s*a\\/c|own\\s+account|internal\\s+transfer|wallet\\s+load|update\\s+from\\s+cred\\s+wallet|cred\\s+wallet)\\b',
  suspectedSelfTransferPattern:
    '(?:^acct\\s+[*xX]*\\d{3,4}$|&\\s*acct\\s+[*xX]*\\d{3,4}\\s+credited|\\blinked\\s+to\\s+mobile\\b|\\blendenclub\\b|\\bgroww\\s+withdraw\\b|\\btrf\\s+to\\s+[a-z0-9 ]{2,24}\\b|\\b(?:neft|imps|rtgs)\\b[^.\\n]{0,60}\\b(?:to|from)\\s+(?:a\\/c|acct|account)\\b)',
  externalNonSelfPattern:
    '\\b(?:refund(?:ed)?|cashback|salary|payroll|stipend|dividend|monthly\\s+interest|interest\\s+credited|cred\\s*club|dreamplug|credpay|credit\\s*card\\s+(?:payment|repayment)|towards\\s+your\\s+[a-z0-9 ]*?credit\\s*card|swiggy|zomato|amazon|flipkart|uber|ola|netflix|spotify)\\b',
  genericMerchantNames: [
    'unknown merchant',
    'upi / card payment',
    'bank credit',
    'miscellaneous',
  ],
  fallbackMerchantName: 'Miscellaneous',
  deduplicationWindowMs: 120_000,
  deduplicationAmountTolerance: 0.01,
  commercialHeaderPattern: '^[A-Z]{2}-[A-Z0-9]{3,}(?:-[PSTG])?$',
  otpKeywordPattern:
    '\\b(otp|one[\\s-]?time\\s*password|verification\\s*code|security\\s*code|auth(?:entication)?\\s*code|login\\s*code|2fa|passcode|do\\s+not\\s+share\\s+(?:this\\s+)?(?:otp|code|pin))\\b',
  billPattern:
    '\\b(bill\\s+(?:is\\s+)?(?:generated|due|amount)|statement\\s+(?:for|generated)|total\\s+(?:amount\\s+)?due|min(?:imum)?\\s+(?:amt|amount)?\\s*due|due\\s+(?:date|on|by)|recharge\\s+(?:due|expir(?:es|ing)|today)|plan\\s+expir(?:es|ing)|autopay\\s+(?:scheduled|upcoming)|ebill)\\b',
  completedTxnActionPattern:
    '\\b(has\\s+been\\s+debited|debited\\s+(?:from|by|with|for)|spent\\s+(?:on|using)|amt\\s+sent|paid\\s+(?:₹|rs\\.?|inr)|credited\\s+(?:to|with|by)|is\\s+credited|refund(?:ed)?|thank\\s+you\\s+for\\s+(?:your\\s+)?payment\\s+of|repayment\\s+of\\s+(?:₹|rs\\.?|inr)\\s*[\\d,.]+\\s+received)\\b',
  nonTransactionNoticePattern:
    '\\b(?:approved\\s+credit\\s+of|pay\\s*later\\s+a\\/c\\s+is\\s+created|has\\s+requested\\s+money|on\\s+approving\\s+the\\s+request|mandate\\s+collect\\s+request|collect\\s+request\\s+for\\s+blocking|cooling\\s+period\\s+limit|will\\s+be\\s+charged\\s+(?:₹|rs\\.?|inr)\\s*[\\d,.]+\\s+per\\s+month|subsidy\\s+of\\s+(?:₹|rs\\.?|inr)|credited\\s+(?:₹|rs\\.?|inr)?\\s*[\\d,.]+\\s+off\\s+your\\s+bill|funds\\s+ready\\s+for\\s+disbursal|require\\s+consent\\s+to\\s+continue\\s+disbursement|access\\s+loan\\s+of|in\\s+case\\s+of\\s+failure|(?:repayment|payment|transaction|txn)\\s+(?:of\\s+(?:₹|rs\\.?|inr)\\s*[\\d,.]+\\s+)?has\\s+failed|has\\s+failed[\\s\\S]{0,80}\\b(?:credited\\s+back|refund)|has\\s+been\\s+declined|will\\s+be\\s+debited\\s+from\\s+your\\s+account|to\\s+download\\s+the\\s+payment\\s+receipt)\\b',
  creditCardBillPattern:
    '(?:\\b(?:payment|repayment|overdue\\s+payment)\\b[^.\\n]{0,80}\\b(?:credit\\s*card|card\\s+account|levelup\\s*cc)\\b|\\b(?:thank\\s+you\\s+for\\s+(?:your\\s+)?payment|payment\\s+of|repayment\\s+of)[^.\\n]{0,80}\\btowards\\s+your\\s+[a-z0-9 ]*?(?:credit\\s*card|levelup\\s*cc)\\b|^\\s*(?:axis\\s+bank|hdfc|icici|kotak|sbi|slice|idfc|cub)\\s+credit\\s*card\\b|\\bcred\\s*club\\b|\\bdreamplug\\b|\\bcredpay)',
  subscriptionBrandOrMandatePattern:
    '\\b(?:netflix|spotify|jiosaavn|youtube\\s*(?:premium|music)?|prime\\s*video|amazon\\s*prime|jiohotstar|hotstar|sony\\s*liv|sonyliv|zee5|audible|apple\\.com\\/bill|apple\\s+services|itunes|google\\s*one|google\\s*play|play\\s*store|google\\s*cloud|icloud|chatgpt|openai|claude|anthropic|cursor|perplexity|midjourney|github|notion|figma|canva|adobe|dropbox|hostinger|godaddy|cloudflare|vercel|digitalocean|hetzner|swiggy\\s*one|zomato\\s*gold|cult\\.?fit|speakx)\\b|\\b(?:auto[\\s-]?pay|e[\\s-]?mandate|upi[\\s-]?mandate|standing\\s+instruction|si\\s+debit|auto[\\s-]?renew(?:al|ed)?|subscription\\s+(?:renewed|charge|fee|plan|payment)|membership\\s+(?:fee|plan|renew(?:ed|al)?)|recurring\\s+(?:payment|charge|mandate))\\b',
  salaryCreditPattern:
    '\\b(?:salary|payroll|stipend|wages|sal[\\s*_-]*(?:cr|credit)|dividend|monthly\\s+interest|interest\\s+credited)\\b',
  iciciPayrollCmsPattern: '\\binfo\\s+cms\\*\\s*cms\\d+\\*',
  loanPlccPattern: '\\b(?:plcc|cc\\s+icici\\s+plcc|loan\\s+disburs|pay\\s*later)\\b',
  transferContextPattern:
    '(?:^acct\\s+[*xX]*\\d{3,4}$|&\\s*acct\\s+[*xX]*\\d{3,4}\\s+credited|\\bself\\s+transfer\\b|\\bto\\s+self\\b|\\blinked\\s+to\\s+mobile\\b|\\bcred\\s+wallet\\b|\\bupdate\\s+from\\s+cred\\s+wallet\\b|\\blendenclub\\b|\\bgroww\\s+withdraw\\b)',
  p2pCreditContextPattern:
    '\\b(?:credited\\s+(?:with|for)\\s+(?:₹|rs\\.?|inr)\\s*[\\d,.]+\\s+on\\s+\\S+\\s+from|received\\s+(?:₹|rs\\.?|inr)\\s*[\\d,.]+\\s+from|received\\s+in\\s+(?:slice\\s+)?a\\/c\\b[^.\\n]{0,40}\\bfrom|credited\\s+with\\s+(?:₹|rs\\.?|inr)\\s*[\\d,.]+\\s+by\\s+neft\\s+from)\\b',
  commercialBodyPattern:
    '\\b(offer|discount|cashback|sale|deal|recharge|plan|pack|coupon|voucher|promo|shop|order|click|unsubscribe|stop\\s+to\\s+opt|bit\\.ly\\/|tinyurl\\.com|https?:\\/\\/)\\b',
  strongPromoPattern:
    '\\b(pre[\\s-]?approved|instant\\s+loan|personal\\s+loan|apply\\s+now|zero\\s+processing\\s+fee|exclusive\\s+offer|flat\\s+\\d+%\\s+off|use\\s+code\\b|claim\\s+now|congratulations!?\\s+you|credit\\s+limit\\s+upgrade|win\\s+(?:upto|up\\s+to)|rummy|fantasy|jackpot|unsubscribe|click\\s+here|bit\\.ly\\/|tinyurl\\.com)\\b',
  promotionalCreditExceptionPattern:
    '\\b(?:credited\\s+to\\s+(?:your\\s+)?(?:a\\/c|acct|account|wallet)|debited\\s+from)\\b',
  completedTransactionBillExceptionPattern:
    '\\b(?:total\\s+due|min(?:imum)?\\s+due|due\\s+date)\\b',
  otpCodePatterns: [
    '\\b(\\d{4,8})\\s+is\\s+(?:your|the)\\s+(?:[A-Za-z0-9._&-]+\\s+){0,3}(?:otp|one[\\s-]?time\\s*password|verification\\s*code|security\\s*code|auth(?:entication)?\\s*code|login\\s*code|code|passcode|pin)\\b',
    '\\b(?:otp|verification\\s*code|security\\s*code|auth\\s*code|login\\s*code|code|passcode)\\s*(?:is|:|-)?\\s*[*#]?(\\d{4,8})(?!\\.\\d)\\b',
    '\\buse\\s+(?:otp\\s+|code\\s+)?(\\d{4,8})\\s+(?:as|to|for)\\b',
    '\\b(?:otp|one[\\s-]?time\\s*password|verification\\s*code|security\\s*code|passcode)\\b[^.\\n]{1,48}?\\b(?:is|:)\\s*[*#]?(\\d{4,8})(?!\\.\\d)\\b',
  ],
  otpPurposePattern:
    '\\bfor\\s+([A-Za-z0-9 .&_-]{3,40}?)(?=\\s+(?:at|on|valid|do\\s+not|is)\\b|[.,\\n]|$)',
  otpExpirationMinutes: 15,
  billTotalAmountPattern:
    '\\b(?:total\\s*(?:amt|amount)?\\s*due|bill\\s*(?:amt|amount)?|amount\\s*payable|due\\s*amount)\\s*(?:is|of|:|-)?\\s*(?:₹|rs\\.?|inr)?\\s*([\\d,]+(?:\\.\\d{1,2})?)',
  billMinimumDuePattern:
    '\\bmin(?:imum)?\\s*(?:amt|amount)?\\s*due\\s*(?:is|of|:|-)?\\s*(?:₹|rs\\.?|inr)?\\s*([\\d,]+(?:\\.\\d{1,2})?)',
  billDueDatePattern:
    '\\b(?:due\\s*(?:date|on|by)|expir(?:es|ing)\\s*on)\\s*(?:is|:|-)?\\s*(\\d{1,2}[-/\\s](?:[A-Za-z]{3,9}|\\d{1,2})(?:[-/\\s]\\d{2,4})?)',
  billIssuerPattern:
    '\\b(?:your\\s+)?([A-Z][A-Za-z0-9 ]{2,24}?)\\s+(?:credit\\s+card|postpaid|broadband|fiber|electricity|gas|water|bill|statement|plan)\\b',
  selfTransferConfirmedWindowMs: 6 * 60 * 60 * 1000,
  selfTransferSuspectedWindowMs: 24 * 60 * 60 * 1000,
  selfTransferAmountTolerance: 1,
};
