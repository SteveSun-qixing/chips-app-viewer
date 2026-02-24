import {
  CardParser,
  CardRenderManager,
  RendererFetcher,
  ResourceResolver,
  type CardMountResult,
  type IsolationMode,
  type ParsedCardData,
  type RendererCode,
} from '@chips/sdk';

export interface CardRenderOptions {
  isolationMode?: IsolationMode;
  cardGap?: number;
  containerPadding?: number;
}

export interface ViewerCardService {
  parseCardBytes(data: Uint8Array): Promise<ParsedCardData>;
  renderParsedCard(
    cardData: ParsedCardData,
    container: HTMLElement,
    options?: CardRenderOptions,
  ): Promise<CardMountResult>;
  destroyCurrentCard(): void;
  destroy(): void;
}

export class CardService implements ViewerCardService {
  private readonly parser: CardParser;

  private readonly resourceResolver: ResourceResolver;

  private readonly fetcher: RendererFetcher;

  private currentMount: CardMountResult | null = null;

  public constructor() {
    this.parser = new CardParser({ keepRawFiles: true });
    this.resourceResolver = new ResourceResolver();
    this.fetcher = new RendererFetcher({
      enableCache: true,
      allowBuiltinRendererFallback: false,
    });
  }

  public async parseCardBytes(data: Uint8Array): Promise<ParsedCardData> {
    const result = await this.parser.parse({
      type: 'data',
      data,
    });

    if (!result.success || !result.data) {
      throw new Error(result.error ?? 'Card parse failed');
    }

    return result.data;
  }

  public async renderParsedCard(
    cardData: ParsedCardData,
    container: HTMLElement,
    options?: CardRenderOptions,
  ): Promise<CardMountResult> {
    this.destroyCurrentCard();
    this.resourceResolver.cleanup();

    const resolved = await this.resourceResolver.resolve(cardData);
    const resolvedCardData = resolved.cardData;
    const cardTypes = resolvedCardData.baseCards.map((baseCard) => baseCard.type);

    const renderers = await this.fetcher.fetchRenderers(cardTypes);

    const manager = new CardRenderManager({
      isolationMode: options?.isolationMode ?? 'iframe',
      cardGap: options?.cardGap ?? 0,
      containerPadding: options?.containerPadding ?? 0,
    });

    const mountResult = manager.render(resolvedCardData, renderers, container);

    if (mountResult.success) {
      this.currentMount = mountResult;
    }

    return mountResult;
  }

  public registerRenderer(cardType: string, code: RendererCode): void {
    this.fetcher.registerRenderer(cardType, code);
  }

  public destroyCurrentCard(): void {
    if (this.currentMount?.destroy) {
      this.currentMount.destroy();
      this.currentMount = null;
    }

    this.resourceResolver.cleanup();
  }

  public destroy(): void {
    this.destroyCurrentCard();
    this.fetcher.clearCache();
  }
}

let singleton: CardService | null = null;

export function getCardService(): CardService {
  if (!singleton) {
    singleton = new CardService();
  }

  return singleton;
}
