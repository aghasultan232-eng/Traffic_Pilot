import * as cheerio from 'cheerio';
import { env } from '../config/env.ts';
import { safeFetchPublicUrl, validatePublicWebsiteUrl } from './ssrf.ts';
import { toUserFriendlyError } from '../utils/userErrors.ts';

export interface CrawledPageData {
  url: string;
  statusCode: number;
  ttfbMs: number;
  htmlSizeBytes: number;
  title: string;
  titleLength: number;
  metaDescription: string;
  metaDescriptionLength: number;
  canonicalUrl: string;
  metaRobots: string;
  h1s: string[];
  h2Count: number;
  h3Count: number;
  wordCount: number;
  textSnippet: string;
  internalLinks: string[];
  externalLinksCount: number;
  totalImages: number;
  imagesWithoutAlt: number;
  hasViewportMeta: boolean;
  hasJsonLd: boolean;
  hasOpenGraph: boolean;
  renderBlockingScripts: number;
  stylesheetsCount: number;
  isHttps: boolean;
  cacheControl: string;
}

export interface BrokenLinkItem {
  sourceUrl: string;
  targetUrl: string;
  statusCode: number;
  reason: string;
}

export interface PageSpeedMetrics {
  available: boolean;
  strategy: 'mobile' | 'desktop';
  performanceScore: number | null;
  seoScore: number | null;
  accessibilityScore: number | null;
  lcpMs: number | null;
  cls: number | null;
  inpOrTbtMs: number | null;
  fcpMs: number | null;
  error?: string;
}

export interface WebsiteCrawlResult {
  normalizedUrl: string;
  domain: string;
  isHttps: boolean;
  availabilityOk: boolean;
  homepageStatus: number;
  homepageTtfbMs: number;
  redirectCount: number;
  robotsTxtFound: boolean;
  robotsDisallowsAll: boolean;
  sitemapFound: boolean;
  sitemapUrlCount: number;
  pages: CrawledPageData[];
  brokenLinks: BrokenLinkItem[];
  duplicateTitles: string[];
  duplicateMetaDescriptions: string[];
  pageSpeedMobile: PageSpeedMetrics;
  pageSpeedDesktop: PageSpeedMetrics;
}

function parsePageHtml(pageUrl: string, html: string, statusCode: number, ttfbMs: number, headers: Headers): CrawledPageData {
  const $ = cheerio.load(html);
  const parsedOrigin = new URL(pageUrl).origin;

  const title = $('title').first().text().replace(/\s+/g, ' ').trim();
  const metaDescription =
    $('meta[name="description"]').attr('content')?.replace(/\s+/g, ' ').trim() || '';
  const canonicalUrl = $('link[rel="canonical"]').attr('href')?.trim() || '';
  const metaRobots = $('meta[name="robots"]').attr('content')?.toLowerCase().trim() || '';
  const hasViewportMeta = $('meta[name="viewport"]').length > 0;
  const hasJsonLd = $('script[type="application/ld+json"]').length > 0;
  const hasOpenGraph = $('meta[property^="og:"]').length > 0;

  const h1s = $('h1')
    .map((_, el) => $(el).text().replace(/\s+/g, ' ').trim())
    .get()
    .filter(Boolean);
  const h2Count = $('h2').length;
  const h3Count = $('h3').length;

  const renderBlockingScripts = $('head script[src]:not([async]):not([defer])').length;
  const stylesheetsCount = $('link[rel="stylesheet"]').length;

  const totalImages = $('img').length;
  const imagesWithoutAlt = $('img').filter((_, el) => {
    const alt = $(el).attr('alt');
    return alt === undefined || alt.trim() === '';
  }).length;

  const internalLinksSet = new Set<string>();
  let externalLinksCount = 0;

  $('a[href]').each((_, el) => {
    const href = ($(el).attr('href') || '').trim();
    if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('javascript:')) {
      return;
    }
    try {
      const resolved = new URL(href, pageUrl);
      if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return;
      resolved.hash = '';
      if (resolved.origin === parsedOrigin) {
        internalLinksSet.add(resolved.toString());
      } else {
        externalLinksCount += 1;
      }
    } catch {
      // ignore invalid href
    }
  });

  // Extract visible body text for word count
  $('script, style, noscript, svg').remove();
  const bodyText = $('body').text().replace(/\s+/g, ' ').trim();
  const words = bodyText ? bodyText.split(' ').filter((w) => w.length > 0) : [];

  return {
    url: pageUrl,
    statusCode,
    ttfbMs,
    htmlSizeBytes: Buffer.byteLength(html, 'utf8'),
    title,
    titleLength: title.length,
    metaDescription,
    metaDescriptionLength: metaDescription.length,
    canonicalUrl,
    metaRobots,
    h1s,
    h2Count,
    h3Count,
    wordCount: words.length,
    textSnippet: bodyText.slice(0, 700),
    internalLinks: Array.from(internalLinksSet),
    externalLinksCount,
    totalImages,
    imagesWithoutAlt,
    hasViewportMeta,
    hasJsonLd,
    hasOpenGraph,
    renderBlockingScripts,
    stylesheetsCount,
    isHttps: pageUrl.startsWith('https://'),
    cacheControl: headers.get('cache-control') || '',
  };
}

