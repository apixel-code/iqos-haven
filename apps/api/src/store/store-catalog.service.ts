import { Inject, Injectable } from "@nestjs/common";
import type { ApiEnv } from "@ih/config";
import { createLogger } from "@ih/logger";
import {
  DERIVATIVE_NAMES,
  deviceSpecsSchema,
  disposableSpecsSchema,
  kitSpecsSchema,
  sticksSpecsSchema,
  type ProductType,
  type StoreBrandsResponse,
  type StoreCartLinesResponse,
  type StoreCategoriesResponse,
  type StoreImage,
  type StoreDeliveryResponse,
  type StoreInfoResponse,
  type StoreProductCard,
  type StoreProductCardsResponse,
  type StoreProductResponse,
  type StoreProductsQuery,
  type StoreProductsResponse,
  type StoreHomeResponse,
  type StoreSearchQuery,
  type StoreSearchResponse,
} from "@ih/contracts";
import {
  assertStoreCursor,
  listStoreBrands,
  listStoreCategories,
  listStoreProducts,
  readStoreCartLines,
  readStoreProductCards,
  readStoreDelivery,
  readStoreInfo,
  readStoreProduct,
  readPublishedHome,
  searchStoreProducts,
  type HomeBanner,
  type Database,
  type StoreImageRow,
  type StoreProductCardRow,
} from "@ih/db";
import type { ObjectStorage } from "@ih/platform";
import { CatalogueCacheService } from "../cache/catalogue-cache.service";
import { API_ENV, DATABASE, OBJECT_STORAGE } from "../infra/tokens";

/**
 * Links to sanitized derivatives in the private media bucket. They outlive the cache TTL (60 s)
 * by a wide margin, so a cached response never carries a link about to expire.
 */
const IMAGE_LINK_SECONDS = 10 * 60;

/**
 * Shopper catalogue reads through the catalogue cache (roadmap step 58, ADR 0027). The age
 * ticket is checked by the route policy before any method here runs, including on cache hits.
 * Cache keys are built from validated, bounded input only. Cached values are the same for
 * every shopper: nothing personal is read or stored.
 */
