import { describe, expect, it } from 'vitest';

import { decodeBase64ToBytes } from '@/utils/base64';

describe('decodeBase64ToBytes', () => {
  it('decodes base64 content to Uint8Array', () => {
    const output = decodeBase64ToBytes('AQIDBA==');
    expect([...output]).toEqual([1, 2, 3, 4]);
  });

  it('returns empty bytes for empty input', () => {
    const output = decodeBase64ToBytes('   ');
    expect(output.byteLength).toBe(0);
  });
});
