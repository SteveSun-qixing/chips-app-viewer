import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ParsedCardData } from '@chips/sdk';

const rendererFetcherCtorMock = vi.fn();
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
    public constructor(options?: Record<string, unknown>) {
      rendererFetcherCtorMock(options ?? {});
    }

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
    rendererFetcherCtorMock.mockReset();
    fetchRenderersMock.mockReset().mockResolvedValue(new Map());
    registerRendererMock.mockReset();
    renderMock.mockReset().mockReturnValue({
      success: true,
      container: document.createElement('div'),
      mountedCards: [],
      destroy: vi.fn(),
    });
  });

  it('creates RendererFetcher with unified plugin-chain options', () => {
    new CardService();

    expect(rendererFetcherCtorMock).toHaveBeenCalledWith({
      enableCache: true,
      allowBuiltinRendererFallback: false,
    });
  });

  it('renders parsed card via SDK fetcher and render manager', async () => {
    const service = new CardService();
    await service.renderParsedCard(createParsedCardData('RichTextCard'), document.createElement('div'));

    expect(fetchRenderersMock).toHaveBeenCalledWith(['RichTextCard']);
    expect(renderMock).toHaveBeenCalledTimes(1);
  });

  it('does not pre-register host renderer copies in viewer layer', async () => {
    const service = new CardService();
    await service.renderParsedCard(createParsedCardData('RichTextCard'), document.createElement('div'));

    expect(registerRendererMock).not.toHaveBeenCalled();
  });
});
