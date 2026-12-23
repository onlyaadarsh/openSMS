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
  mobileRechargePattern:
    '\\brecharged\\b|\\b(?:recharge|top[\\s-]?up|topup)\\b[^\\n]{0,120}\\b(?:successful(?:ly)?|completed?|done|paid|charged|debited|credited|with)\\b|\\b(?:successful(?:ly)?|completed?|done)\\b[^\\n]{0,120}\\b(?:recharge|top[\\s-]?up|topup)\\b',
  mobileRechargeRefundExceptionPattern:
    '\\b(?:refund(?:ed)?|cashback|reversal|reversed|credited\\s+back|money\\s+back)\\b',
  utilityPatterns: {
    payLaterDebit:
      '\\b(?:availing|availed|using|used)\\s+(?:pay\\s*later|bnpl|credit\\s*line)\\s+credit\\b',
    debitTransaction:
      '\\b(debited|spent|paid|sent|withdrawn|charged|deducted|purchase(?:d)?|debited by|debit of|debit by|dr\\.?)\\b',
    creditTransaction:
      '\\b(credited|received|deposited|refund(?:ed)?|cashback|reversed|credit of|cr\\.?|repayment\\s+of\\s+(?:₹|rs\\.?|inr)\\s*[\\d,.]+\\s+received)\\b',
    creditCardRepaymentReceipt:
      '\\b(?:(?:thank\\s+you\\s+for\\s+(?:your\\s+)?payment|payment\\s+of|repayment\\s+of|we\\s+have\\s+received\\s+(?:a\\s+)?payment)\\s+(?:of\\s+)?(?:₹|rs\\.?|inr)\\s*[\\d,.]+.*?\\b(?:credit\\s*card|levelup\\s*cc|\\bcc\\b)|(?:payment|repayment)\\b[^.\\n]{0,60}\\b(?:credited|received)\\s+(?:to|for|towards|on)\\s+(?:your\\s+)?[a-z0-9 ]*?(?:credit\\s*card|card\\s+account))\\b',
    invalidMerchant:
      '(?:dispute|sms\\s*(?:block|cclost|ccblock|blkcc)|any\\s+quer(?:y|ies)|or\\s+support|original\\s+source\\s+account|first\\s+24\\s+hours|not\\s+(?:you|done\\s+by\\s+you)|if\\s+not\\s+you|helpline|report\\s+(?:at|misuse)|forward\\s+this|fwd\\s+this|call\\s+1800|call\\s+0\\d{2,4}|\\bblock\\s+\\d{4}\\b|^your\\s+lpg$)',
    amountTokenMerchant: '^(?:rs\\.?|inr|₹|usd|sgd|eur|gbp)\\s*[\\d,.]*$',
    balanceSegments: [
      '\\b(?:avl\\.?|avbl\\.?|avb\\.?|aval\\.?|available|updated|new|total|remaining)\\s+(?:[a-z]+\\s+){0,2}?(?:bal(?:ance)?|limit|lmt)\\s*(?:is|[:\\-])?\\s*(?:rs\\.?|inr|₹)?\\.?\\s*[\\d,]+(?:\\.\\d{1,2})?(?:\\s*cr)?',
      '\\bbal(?:ance)?\\s*(?:is|[:\\-]|\\b)\\s*(?:rs\\.?|inr|₹)\\.?\\s*[\\d,]+(?:\\.\\d{1,2})?(?:\\s*cr)?',
    ],
    transactionBoilerplate:
      '(?:\\b(?:not\\s+(?:you|done\\s+by\\s+you)|if\\s+not\\s+(?:you|u|done\\s+by\\s+you)|trxn\\.?\\s*not\\s+done\\s+by\\s+you)\\b[\\s\\S]*$|\\bfor\\s+any\\s+queries[\\s\\S]*$|\\bfor\\s+(?:help|dispute)\\b[\\s\\S]*$|\\bto\\s+(?:dispute|report|block|convert)\\b[\\s\\S]*$|\\bcall\\s+(?:\\+?[\\d\\-\\s]{6,}|1800\\d+)[\\s\\S]*$|\\bsms\\s+(?:block|cclost|ccblock|blkcc)\\b[\\s\\S]*$|\\bfwd\\s+this\\s+sms\\b[\\s\\S]*$|\\bopted\\s+for\\s+emi\\b[\\s\\S]*$)',
    primaryCurrencyAmount: '(?:₹|rs\\.?|inr)\\s*([\\d,]+(?:\\.\\d{1,2})?)',
    primaryBareAmount:
      '\\b(?:debited|credited|spent|paid|sent|withdrawn)\\s+(?:by|for|of)?\\s*([\\d,]+(?:\\.\\d{1,2})?)\\b',
    balanceAmount:
      '\\b(?:(?:avl\\.?|avbl\\.?|avb\\.?|aval\\.?|available|updated|new|total|remaining)\\s+(?:[a-z]+\\s+){0,2}?(?:bal(?:ance)?|limit|lmt)|bal(?:ance)?)\\s*(?:is|[:\\-])?\\s*(?:rs\\.?|inr|₹)?\\.?\\s*([\\d,]+(?:\\.\\d{1,2})?)',
    accountLast4: [
      '(?:a/c|acct|account|ac)\\s*(?:no\\.?|number)?\\s*(?:ending\\s*(?:with|in)?\\s*)?[*xX#]{1,10}(\\d{4})\\b',
      '(?:credit\\s*card|card|\\bcc\\b)\\s*(?:no\\.?|number)?\\s*(?:ending\\s*(?:with|in)?\\s*)?[*xX#]{0,10}(\\d{4})\\b',
      '(?:ending|xx|\\*\\*|x)[-\\s]?(\\d{4})\\b',
      '[*xX]{2,}(\\d{4})\\b',
      '(?:a/c|acct|account|ac)\\s*(?:no\\.?|number)?\\s*[*xX]{2,}(\\d{3})\\b',
    ],
    referenceId: [
      '\\b(?:upi\\s*(?:ref(?:\\s*no)?|id)?|utr|rrn|reference\\s*(?:number|no|id)?|ref(?:\\s*no)?|txn\\s*(?:id|ref)|imps\\s*ref)\\s*(?:is|[:#\\-/])?\\s*([A-Za-z0-9]{6,24})\\b',
      '\\bUPI-K-(\\d{9,18})-[A-Za-z0-9]+\\b',
      '\\bUPI-(\\d{9,18})-[A-Za-z0-9]+\\b',
      '\\bUPI/(?:P2[AM]/)?(\\d{9,18})\\b',
      '\\bUPI[:-]\\s*(\\d{9,18})\\b',
      '\\b(?:IMPS|NEFT)[:-]\\s*([A-Za-z0-9]{8,24})\\b',
      '\\bRef\\s+(\\d{8,18})\\b',
    ],
    vpaHandle: '@[a-z]{2,}',
    cashWithdrawalMethod: '\\b(atm|cash\\s*withdrawal|nfs\\*?cash\\s*wdl|cash\\s*wdl)\\b',
    cardPaymentMethod:
      '\\b(credit\\s*card|debit\\s*card|levelup\\s*cc|card\\s*(?:no|ending|xx|\\*\\*|x?\\d{4})|pos)\\b',
    netBankingPaymentMethod:
      '\\b(neft|imps|rtgs|netbanking|net\\s*banking|ach\\*|cms\\*)\\b',
    walletPaymentMethod:
      '\\b(wallet|fastag|amazon\\s*pay\\s*balance|apay\\s*wallet|paytm\\s*wallet|cred\\s*wallet)\\b',
    creditCardAccount:
      '\\bcredit\\s*card\\b|\\blevelup\\s*cc\\b|\\b(?:avl|avbl|available)\\s*(?:credit\\s*)?(?:limit|lmt)\\b',
    walletAccount: '\\bwallet\\b',
    knownVpaSuffix:
      '@(?:ok[a-z]+|ybl|ibl|axl|paytm|ptyes|ptaxis|hdfcbank|icici|sbi|kotak|apl|upi|slice|airtel)\\b',
    kotakUpiMerchant: '^UPI-K-\\d+-([A-Za-z0-9._&-]+)$',
    iciciUpiMerchant: '^UPI-\\d+-([A-Za-z0-9._&-]+)$',
    merchantPrefix:
      '^(?:vpa|to|at|towards|trf\\s+to|from|by|for|info[:\\s-]*|upi/\\w+/\\d+/)',
    merchantSuffix:
      '\\b(?:on\\s+\\d{1,2}[-/\\s]\\w{2,9}[-/\\s]\\d{2,4}.*|thru\\s+upi.*|through\\s+upi.*|ref(?:\\s*no)?.*|rrn.*|upi.*|avl\\s*(?:bal|limit).*|avbl\\s*(?:bal|limit).*|available\\s*(?:bal|balance|limit).*|not\\s+you.*|call\\s+1800.*)',
    genericMerchantToken: '^(?:your|account|a/c|acct|card|bank|rs|inr|₹|\\d+)$',
    spaceshipMerchant: '^spaceship\\.com',
    vpaMerchantHandle: '^[a-z0-9._-]+$',
    mobileRechargeProvider: '\\b(airtel|jio|vodafone|vi|bsnl|mtnl)\\b',
    amazonPayWallet: '\\b(?:apay|amazon\\s*pay)\\s+wallet\\b',
    credWallet:
      '\\bcredit(?:ed)?\\b.*\\bcred\\s+wallet\\b|\\bto\\s+your\\s+cred\\s+wallet\\b',
    bankCharges: '\\btowards\\s+bank\\s+charges\\b',
    payLater: '\\bpay\\s*later\\b',
    axioSender: '\\b-?\\s*axio\\b',
    genericDebitMerchant: [
      '\\b(?:trf\\s+to|transferred\\s+to|paid\\s+to|sent\\s+to|at|to|towards)\\s+(?:vpa\\s+)?([A-Za-z0-9@._&\\x27*\\- ]{2,48}?)(?=\\s*\\(|\\s+(?:on|dt|via|thru|through|ref|rrn|upi|avl|avbl|avb|available|not|if|from|using|with|has|was)\\b|[.;,\\n]|$)',
      ';\\s*([A-Za-z0-9@._&\\x27\\- ]{2,42}?)\\s+credited\\b',
      '\\bUPI/(?:P2[AM]/)?\\d+/([A-Za-z0-9._&\\x27\\- ]{2,36})',
      '\\bUPI-(\\d{6,18})-([A-Za-z0-9._&-]{2,32})',
    ],
    genericCreditMerchant: [
      '\\b(?:refund(?:ed)?\\s+(?:from|by)|from|by)\\s+([A-Za-z0-9@._&\\x27\\- ]{2,46}?)(?=\\s*\\(|\\s+(?:has|was|is|have|will|on|in|into|to|via|thru|through|ref|rrn|upi|avl|avbl|available|credited|deposited|reversed|refunded)\\b|[.;,\\n]|$)',
      '\\b(salary|payroll|dividend|interest|cashback)\\b',
    ],
  },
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
    '\\b(\\d{4,8})\\s+is\\s+(?:(?:your|the|a|an)\\s+)?(?:[A-Za-z0-9._&-]+\\s+){0,3}(?:otp|one[\\s-]?time\\s*password|verification\\s*code|security\\s*code|auth(?:entication)?\\s*code|login\\s*code|code|passcode|pin)\\b',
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
  messageURLPattern:
    '(?:https?:\\/\\/|www\\.)[^\\s<>"\']+|(?:[a-z\\d](?:[a-z\\d-]*[a-z\\d])?\\.)+[a-z]{2,}(?::\\d+)?(?:\\/[^\\s<>"\']*)?',
  selfTransferConfirmedWindowMs: 6 * 60 * 60 * 1000,
  selfTransferSuspectedWindowMs: 24 * 60 * 60 * 1000,
  selfTransferAmountTolerance: 1,
};
