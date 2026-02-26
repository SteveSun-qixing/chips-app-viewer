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

vi.mock('@chips/sdk', async () => {
  const actual = await vi.importActual<typeof import('@chips/sdk')>('@chips/sdk');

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
    ...actual,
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

  it('delegates renderer loading to sdk renderer fetcher', async () => {
    const service = new CardService();
    await service.renderParsedCard(createParsedCardData('RichTextCard'), document.createElement('div'));

    expect(fetchRenderersMock).toHaveBeenCalledWith(['RichTextCard']);
    expect(registerRendererMock).not.toHaveBeenCalled();
  });

  it('keeps sdk fallback path when host bridge is unavailable', async () => {
    const service = new CardService();
    await service.renderParsedCard(createParsedCardData('RichTextCard'), document.createElement('div'));

    expect(registerRendererMock).not.toHaveBeenCalled();
    expect(fetchRenderersMock).toHaveBeenCalledWith(['RichTextCard']);
  });
});
