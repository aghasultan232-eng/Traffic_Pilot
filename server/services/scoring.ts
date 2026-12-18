import type { WebsiteCrawlResult } from './crawler.ts';

export interface ScoreRuleDeduction {
  category: 'seo' | 'technical' | 'performance' | 'content' | 'mobile';
  rule: string;
  pointsDeducted: number;
  reason: string;
}

export interface ComputedFinding {
  category: 'seo' | 'technical' | 'performance' | 'content' | 'mobile';
  severity: 'critical' | 'high' | 'medium' | 'low';
  title: string;
  description: string;
  affectedUrl: string;
  evidence: string;
  measurementType: 'measured' | 'third_party_estimate' | 'ai_analysis';
  scoreImpact: number;
}

export interface ExplainableScoreResult {
  overallScore: number;
  seoScore: number;
  technicalScore: number;
  performanceScore: number;
  contentScore: number;
  mobileScore: number;
  scoreLabel: 'Critical' | 'Needs Improvement' | 'Good' | 'Very Good' | 'Excellent';
  scoreBreakdown: {
    maxScores: { seo: 25; technical: 20; performance: 20; content: 20; mobile: 15 };
    deductions: ScoreRuleDeduction[];
    disclaimer: string;
  };
  findings: ComputedFinding[];
}

export function getScoreLabel(score: number): ExplainableScoreResult['scoreLabel'] {
  if (score <= 39) return 'Critical';
  if (score <= 59) return 'Needs Improvement';
  if (score <= 79) return 'Good';
  if (score <= 89) return 'Very Good';
  return 'Excellent';
}

