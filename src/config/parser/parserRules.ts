// src/parser/parserRules.ts
import { useConfigStore } from '../../store/useConfigStore';
import { PARSER_CONFIG } from './parser.config';

function safeRegex(pattern: string, fallback: string, flags = 'i'): RegExp {
  try {
    return new RegExp(pattern, flags);
  } catch {
    return new RegExp(fallback, flags);
  }
}

interface CompiledParserRules {
  // Self-transfer detection
  confirmedSelfTransferRe: RegExp;
  suspectedSelfTransferRe: RegExp;
  externalNonSelfRe: RegExp;

  // Commercial / promotional detection
  commercialHeaderRe: RegExp;
  commercialBodyRe: RegExp;

  // OTP detection
  otpKeywordRe: RegExp;

  // Bill detection
  billRe: RegExp;
  completedTxnActionRe: RegExp;
  nonTransactionNoticeRe: RegExp;

  // Categorization
  creditCardBillRe: RegExp;
  subscriptionBrandOrMandateRe: RegExp;
  salaryCreditRe: RegExp;
  iciciPayrollCmsRe: RegExp;
  loanPlccRe: RegExp;
  transferContextRe: RegExp;
  p2pCreditContextRe: RegExp;

  // Message Url Pattern
  messageUrlPatternRe: RegExp,

  genericMerchantNames: Set<string>;
}

let lastSource: typeof PARSER_CONFIG | null = null;
let cachedRules: CompiledParserRules | null = null;

export function getParserRules(): CompiledParserRules {
  const cfg = useConfigStore.getState().config.parser; // this data is come for the server.

  if (cachedRules && lastSource === cfg) {
    return cachedRules;
  }

  lastSource = cfg;
  cachedRules = {
    confirmedSelfTransferRe: safeRegex(
      cfg.confirmedSelfTransferPattern,
      PARSER_CONFIG.confirmedSelfTransferPattern
    ),
    suspectedSelfTransferRe: safeRegex(
      cfg.suspectedSelfTransferPattern,
      PARSER_CONFIG.suspectedSelfTransferPattern
    ),
    externalNonSelfRe: safeRegex(
      cfg.externalNonSelfPattern,
      PARSER_CONFIG.externalNonSelfPattern
    ),
    commercialHeaderRe: safeRegex(
      cfg.commercialHeaderPattern,
      PARSER_CONFIG.commercialHeaderPattern
    ),
    commercialBodyRe: safeRegex(
      cfg.commercialBodyPattern,
      PARSER_CONFIG.commercialBodyPattern
    ),
    otpKeywordRe: safeRegex(
      cfg.otpKeywordPattern,
      PARSER_CONFIG.otpKeywordPattern
    ),
    billRe: safeRegex(cfg.billPattern, PARSER_CONFIG.billPattern),
    completedTxnActionRe: safeRegex(
      cfg.completedTxnActionPattern,
      PARSER_CONFIG.completedTxnActionPattern
    ),
    nonTransactionNoticeRe: safeRegex(
      cfg.nonTransactionNoticePattern,
      PARSER_CONFIG.nonTransactionNoticePattern
    ),
    creditCardBillRe: safeRegex(
      cfg.creditCardBillPattern,
      PARSER_CONFIG.creditCardBillPattern
    ),
    subscriptionBrandOrMandateRe: safeRegex(
      cfg.subscriptionBrandOrMandatePattern,
      PARSER_CONFIG.subscriptionBrandOrMandatePattern
    ),
    salaryCreditRe: safeRegex(cfg.salaryCreditPattern, PARSER_CONFIG.salaryCreditPattern),
    iciciPayrollCmsRe: safeRegex(
      cfg.iciciPayrollCmsPattern,
      PARSER_CONFIG.iciciPayrollCmsPattern
    ),
    loanPlccRe: safeRegex(cfg.loanPlccPattern, PARSER_CONFIG.loanPlccPattern),
    transferContextRe: safeRegex(
      cfg.transferContextPattern,
      PARSER_CONFIG.transferContextPattern
    ),
    p2pCreditContextRe: safeRegex(
      cfg.p2pCreditContextPattern,
      PARSER_CONFIG.p2pCreditContextPattern
    ),
    genericMerchantNames: new Set(
      cfg.genericMerchantNames.map((name) => name.toLowerCase().trim())
    ),
    messageUrlPatternRe: safeRegex(cfg.messageURLPattern, PARSER_CONFIG.messageURLPattern, 'gi'), // either load server parser config or LOCAL PARSER_CONFIG.
  };

  return cachedRules;
}