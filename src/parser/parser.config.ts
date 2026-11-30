// src/parser/parser.config.ts (Default values — overridable by server JSON)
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
  commercialHeaderPattern: '^[A-Z]{2}-[A-Z0-9]{3,}(?:-[PSTG])?$',
  commercialBodyPattern:
    '\\b(offer|discount|cashback|sale|deal|recharge|plan|pack|coupon|voucher|promo|shop|order|click|unsubscribe|stop\\s+to\\s+opt|bit\\.ly\\/|tinyurl\\.com|https?:\\/\\/)\\b',
};