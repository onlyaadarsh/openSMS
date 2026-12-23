import { VALID_BARE_TLDS } from "@/config/message.config";
import { getParserRules } from "@/config/parser/parserRules";

export interface MessageTextSegment {
  text: string;
  href?: string;
}

function isValidBareDomain(candidate: string): boolean {
  const host = candidate.split(/[/:?#]/, 1)[0] ?? '';
  const labels = host.split('.');
  if (labels.length < 2) return false;

  const tld = labels[labels.length - 1] ?? '';
  if (!VALID_BARE_TLDS.has(tld.toLowerCase())) return false;

  // Avoid matching sentence fragments missing a space after '.' (e.g. "details.IPRUMF", "done.To")
  const isAllUpper = host === host.toUpperCase();
  if (!isAllUpper && tld !== tld.toLowerCase()) return false;

  // Require at least one letter in the host labels before the TLD (e.g. reject "632351092268.in")
  const hasLetterBeforeTld = labels.slice(0, -1).some((label) => /[a-z]/i.test(label));
  return hasLetterBeforeTld;
}

function trimUrlEnd(candidate: string): string {
  let url = candidate.replace(/[.,!?;:'"`]+$/g, '');

  for (const [opening, closing] of [
    ['(', ')'],
    ['[', ']'],
    ['{', '}'],
  ] as const) {
    const openingCount = [...url].filter((character) => character === opening).length;
    let closingCount = [...url].filter((character) => character === closing).length;
    while (url.endsWith(closing) && closingCount > openingCount) {
      url = url.slice(0, -1);
      closingCount -= 1;
    }
  }

  return url;
}

export function splitMessageLinks(body: string): MessageTextSegment[] {
  const segments: MessageTextSegment[] = [];
  let cursor = 0;

  const messageUrlPattern = getParserRules().messageUrlPatternRe;

  for (const match of body.matchAll(messageUrlPattern)) {
    const start = match.index ?? 0;
    const text = trimUrlEnd(match[0]);
    if (!text) continue;

    const isExplicitUrl = /^(?:https?:\/\/|www\.)/i.test(text);
    if (!isExplicitUrl) {
      if (/[a-z\d_@.-]/i.test(body[start - 1] ?? '')) continue;
      if (!isValidBareDomain(text)) continue;
    }

    if (start > cursor) {
      segments.push({ text: body.slice(cursor, start) });
    }

    segments.push({
      text,
      href: /^https?:\/\//i.test(text) ? text : `https://${text}`,
    });
    cursor = start + text.length;
  }

  if (cursor < body.length) {
    segments.push({ text: body.slice(cursor) });
  }

  return segments.length > 0 ? segments : [{ text: body }];
}