async function fetchPageSpeed(url: string, strategy: 'mobile' | 'desktop'): Promise<PageSpeedMetrics> {
  try {
    const endpoint = new URL('https://www.googleapis.com/pagespeedonline/v5/runPagespeed');
    endpoint.searchParams.set('url', url);
    endpoint.searchParams.set('strategy', strategy);
    endpoint.searchParams.append('category', 'performance');
    endpoint.searchParams.append('category', 'seo');
    endpoint.searchParams.append('category', 'accessibility');
    if (env.pagespeedApiKey) {
      endpoint.searchParams.set('key', env.pagespeedApiKey);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 14000);
    const res = await fetch(endpoint.toString(), { signal: controller.signal });
    clearTimeout(timer);

    if (!res.ok) {
      return {
        available: false,
        strategy,
        performanceScore: null,
        seoScore: null,
        accessibilityScore: null,
        lcpMs: null,
        cls: null,
        inpOrTbtMs: null,
        fcpMs: null,
        error: 'Live speed test data is temporarily unavailable. Core website checks were still completed.',
      };
    }

    const data = (await res.json()) as {
      lighthouseResult?: {
        categories?: Record<string, { score?: number }>;
        audits?: Record<string, { numericValue?: number }>;
      };
    };

    const cats = data.lighthouseResult?.categories || {};
    const audits = data.lighthouseResult?.audits || {};

    return {
      available: true,
      strategy,
      performanceScore:
        typeof cats.performance?.score === 'number' ? Math.round(cats.performance.score * 100) : null,
      seoScore: typeof cats.seo?.score === 'number' ? Math.round(cats.seo.score * 100) : null,
      accessibilityScore:
        typeof cats.accessibility?.score === 'number'
          ? Math.round(cats.accessibility.score * 100)
          : null,
      lcpMs:
        typeof audits['largest-contentful-paint']?.numericValue === 'number'
          ? Math.round(audits['largest-contentful-paint'].numericValue)
          : null,
      cls:
        typeof audits['cumulative-layout-shift']?.numericValue === 'number'
          ? Number(audits['cumulative-layout-shift'].numericValue.toFixed(3))
          : null,
      inpOrTbtMs:
        typeof audits['total-blocking-time']?.numericValue === 'number'
          ? Math.round(audits['total-blocking-time'].numericValue)
          : null,
      fcpMs:
        typeof audits['first-contentful-paint']?.numericValue === 'number'
          ? Math.round(audits['first-contentful-paint'].numericValue)
          : null,
    };
  } catch {
    return {
      available: false,
      strategy,
      performanceScore: null,
      seoScore: null,
      accessibilityScore: null,
      lcpMs: null,
      cls: null,
      inpOrTbtMs: null,
      fcpMs: null,
      error: 'Live speed test timed out. Core website checks were still completed.',
    };
  }
}

export async function checkAvailabilityAndCrawlHomepage(rawUrl: string) {
  const validated = await validatePublicWebsiteUrl(rawUrl);
  const homeRes = await safeFetchPublicUrl(validated.normalizedUrl, { timeoutMs: 12000 });
  const origin = new URL(homeRes.finalUrl).origin;
  const homepage = parsePageHtml(
    homeRes.finalUrl,
    homeRes.bodyText,
    homeRes.status,
    homeRes.ttfbMs,
    homeRes.headers
  );

  return {
    validated,
    origin,
    homeRes,
    homepage,
  };
}

