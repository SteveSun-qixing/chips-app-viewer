import { describe, expect, it } from 'vitest';

import { detectViewerFileKind, getFileNameFromPath } from '@/utils/file-routing';

describe('file routing', () => {
  it('detects .card and .box extensions', () => {
    expect(detectViewerFileKind('/tmp/demo.card')).toBe('card');
    expect(detectViewerFileKind('/tmp/DEMO.BOX')).toBe('box');
  });

  it('falls back to unsupported for unknown extensions', () => {
    expect(detectViewerFileKind('/tmp/demo.txt')).toBe('unsupported');
  });

  it('extracts file names from paths', () => {
    expect(getFileNameFromPath('/tmp/nested/demo.card')).toBe('demo.card');
    expect(getFileNameFromPath('C:\\temp\\demo.card')).toBe('demo.card');
  });
});