@Injectable()
export class StoreCatalogService {
  private readonly log;

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
    @Inject(API_ENV) private readonly env: ApiEnv,
    private readonly cache: CatalogueCacheService,
  ) {
    this.log = createLogger({ service: "api-store-catalog", level: env.LOG_LEVEL });
  }

  /** Signing is local (no network call). A ready image always has every derivative. */
  private async image(row: StoreImageRow): Promise<StoreImage> {
    const urls = Object.fromEntries(
      await Promise.all(
        DERIVATIVE_NAMES.map(async (name) => {
          const key = row.derivativeKeys[name];
          if (!key) throw new Error("Store image without derivative");
          return [
            name,
            await this.storage.presignDownload("media", key, {
              expiresInSeconds: IMAGE_LINK_SECONDS,
            }),
          ];
        }),
      ),
    ) as StoreImage["urls"];
    return { alt: row.alt, width: row.width, height: row.height, urls };
  }

  /** A list card from its row; shared with search so both show the same fields. */
  async card(row: StoreProductCardRow): Promise<StoreProductCard> {
    return {
      slug: row.slug,
      name: row.name,
      type: row.type,
      brand: { name: row.brandName, slug: row.brandSlug },
      category: { name: row.categoryName, slug: row.categorySlug },
      puffCount: row.puffCount,
      isNew: row.isNew,
      priceFromFils: row.priceFromFils,
      compareAtPriceFils: row.compareAtPriceFils,
      variantCount: row.variantCount,
      soldOut: row.soldOut,
      updatedAt: new Date(row.updatedAt).toISOString(),
      image: row.image ? await this.image(row.image) : null,
    };
  }

  /**
   * Current data for the variants in a device cart. Not cached: the ID list is the shopper's own,
   * and a cart should see a deactivated or sold-out variant as soon as possible.
   */
  async cartLines(variantIds: readonly string[]): Promise<StoreCartLinesResponse> {
    const rows = await readStoreCartLines(this.db, variantIds);
    return {
      lines: await Promise.all(
        rows.map(async ({ image, ...row }) => ({
          ...row,
          image: image ? await this.image(image) : null,
        })),
      ),
    };
  }

  /** Cards for slugs a device remembered (saved items, recently viewed). Not cached. */
  async productCards(slugs: readonly string[]): Promise<StoreProductCardsResponse> {
    const found = await readStoreProductCards(this.db, slugs);
    return {
      items: await Promise.all(
        found.map(async ({ requested, row }) => ({ requested, card: await this.card(row) })),
      ),
    };
  }

  /** Shell settings. Cached like other catalogue reads: a change shows within the cache TTL. */
  async info(): Promise<StoreInfoResponse> {
    const settings = await this.cache.getOrLoad("store:info", () => readStoreInfo(this.db));
    // Only lets the storefront open or close its checkout page; the order route decides.
    return { ...settings, checkoutOpen: this.env.CHECKOUT_SUBMISSION_ENABLED };
  }

  /**
   * Checkout choices. Not cached: an area the Owner just switched off should leave the list at
   * once (the quote and the order check it again in any case).
   */
  async delivery(): Promise<StoreDeliveryResponse> {
    return (await readStoreDelivery(this.db)) as StoreDeliveryResponse;
  }

  brands(): Promise<StoreBrandsResponse> {
    return this.cache.getOrLoad("store:brands", async () => ({
      items: await Promise.all(
        (await listStoreBrands(this.db)).map(async (row) => ({
          name: row.name,
          slug: row.slug,
          description: row.description,
          seo: { title: row.seo.title ?? null, description: row.seo.description ?? null },
          productCount: row.productCount,
          formerSlugs: row.formerSlugs,
          logo: row.image ? await this.image(row.image) : null,
        })),
      ),
    }));
  }

  categories(): Promise<StoreCategoriesResponse> {
    return this.cache.getOrLoad("store:categories", async () => ({
      items: await Promise.all(
        (await listStoreCategories(this.db)).map(async (row) => ({
          name: row.name,
          slug: row.slug,
          description: row.description,
          seo: { title: row.seo.title ?? null, description: row.seo.description ?? null },
          productCount: row.productCount,
          formerSlugs: row.formerSlugs,
          image: row.image ? await this.image(row.image) : null,
        })),
      ),
    }));
  }

  /**
   * First pages are cached. Later pages are read directly: a cursor is free-form enough that
   * caching each one would let a client fill the cache with entries nobody else will ask for.
   */
  products(query: StoreProductsQuery): Promise<StoreProductsResponse> {
    // Refuse a malformed cursor before it can take a load slot or reach the database.
    if (query.cursor) {
      assertStoreCursor(query.cursor, query.sort);
      return this.loadProducts(query);
    }
    // Fixed field order: the same query always maps to the same key.
    const key = JSON.stringify([
      query.brand ?? null,
      query.category ?? null,
      query.type ?? null,
      query.sale ?? null,
      query.sort,
      query.limit,
    ]);
    return this.cache.getOrLoad(`store:products:${key}`, () => this.loadProducts(query));
  }

  /**
   * Filtered browsing without a search term (listing pages, parity G-S2, ADR 0086). Every value
   * is a validated slug, number, flag or bounded option, so first pages are cached like listings;
   * a typed term never comes here (free text would only fill the cache with other people's
   * typos). Later pages are read directly, as for listings.
   */
  browse(query: StoreSearchQuery): Promise<StoreSearchResponse> {
    if (query.cursor) return this.loadSearch(query);
    const sorted = (values: readonly string[] | undefined) =>
      values ? [...values].map((value) => value.toLowerCase()).sort() : null;
    // Fixed field order: the same filters always map to the same key.
    const key = JSON.stringify([
      query.type ?? null,
      sorted(query.brand),
      query.category ?? null,
      query.minPriceFils ?? null,
      query.maxPriceFils ?? null,
      query.minPuffs ?? null,
      query.maxPuffs ?? null,
      sorted(query.nicotine),
      // Taste filters (ADR 0103).
      sorted(query.origin),
      sorted(query.cooling),
      query.capsule ?? null,
      query.inStock ?? null,
      query.onSale ?? null,
      query.sort ?? null,
      query.limit,
    ]);
    return this.cache.getOrLoad(`store:browse:${key}`, () => this.loadSearch(query));
  }

  /** Search or browse results with current card data (images signed now). */
  async loadSearch(query: StoreSearchQuery): Promise<StoreSearchResponse> {
    const { rows, ...result } = await searchStoreProducts(this.db, query);
    return { ...result, items: await Promise.all(rows.map((row) => this.card(row))) };
  }

  private async loadProducts(query: StoreProductsQuery): Promise<StoreProductsResponse> {
    {
      const page = await listStoreProducts(this.db, query);
      return {
        items: await Promise.all(page.rows.map((row) => this.card(row))),
        nextCursor: page.nextCursor,
      };
    }
  }

  /**
   * Null when no visible product has, or had, this slug. A miss is never cached: unknown slugs
   * are unbounded, and caching them would push real entries out. The lookup that finds nothing
   * is a single indexed query.
   */
  async product(slug: string): Promise<StoreProductResponse | null> {
    try {
      return await this.cache.getOrLoad(`store:product:${slug}`, async () => {
        const product = await readStoreProduct(this.db, slug);
        if (!product) throw new NotVisible();
        return {
          ...product,
          specs: this.specs(product.type, product.specs),
          images: await Promise.all(
            product.images.map(async ({ variantId, ...row }) => ({
              ...(await this.image(row)),
              variantId,
            })),
          ),
        };
      });
    } catch (error) {
      if (error instanceof NotVisible) return null;
      throw error;
    }
  }

  /**
   * The published home sections (roadmap step 98, ADR 0066), assembled once and cached like
   * the catalogue: `content.published` and `catalog.changed` both drop it, and it lives at most
   * the cache TTL. Drafts are never read.
   */
  home(): Promise<StoreHomeResponse> {
    return this.cache.getOrLoad("store:content:home", async () => {
      const home = await readPublishedHome(this.db, (key) =>
        this.log.warn({ key }, "published content does not match its schema"),
      );
      const banner = async (value: HomeBanner) => ({
        title: value.title,
        subtitle: value.subtitle,
        cta: value.cta,
        image: value.image ? await this.image(value.image) : null,
      });
      const cards = (rows: StoreProductCardRow[]) => Promise.all(rows.map((row) => this.card(row)));
      return {
        ticker: home.ticker,
        heroSlides: await Promise.all(
          home.heroSlides.map(async (slide) => ({
            ...(await banner(slide)),
            style: slide.style,
            eyebrow: slide.eyebrow,
            secondaryCta: slide.secondaryCta,
            mobileImage: slide.mobileImage ? await this.image(slide.mobileImage) : null,
          })),
        ),
        featured: await cards(home.featured),
        bestSellers: await cards(home.bestSellers),
        brands: home.brands,
        banners: await Promise.all(home.banners.map(banner)),
        offers: home.offers
          ? { title: home.offers.title, products: await cards(home.offers.products) }
          : null,
      };
    });
  }

  /**
   * Specs are written through the admin contract, so this parse normally succeeds. A row that
   * does not fit (edited outside the API) shows no specifications instead of failing the page.
   */
  private specs(type: ProductType, stored: unknown): StoreProductResponse["specs"] {
    const parsed = SPECS[type].safeParse(stored);
    if (parsed.success) return parsed.data;
    this.log.warn({ type }, "stored product specs do not match the contract");
    return { extra: [] };
  }
}

const SPECS = {
  disposable: disposableSpecsSchema,
  kit: kitSpecsSchema,
  device: deviceSpecsSchema,
  sticks: sticksSpecsSchema,
} as const;

/** Loader signal for "nothing a shopper may see"; errors are never cached. */
class NotVisible extends Error {}
