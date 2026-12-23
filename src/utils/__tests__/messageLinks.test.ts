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

  it('does not link non-URL dot-separated SMS text like 632351092268.Bal or details.IPRUMF', () => {
    expect(
      splitMessageLinks('UPI:632351092268.Bal INR 62.66. Refer (www.icicipruamc.com) for BER details.IPRUMF')
    ).toEqual([
      { text: 'UPI:632351092268.Bal INR 62.66. Refer (' },
      { text: 'www.icicipruamc.com', href: 'https://www.icicipruamc.com' },
      { text: ') for BER details.IPRUMF' },
    ]);

    expect(splitMessageLinks('Check sbi.co.in or bit.ly/abc123 and done.In')).toEqual([
      { text: 'Check ' },
      { text: 'sbi.co.in', href: 'https://sbi.co.in' },
      { text: ' or ' },
      { text: 'bit.ly/abc123', href: 'https://bit.ly/abc123' },
      { text: ' and done.In' },
    ]);
  });
});
