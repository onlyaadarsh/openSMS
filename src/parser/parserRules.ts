// src/parser/parserRules.ts
import { useConfigStore } from '../store/useConfigStore';
import { PARSER_CONFIG } from './parser.config';

function safeRegex(pattern: string, fallback: string, flags = 'i'): RegExp {
  try {
    return new RegExp(pattern, flags);
  } catch {
    return new RegExp(fallback, flags);
  }
}

let lastSource: typeof PARSER_CONFIG | null = null;
let cachedRules: {
  confirmedSelfTransferRe: RegExp;
  suspectedSelfTransferRe: RegExp;
  externalNonSelfRe: RegExp;
  commercialHeaderRe: RegExp;
  commercialBodyRe: RegExp;
  genericMerchantNames: Set<string>;
} | null = null;

export function getParserRules() {
  const cfg = useConfigStore.getState().config.parser;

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
    genericMerchantNames: new Set(
      cfg.genericMerchantNames.map((name) => name.toLowerCase().trim())
    ),
  };

  return cachedRules;
}