export async function crawlRemainingPagesAndChecks(params: {
  origin: string;
  homepage: CrawledPageData;
  maxPages: number;
}): Promise<{
  pages: CrawledPageData[];
  brokenLinks: BrokenLinkItem[];
  robotsTxtFound: boolean;
  robotsDisallowsAll: boolean;
  sitemapFound: boolean;
  sitemapUrlCount: number;
  duplicateTitles: string[];
  duplicateMetaDescriptions: string[];
}> {
  const { origin, homepage, maxPages } = params;

  // Check robots.txt and sitemap.xml concurrently
  let robotsTxtFound = false;
  let robotsDisallowsAll = false;
  let sitemapFound = false;
  let sitemapUrlCount = 0;

  const [robotsRes, sitemapRes] = await Promise.allSettled([
    safeFetchPublicUrl(`${origin}/robots.txt`, { timeoutMs: 6000, maxBytes: 200_000 }),
    safeFetchPublicUrl(`${origin}/sitemap.xml`, { timeoutMs: 6000, maxBytes: 500_000 }),
  ]);

  if (robotsRes.status === 'fulfilled' && robotsRes.value.ok) {
    robotsTxtFound = true;
    const text = robotsRes.value.bodyText.toLowerCase();
    if (/user-agent:\s*\*[\s\S]*?disallow:\s*\/\s*($|\n)/i.test(text)) {
      robotsDisallowsAll = true;
    }
  }

  if (sitemapRes.status === 'fulfilled' && sitemapRes.value.ok && sitemapRes.value.bodyText.includes('<url')) {
    sitemapFound = true;
    const matches = sitemapRes.value.bodyText.match(/<loc>/gi);
    sitemapUrlCount = matches ? matches.length : 0;
  }

  const visited = new Set<string>([homepage.url]);
  const crawledUrls = new Set<string>([homepage.url]);
  const queue = homepage.internalLinks.filter((u) => !visited.has(u)).slice(0, Math.max(0, maxPages - 1));
  const pages: CrawledPageData[] = [homepage];
  const brokenLinks: BrokenLinkItem[] = [];

  for (const target of queue) {
    if (visited.has(target)) continue;
    visited.add(target);
    try {
      const res = await safeFetchPublicUrl(target, { timeoutMs: 8000 });
      if (res.status >= 400) {
        brokenLinks.push({
          sourceUrl: homepage.url,
          targetUrl: target,
          statusCode: res.status,
          reason:
            res.status === 404
              ? 'Page not found (404)'
              : res.status === 403
              ? 'Access restricted (403)'
              : res.status >= 500
              ? `Website server error (${res.status})`
              : `Page unavailable (${res.status})`,
        });
      } else if (
        !crawledUrls.has(res.finalUrl) &&
        ((res.headers.get('content-type') || '').includes('text/html') || res.bodyText.includes('<html'))
      ) {
        crawledUrls.add(res.finalUrl);
        pages.push(parsePageHtml(res.finalUrl, res.bodyText, res.status, res.ttfbMs, res.headers));
      }
    } catch (err) {
      brokenLinks.push({
        sourceUrl: homepage.url,
        targetUrl: target,
        statusCode: 0,
        reason: toUserFriendlyError(err, 'Unable to reach page', 'website'),
      });
    }
  }

  const titleCounts = new Map<string, number>();
  const metaCounts = new Map<string, number>();

  for (const p of pages) {
    if (p.title) {
      const key = p.title.toLowerCase();
      titleCounts.set(key, (titleCounts.get(key) || 0) + 1);
    }
    if (p.metaDescription) {
      const key = p.metaDescription.toLowerCase();
      metaCounts.set(key, (metaCounts.get(key) || 0) + 1);
    }
  }

  const duplicateTitles = Array.from(titleCounts.entries())
    .filter(([, count]) => count > 1)
    .map(([title]) => title);

  const duplicateMetaDescriptions = Array.from(metaCounts.entries())
    .filter(([, count]) => count > 1)
    .map(([meta]) => meta);

  return {
    pages,
    brokenLinks,
    robotsTxtFound,
    robotsDisallowsAll,
    sitemapFound,
    sitemapUrlCount,
    duplicateTitles,
    duplicateMetaDescriptions,
  };
}

export async function runPageSpeedChecks(url: string) {
  const [mobile, desktop] = await Promise.all([
    fetchPageSpeed(url, 'mobile'),
    fetchPageSpeed(url, 'desktop'),
  ]);
  return { mobile, desktop };
}
