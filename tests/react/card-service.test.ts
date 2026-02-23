import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ParsedCardData } from '@chips/sdk';

const fetchRenderersMock = vi.fn(async () => new Map());
const registerRendererMock = vi.fn();
const renderMock = vi.fn(() => ({
  success: true,
  container: document.createElement('div'),
  mountedCards: [],
  destroy: vi.fn(),
}));

vi.mock('@chips/sdk', () => {
  class CardParser {
    public parse = vi.fn();
  }

  class ResourceResolver {
    public resolve = vi.fn((cardData: unknown) => ({ cardData }));
    public cleanup = vi.fn();
  }

  class RendererFetcher {
    public fetchRenderers = fetchRenderersMock;
    public registerRenderer = registerRendererMock;
    public clearCache = vi.fn();
  }

  class CardRenderManager {
    public render = renderMock;
  }

  return {
    CardParser,
    CardRenderManager,
    RendererFetcher,
    ResourceResolver,
  };
});

import { CardService } from '@/services/card-service';

function createParsedCardData(cardType = 'RichTextCard'): ParsedCardData {
  return {
    metadata: { name: 'Demo Card' },
    structure: { baseCardIds: ['bc001'] },
    baseCards: [
      {
        id: 'bc001',
        type: cardType,
        config: {},
      },
    ],
  } as unknown as ParsedCardData;
}

describe('CardService', () => {
  beforeEach(() => {
    fetchRenderersMock.mockReset().mockResolvedValue(new Map());
    registerRendererMock.mockReset();
    renderMock.mockReset().mockReturnValue({
      success: true,
      container: document.createElement('div'),
      mountedCards: [],
      destroy: vi.fn(),
    });

    Object.defineProperty(window, 'chips', {
      configurable: true,
      writable: true,
      value: undefined,
    });

    Object.defineProperty(globalThis, 'fetch', {
      configurable: true,
      writable: true,
      value: vi.fn(),
    });
  });

  it('pre-registers renderer code from Host plugin bridge before rendering', async () => {
    const getCardPlugin = vi.fn(async () => ({
      pluginId: 'chips-official.rich-text-card',
      rendererPath: 'dist/renderer/index.html',
      editorPath: 'dist/editor/index.html',
    }));
    const resolveFileUrl = vi.fn(async () => 'chips://plugin/chips-official.rich-text-card/dist/renderer/index.html');
    const fetchMock = vi.fn(async () => {
      return new Response('<!DOCTYPE html><html><head></head><body><div class="host-renderer"></div></body></html>', {
        status: 200,
      });
    });

    Object.defineProperty(window, 'chips', {
      configurable: true,
      writable: true,
      value: {
        plugin: {
          getCardPlugin,
          resolveFileUrl,
        },
      },
    });
    Object.defineProperty(globalThis, 'fetch', {
      configurable: true,
      writable: true,
      value: fetchMock,
    });

    const service = new CardService();
    await service.renderParsedCard(createParsedCardData('RichTextCard'), document.createElement('div'));

    expect(getCardPlugin).toHaveBeenCalledWith('RichTextCard');
    expect(resolveFileUrl).toHaveBeenCalledWith(
      'chips-official.rich-text-card',
      'dist/renderer/index.html',
    );
    expect(fetchMock).toHaveBeenCalledWith(
      'chips://plugin/chips-official.rich-text-card/dist/renderer/index.html',
    );
    expect(registerRendererMock).toHaveBeenCalledTimes(1);

    const [, rendererCode] = registerRendererMock.mock.calls[0] as [string, { html: string; css: string }];
    expect(rendererCode.css).toBe('');
    expect(rendererCode.html).toContain('host-renderer');
    expect(rendererCode.html).toContain(
      '<base href="chips://plugin/chips-official.rich-text-card/dist/renderer/">',
    );
  });

  it('prefers Host runtime context channel when available', async () => {
    const getCardRuntimeContext = vi.fn(async () => ({
      pluginId: 'chips-official.rich-text-card',
      cardType: 'RichTextCard',
      rendererPath: 'dist/renderer/index.html',
      rendererUrl: 'chips://plugin/chips-official.rich-text-card/dist/renderer/index.html',
      editorPath: 'dist/editor/index.html',
      editorUrl: 'chips://plugin/chips-official.rich-text-card/dist/editor/index.html',
      permissions: ['resource.fetch'],
      locale: 'en-US',
      vocabularyVersion: 5,
      vocabulary: {
        'toolbar.bold': 'Bold',
      },
      decisionSource: 'fallback',
    }));
    const getCardPlugin = vi.fn(async () => null);
    const resolveFileUrl = vi.fn();
    const fetchMock = vi.fn(async () => {
      return new Response('<!DOCTYPE html><html><head></head><body><div class="runtime-context"></div></body></html>', {
        status: 200,
      });
    });

    Object.defineProperty(window, 'chips', {
      configurable: true,
      writable: true,
      value: {
        plugin: {
          getCardRuntimeContext,
          getCardPlugin,
          resolveFileUrl,
        },
      },
    });
    Object.defineProperty(globalThis, 'fetch', {
      configurable: true,
      writable: true,
      value: fetchMock,
    });

    const service = new CardService();
    await service.renderParsedCard(createParsedCardData('RichTextCard'), document.createElement('div'));

    expect(getCardRuntimeContext).toHaveBeenCalledWith('RichTextCard');
    expect(getCardPlugin).not.toHaveBeenCalled();
    expect(resolveFileUrl).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledWith(
      'chips://plugin/chips-official.rich-text-card/dist/renderer/index.html',
    );

    const [, rendererCode] = registerRendererMock.mock.calls[0] as [string, { html: string; css: string }];
    expect(rendererCode.html).toContain('runtime-context');
  });

  it('keeps SDK fallback path when Host plugin bridge is unavailable', async () => {
    const service = new CardService();
    await service.renderParsedCard(createParsedCardData('RichTextCard'), document.createElement('div'));

    expect(registerRendererMock).not.toHaveBeenCalled();
    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(fetchRenderersMock).toHaveBeenCalledWith(['RichTextCard']);
  });
});
