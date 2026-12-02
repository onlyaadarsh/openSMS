import { describe, expect, it } from 'vitest';

import { splitMessageLinks } from '@/utils/messageLinks';

describe('splitMessageLinks', () => {
  it('links explicit and bare domains while preserving surrounding punctuation', () => {
    expect(
      splitMessageLinks('Visit https://example.com/path. Or www.example.org and example.net!')
    ).toEqual([
      { text: 'Visit ' },
      { text: 'https://example.com/path', href: 'https://example.com/path' },
      { text: '. Or ' },
      { text: 'www.example.org', href: 'https://www.example.org' },
      { text: ' and ' },
      { text: 'example.net', href: 'https://example.net' },
      { text: '!' },
    ]);
  });

  it('keeps balanced URL parentheses and does not link an email domain', () => {
    expect(splitMessageLinks('(https://example.com/page_(info)). support@example.com')).toEqual([
      { text: '(' },
      { text: 'https://example.com/page_(info)', href: 'https://example.com/page_(info)' },
      { text: '). support@example.com' },
    ]);
  });
});