export function calculateExplainableScore(crawl: WebsiteCrawlResult): ExplainableScoreResult {
  let seo = 25;
  let technical = 20;
  let performance = 20;
  let content = 20;
  let mobile = 15;

  const deductions: ScoreRuleDeduction[] = [];
  const findings: ComputedFinding[] = [];

  const home = crawl.pages[0];

  const deduct = (
    cat: ScoreRuleDeduction['category'],
    points: number,
    rule: string,
    reason: string
  ) => {
    const applied = Math.max(0, points);
    if (cat === 'seo') seo = Math.max(0, seo - applied);
    if (cat === 'technical') technical = Math.max(0, technical - applied);
    if (cat === 'performance') performance = Math.max(0, performance - applied);
    if (cat === 'content') content = Math.max(0, content - applied);
    if (cat === 'mobile') mobile = Math.max(0, mobile - applied);
    deductions.push({ category: cat, rule, pointsDeducted: applied, reason });
  };

  // --- A. SEO (25 pts) ---
  if (!home.title) {
    deduct('seo', 6, 'Homepage Title Tag', 'Homepage is missing a <title> tag.');
    findings.push({
      category: 'seo',
      severity: 'critical',
      title: 'Homepage missing <title> tag',
      description: 'The homepage HTML has no <title> element, preventing search engines from displaying a clear page headline in search results.',
      affectedUrl: home.url,
      evidence: '0 characters found in <title>',
      measurementType: 'measured',
      scoreImpact: 6,
    });
  } else if (home.titleLength < 25 || home.titleLength > 65) {
    deduct('seo', 3, 'Homepage Title Length', `Title length is ${home.titleLength} characters (ideal: 30-60).`);
    findings.push({
      category: 'seo',
      severity: 'high',
      title: 'Homepage title length is suboptimal',
      description: `Your homepage title is ${home.titleLength} characters. Titles under 25 characters miss keyword context, while titles over 65 characters get truncated in search results.`,
      affectedUrl: home.url,
      evidence: `Current title (${home.titleLength} chars): "${home.title}"`,
      measurementType: 'measured',
      scoreImpact: 3,
    });
  }

  if (!home.metaDescription) {
    deduct('seo', 4, 'Meta Description', 'Homepage is missing a meta description.');
    findings.push({
      category: 'seo',
      severity: 'high',
      title: 'Missing homepage meta description',
      description: 'Search engines have no explicit summary snippet for your homepage, reducing click-through rates from organic search.',
      affectedUrl: home.url,
      evidence: 'No <meta name="description"> tag present',
      measurementType: 'measured',
      scoreImpact: 4,
    });
  } else if (home.metaDescriptionLength < 70 || home.metaDescriptionLength > 165) {
    deduct('seo', 2, 'Meta Description Length', `Meta description is ${home.metaDescriptionLength} characters (ideal: 110-155).`);
    findings.push({
      category: 'seo',
      severity: 'medium',
      title: 'Meta description length outside ideal range',
      description: `Current meta description is ${home.metaDescriptionLength} characters.`,
      affectedUrl: home.url,
      evidence: `"${home.metaDescription.slice(0, 120)}"`,
      measurementType: 'measured',
      scoreImpact: 2,
    });
  }

  if (home.h1s.length === 0) {
    deduct('seo', 4, 'Primary H1 Heading', 'Homepage has no <h1> heading.');
    findings.push({
      category: 'seo',
      severity: 'critical',
      title: 'Missing primary H1 heading on homepage',
      description: 'No <h1> tag was detected on the homepage, weakening topical clarity for visitors and search crawlers.',
      affectedUrl: home.url,
      evidence: '0 <h1> elements found',
      measurementType: 'measured',
      scoreImpact: 4,
    });
  } else if (home.h1s.length > 1) {
    deduct('seo', 2, 'Multiple H1 Headings', `Homepage contains ${home.h1s.length} H1 tags.`);
    findings.push({
      category: 'seo',
      severity: 'medium',
      title: 'Multiple H1 tags detected on homepage',
      description: `Found ${home.h1s.length} H1 headings. Use one primary H1 for the core page topic and H2-H3 for subsections.`,
      affectedUrl: home.url,
      evidence: home.h1s.slice(0, 3).join(' | '),
      measurementType: 'measured',
      scoreImpact: 2,
    });
  }

  if (!home.canonicalUrl) {
    deduct('seo', 2, 'Canonical Tag', 'Homepage lacks a rel="canonical" link.');
    findings.push({
      category: 'seo',
      severity: 'medium',
      title: 'Missing canonical URL tag',
      description: 'Without a canonical tag, URL query variations or www/non-www routes risk duplicate indexing signals.',
      affectedUrl: home.url,
      evidence: 'No <link rel="canonical"> element found',
      measurementType: 'measured',
      scoreImpact: 2,
    });
  }

  if (!home.hasJsonLd) {
    deduct('seo', 2, 'Structured Data', 'No JSON-LD schema markup found on homepage.');
    findings.push({
      category: 'seo',
      severity: 'low',
      title: 'Missing JSON-LD structured data',
      description: 'Adding Organization, WebSite, or LocalBusiness schema helps search engines qualify your site for rich snippets.',
      affectedUrl: home.url,
      evidence: '0 <script type="application/ld+json"> tags found',
      measurementType: 'measured',
      scoreImpact: 2,
    });
  }

  if (crawl.duplicateTitles.length > 0) {
    deduct('seo', 3, 'Duplicate Page Titles', `${crawl.duplicateTitles.length} duplicate title(s) found across crawled pages.`);
    findings.push({
      category: 'seo',
      severity: 'high',
      title: 'Duplicate page titles across internal pages',
      description: 'Multiple pages share identical <title> tags, causing keyword cannibalization.',
      affectedUrl: home.url,
      evidence: crawl.duplicateTitles.slice(0, 3).join(', '),
      measurementType: 'measured',
      scoreImpact: 3,
    });
  }

  const totalMissingAlts = crawl.pages.reduce((acc, p) => acc + p.imagesWithoutAlt, 0);
  if (totalMissingAlts > 0) {
    const pts = Math.min(4, Math.ceil(totalMissingAlts / 3));
    deduct('seo', pts, 'Image Alt Attributes', `${totalMissingAlts} image(s) missing alt text across crawled pages.`);
    findings.push({
      category: 'seo',
      severity: totalMissingAlts >= 5 ? 'high' : 'medium',
      title: `${totalMissingAlts} images missing descriptive alt attributes`,
      description: 'Missing alt text hurts accessibility and removes image search discovery opportunities.',
      affectedUrl: home.url,
      evidence: `${totalMissingAlts} <img> tags lack alt descriptions across ${crawl.pages.length} page(s)`,
      measurementType: 'measured',
      scoreImpact: pts,
    });
  }

  // --- B. TECHNICAL HEALTH (20 pts) ---
  if (!crawl.isHttps) {
    deduct('technical', 8, 'HTTPS Encryption', 'Site is not served over HTTPS.');
    findings.push({
      category: 'technical',
      severity: 'critical',
      title: 'Website is not enforcing HTTPS',
      description: 'Modern browsers flag HTTP sites as Not Secure, hurting visitor trust and search rankings.',
      affectedUrl: home.url,
      evidence: `Final URL scheme: ${new URL(home.url).protocol}`,
      measurementType: 'measured',
      scoreImpact: 8,
    });
  }

  if (crawl.robotsDisallowsAll) {
    deduct('technical', 8, 'Robots.txt Blocking', 'robots.txt contains Disallow: / blocking crawlers.');
    findings.push({
      category: 'technical',
      severity: 'critical',
      title: 'robots.txt is blocking search engine crawlers',
      description: 'Your robots.txt file contains a blanket Disallow: / directive that prevents search indexing.',
      affectedUrl: `${new URL(home.url).origin}/robots.txt`,
      evidence: 'Disallow: / detected for User-agent: *',
      measurementType: 'measured',
      scoreImpact: 8,
    });
  } else if (!crawl.robotsTxtFound) {
    deduct('technical', 2, 'Robots.txt Presence', 'No /robots.txt file found.');
    findings.push({
      category: 'technical',
      severity: 'low',
      title: 'Missing robots.txt file',
      description: 'Adding a clean robots.txt helps guide search engine crawl budget and reference your XML sitemap.',
      affectedUrl: `${new URL(home.url).origin}/robots.txt`,
      evidence: 'HTTP 404 or missing /robots.txt',
      measurementType: 'measured',
      scoreImpact: 2,
    });
  }

  if (!crawl.sitemapFound) {
    deduct('technical', 4, 'XML Sitemap', 'No /sitemap.xml file detected.');
    findings.push({
      category: 'technical',
      severity: 'high',
      title: 'Missing XML Sitemap (/sitemap.xml)',
      description: 'Without an XML sitemap, search engines may take longer to discover and index key commercial pages.',
      affectedUrl: `${new URL(home.url).origin}/sitemap.xml`,
      evidence: 'No valid XML <url> entries found at /sitemap.xml',
      measurementType: 'measured',
      scoreImpact: 4,
    });
  }

  if (crawl.brokenLinks.length > 0) {
    const pts = Math.min(6, crawl.brokenLinks.length * 2);
    deduct('technical', pts, 'Broken Internal Links', `${crawl.brokenLinks.length} broken internal link(s) detected.`);
    findings.push({
      category: 'technical',
      severity: 'critical',
      title: `${crawl.brokenLinks.length} broken internal link(s) discovered`,
      description: 'Broken internal links waste crawl budget and create dead-end experiences for visitors.',
      affectedUrl: crawl.brokenLinks[0].targetUrl,
      evidence: crawl.brokenLinks.map((b) => `${b.targetUrl} (${b.reason})`).slice(0, 3).join('; '),
      measurementType: 'measured',
      scoreImpact: pts,
    });
  }

  if (home.metaRobots.includes('noindex')) {
    deduct('technical', 8, 'Meta Noindex', 'Homepage has a noindex directive.');
    findings.push({
      category: 'technical',
      severity: 'critical',
      title: 'Homepage contains meta robots noindex directive',
      description: 'Search engines are explicitly instructed not to index your homepage.',
      affectedUrl: home.url,
      evidence: `meta robots="${home.metaRobots}"`,
      measurementType: 'measured',
      scoreImpact: 8,
    });
  }

  // --- C. PERFORMANCE (20 pts) ---
  if (home.ttfbMs > 1200) {
    deduct('performance', 6, 'Server TTFB', `Homepage TTFB is ${home.ttfbMs}ms (target < 600ms).`);
    findings.push({
      category: 'performance',
      severity: 'high',
      title: `Slow server response time (${home.ttfbMs} ms TTFB)`,
      description: 'Slow Time to First Byte delays page rendering for visitors and lowers crawl efficiency.',
      affectedUrl: home.url,
      evidence: `Measured TTFB: ${home.ttfbMs} ms`,
      measurementType: 'measured',
      scoreImpact: 6,
    });
  } else if (home.ttfbMs > 600) {
    deduct('performance', 3, 'Server TTFB', `Homepage TTFB is ${home.ttfbMs}ms (target < 600ms).`);
    findings.push({
      category: 'performance',
      severity: 'medium',
      title: `Moderate server response latency (${home.ttfbMs} ms TTFB)`,
      description: 'Reducing server latency or enabling edge caching will improve initial load perception.',
      affectedUrl: home.url,
      evidence: `Measured TTFB: ${home.ttfbMs} ms`,
      measurementType: 'measured',
      scoreImpact: 3,
    });
  }

  if (home.renderBlockingScripts > 2) {
    const pts = Math.min(5, home.renderBlockingScripts);
    deduct('performance', pts, 'Render-Blocking Scripts', `${home.renderBlockingScripts} blocking script(s) in <head>.`);
    findings.push({
      category: 'performance',
      severity: 'medium',
      title: `${home.renderBlockingScripts} render-blocking scripts in <head>`,
      description: 'Scripts without defer or async block HTML parsing before visitors see your primary content.',
      affectedUrl: home.url,
      evidence: `${home.renderBlockingScripts} <script src="..."> tags in <head> lacking async/defer`,
      measurementType: 'measured',
      scoreImpact: pts,
    });
  }

  if (crawl.pageSpeedMobile.available && crawl.pageSpeedMobile.performanceScore !== null) {
    const psiScore = crawl.pageSpeedMobile.performanceScore;
    if (psiScore < 50) {
      deduct('performance', 8, 'Mobile Core Web Vitals (PSI)', `PageSpeed Mobile score is ${psiScore}/100.`);
      findings.push({
        category: 'performance',
        severity: 'critical',
        title: `Poor Mobile PageSpeed score (${psiScore}/100)`,
        description: 'Google PageSpeed Insights measured slow mobile rendering and Core Web Vitals bottlenecks.',
        affectedUrl: home.url,
        evidence: `LCP: ${crawl.pageSpeedMobile.lcpMs ?? 'N/A'}ms · CLS: ${crawl.pageSpeedMobile.cls ?? 'N/A'} · TBT: ${crawl.pageSpeedMobile.inpOrTbtMs ?? 'N/A'}ms`,
        measurementType: 'third_party_estimate',
        scoreImpact: 8,
      });
    } else if (psiScore < 80) {
      deduct('performance', 4, 'Mobile Core Web Vitals (PSI)', `PageSpeed Mobile score is ${psiScore}/100.`);
      findings.push({
        category: 'performance',
        severity: 'medium',
        title: `Mobile PageSpeed optimization opportunity (${psiScore}/100)`,
        description: 'Improving Largest Contentful Paint and script execution can lift mobile conversions.',
        affectedUrl: home.url,
        evidence: `LCP: ${crawl.pageSpeedMobile.lcpMs ?? 'N/A'}ms · CLS: ${crawl.pageSpeedMobile.cls ?? 'N/A'}`,
        measurementType: 'third_party_estimate',
        scoreImpact: 4,
      });
    }
  }

  if (home.htmlSizeBytes > 350_000) {
    deduct('performance', 3, 'HTML Document Weight', `Homepage HTML is ${Math.round(home.htmlSizeBytes / 1024)} KB.`);
    findings.push({
      category: 'performance',
      severity: 'medium',
      title: 'Heavy initial HTML payload',
      description: `Homepage HTML document size is ${Math.round(home.htmlSizeBytes / 1024)} KB, slowing mobile parsing.`,
      affectedUrl: home.url,
      evidence: `${home.htmlSizeBytes} bytes`,
      measurementType: 'measured',
      scoreImpact: 3,
    });
  }

  // --- D. CONTENT QUALITY (20 pts) ---
  if (home.wordCount < 250) {
    deduct('content', 8, 'Homepage Word Count', `Homepage has only ${home.wordCount} visible words.`);
    findings.push({
      category: 'content',
      severity: 'high',
      title: `Thin homepage copy (${home.wordCount} words)`,
      description: 'Search engines struggle to understand value propositions and target commercial keywords when homepage copy is under 300 words.',
      affectedUrl: home.url,
      evidence: `${home.wordCount} words detected on homepage`,
      measurementType: 'measured',
      scoreImpact: 8,
    });
  } else if (home.wordCount < 450) {
    deduct('content', 3, 'Homepage Depth', `Homepage has ${home.wordCount} words; richer buyer-intent copy can improve rankings.`);
  }

  const thinSubpages = crawl.pages.filter((p, idx) => idx > 0 && p.wordCount < 250);
  if (thinSubpages.length > 0) {
    const pts = Math.min(6, thinSubpages.length * 2);
    deduct('content', pts, 'Thin Internal Pages', `${thinSubpages.length} internal page(s) have fewer than 250 words.`);
    findings.push({
      category: 'content',
      severity: 'medium',
      title: `${thinSubpages.length} internal page(s) flagged for thin content`,
      description: 'Pages with sparse copy rarely rank for competitive US commercial queries.',
      affectedUrl: thinSubpages[0].url,
      evidence: thinSubpages.map((p) => `${p.url} (${p.wordCount} words)`).slice(0, 3).join('; '),
      measurementType: 'measured',
      scoreImpact: pts,
    });
  }

  if (home.h2Count === 0) {
    deduct('content', 3, 'Section Structure', 'Homepage uses no H2 subheadings to structure topics.');
    findings.push({
      category: 'content',
      severity: 'medium',
      title: 'No H2 subheadings structuring homepage content',
      description: 'Clear H2 sections help both readers and search engines scan services, benefits, and search topics.',
      affectedUrl: home.url,
      evidence: '0 <h2> elements found',
      measurementType: 'measured',
      scoreImpact: 3,
    });
  }

  if (home.internalLinks.length < 3) {
    deduct('content', 3, 'Internal Linking', `Only ${home.internalLinks.length} internal links found on homepage.`);
    findings.push({
      category: 'content',
      severity: 'medium',
      title: 'Weak internal linking from homepage',
      description: 'Adding contextual links to core service, pricing, and resource pages distributes authority across your site.',
      affectedUrl: home.url,
      evidence: `${home.internalLinks.length} internal links detected`,
      measurementType: 'measured',
      scoreImpact: 3,
    });
  }

  // --- E. MOBILE OPTIMIZATION (15 pts) ---
  if (!home.hasViewportMeta) {
    deduct('mobile', 9, 'Viewport Meta Tag', 'Homepage is missing <meta name="viewport">.');
    findings.push({
      category: 'mobile',
      severity: 'critical',
      title: 'Missing mobile viewport meta tag',
      description: 'Without a responsive viewport tag, mobile browsers zoom out to desktop layout, causing poor mobile usability.',
      affectedUrl: home.url,
      evidence: 'No <meta name="viewport"> found',
      measurementType: 'measured',
      scoreImpact: 9,
    });
  }

  if (crawl.pageSpeedMobile.available && crawl.pageSpeedMobile.accessibilityScore !== null && crawl.pageSpeedMobile.accessibilityScore < 80) {
    deduct('mobile', 4, 'Mobile Accessibility & Tap Targets', `Mobile accessibility score is ${crawl.pageSpeedMobile.accessibilityScore}/100.`);
    findings.push({
      category: 'mobile',
      severity: 'medium',
      title: `Mobile usability & accessibility gaps (${crawl.pageSpeedMobile.accessibilityScore}/100)`,
      description: 'Contrast, tap target spacing, or ARIA labeling issues can degrade mobile conversion rates.',
      affectedUrl: home.url,
      evidence: `Lighthouse mobile accessibility: ${crawl.pageSpeedMobile.accessibilityScore}/100`,
      measurementType: 'third_party_estimate',
      scoreImpact: 4,
    });
  }

  const overallScore = Math.max(
    0,
    Math.min(100, seo + technical + performance + content + mobile)
  );

  return {
    overallScore,
    seoScore: seo,
    technicalScore: technical,
    performanceScore: performance,
    contentScore: content,
    mobileScore: mobile,
    scoreLabel: getScoreLabel(overallScore),
    scoreBreakdown: {
      maxScores: { seo: 25, technical: 20, performance: 20, content: 20, mobile: 15 },
      deductions,
      disclaimer:
        'This score measures technical, SEO, content, and performance factors observed during your crawl. It is a diagnostic benchmark and does not guarantee specific Google search rankings or future visitor volume.',
    },
    findings,
  };
}
