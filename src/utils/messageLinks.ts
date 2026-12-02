export interface MessageTextSegment {
  text: string;
  href?: string;
}

const MESSAGE_URL_PATTERN =
  /(?:https?:\/\/|www\.)[^\s<>"']+|(?:[a-z\d](?:[a-z\d-]*[a-z\d])?\.)+[a-z]{2,}(?::\d+)?(?:\/[^\s<>"']*)?/gi;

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

  for (const match of body.matchAll(MESSAGE_URL_PATTERN)) {
    const start = match.index ?? 0;
    const text = trimUrlEnd(match[0]);
    if (!text) continue;

    const isExplicitUrl = /^(?:https?:\/\/|www\.)/i.test(text);
    if (!isExplicitUrl && /[a-z\d_@.-]/i.test(body[start - 1] ?? '')) continue;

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
