import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  __resetPluginInitForTests,
  ensurePluginInitListener,
  extractLaunchFilePath,
  parsePluginInitPayload,
  subscribePluginInit,
} from '@/utils/plugin-init';

describe('plugin-init helpers', () => {
  beforeEach(() => {
    __resetPluginInitForTests();
  });

  afterEach(() => {
    __resetPluginInitForTests();
  });

  it('parses payload and extracts launch path', () => {
    const parsed = parsePluginInitPayload({
      pluginId: 'chips-official.viewer',
      launchParams: {
        file: {
          path: '/tmp/demo.card',
          extension: '.card',
        },
      },
    });

    expect(parsed).not.toBeNull();
    expect(extractLaunchFilePath(parsed!)).toBe('/tmp/demo.card');
  });

  it('subscribes plugin init events', () => {
    ensurePluginInitListener();
    const handler = vi.fn();
    const unsubscribe = subscribePluginInit(handler);

    window.dispatchEvent(
      new CustomEvent('chips:plugin-init', {
        detail: {
          launchParams: {
            file: {
              path: '/tmp/from-event.card',
            },
          },
        },
      }),
    );

    expect(handler).toHaveBeenCalledTimes(1);
    expect(extractLaunchFilePath(handler.mock.calls[0][0])).toBe('/tmp/from-event.card');

    unsubscribe();
  });

  it('returns null path for invalid payload', () => {
    const parsed = parsePluginInitPayload({ launchParams: {} });
    expect(extractLaunchFilePath(parsed!)).toBeNull();
  });
});
