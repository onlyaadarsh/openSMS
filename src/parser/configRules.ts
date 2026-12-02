import { appConfig } from '../config';
import { PARSER_CONFIG } from '../config/parser/parser.config';

type UtilityPatternConfig = typeof PARSER_CONFIG.utilityPatterns;
type CompiledUtilityPatterns = {
  [K in keyof UtilityPatternConfig]: UtilityPatternConfig[K] extends string[]
    ? RegExp[]
    : RegExp;
};

type CompiledParserRules = {
  confirmedSelfTransfer: RegExp;
  suspectedSelfTransfer: RegExp;
  externalNonSelfTransfer: RegExp;
  commercialHeader: RegExp;
  commercialBody: RegExp;
  otpKeyword: RegExp;
  otpCode: RegExp[];
  otpPurpose: RegExp;
  bill: RegExp;
  completedTransactionAction: RegExp;
  mobileRecharge: RegExp;
  mobileRechargeRefundException: RegExp;
  nonTransactionNotice: RegExp;
  promotionalStrong: RegExp;
  promotionalCreditException: RegExp;
  completedTransactionBillException: RegExp;
  billTotalAmount: RegExp;
  billMinimumDue: RegExp;
  billDueDate: RegExp;
  billIssuer: RegExp;
  creditCardBill: RegExp;
  subscriptionBrandOrMandate: RegExp;
  salaryCredit: RegExp;
  iciciPayrollCms: RegExp;
  loanPlcc: RegExp;
  transferContext: RegExp;
  p2pCreditContext: RegExp;
  utility: CompiledUtilityPatterns;
};

let cachedConfig: typeof appConfig.parser | undefined;
let cachedRules: CompiledParserRules | undefined;

export function getParserRules(): CompiledParserRules {
  const config = appConfig.parser;
  if (config === cachedConfig && cachedRules) return cachedRules;

  const compile = (pattern: string, flags = 'i') => new RegExp(pattern, flags);
  const globalUtilityPatterns = new Set([
    'balanceSegments',
    'transactionBoilerplate',
    'merchantSuffix',
  ]);
  const utilityConfig = config.utilityPatterns;
  const utility = Object.fromEntries(
    Object.entries(utilityConfig).map(([name, value]) => {
      const flags = globalUtilityPatterns.has(name) ? 'gi' : 'i';
      return [
        name,
        Array.isArray(value)
          ? value.map((pattern) => compile(pattern, flags))
          : compile(value, flags),
      ];
    })
  ) as CompiledUtilityPatterns;

  cachedRules = {
    confirmedSelfTransfer: compile(config.confirmedSelfTransferPattern),
    suspectedSelfTransfer: compile(config.suspectedSelfTransferPattern),
    externalNonSelfTransfer: compile(config.externalNonSelfPattern),
    commercialHeader: compile(config.commercialHeaderPattern),
    commercialBody: compile(config.commercialBodyPattern),
    otpKeyword: compile(config.otpKeywordPattern),
    otpCode: config.otpCodePatterns.map((pattern) => compile(pattern)),
    otpPurpose: compile(config.otpPurposePattern),
    bill: compile(config.billPattern),
    completedTransactionAction: compile(config.completedTxnActionPattern),
    mobileRecharge: compile(config.mobileRechargePattern),
    mobileRechargeRefundException: compile(config.mobileRechargeRefundExceptionPattern),
    nonTransactionNotice: compile(config.nonTransactionNoticePattern),
    promotionalStrong: compile(config.strongPromoPattern),
    promotionalCreditException: compile(config.promotionalCreditExceptionPattern),
    completedTransactionBillException: compile(config.completedTransactionBillExceptionPattern),
    billTotalAmount: compile(config.billTotalAmountPattern),
    billMinimumDue: compile(config.billMinimumDuePattern),
    billDueDate: compile(config.billDueDatePattern),
    billIssuer: compile(config.billIssuerPattern),
    creditCardBill: compile(config.creditCardBillPattern),
    subscriptionBrandOrMandate: compile(config.subscriptionBrandOrMandatePattern),
    salaryCredit: compile(config.salaryCreditPattern),
    iciciPayrollCms: compile(config.iciciPayrollCmsPattern),
    loanPlcc: compile(config.loanPlccPattern),
    transferContext: compile(config.transferContextPattern),
    p2pCreditContext: compile(config.p2pCreditContextPattern),
    utility,
  };
  cachedConfig = config;
  return cachedRules;
}
