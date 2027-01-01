import type { AuditFinding, AuditReport, PublicBrandingConfig } from '../types';

// Sanitize characters outside standard WinAnsi range so built-in PDF fonts never render garbled glyphs.
function pdfText(input: unknown): string {
  const raw = String(input ?? '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00B7/g, ' | ')
    .replace(/\u2192/g, '->')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return raw;
}

function formatMs(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'N/A';
  if (val >= 1000) return `${(val / 1000).toFixed(2)}s`;
  return `${Math.round(val)} ms`;
}

function getScoreRgb(score: number): [number, number, number] {
  if (score <= 39) return [220, 38, 38]; // rose-600
  if (score <= 59) return [217, 119, 6]; // amber-600
  if (score <= 79) return [37, 99, 235]; // blue-600
  return [22, 163, 74]; // emerald-600
}

function getSeverityRgb(sev: AuditFinding['severity']): [number, number, number] {
  if (sev === 'critical') return [190, 18, 60];
  if (sev === 'high') return [180, 83, 9];
  if (sev === 'medium') return [29, 78, 216];
  return [71, 85, 105];
}

function safeFilename(domain: string, brandName = 'traffic-pilot'): string {
  const brandSlug = brandName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30);
  const cleaned = domain
    .toLowerCase()
    .replace(/^www\./, '')
    .replace(/[^a-z0-9.-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  const dateStamp = new Date().toISOString().slice(0, 10);
  return `${brandSlug || 'seo'}-audit-${cleaned || 'website'}-${dateStamp}.pdf`;
}

export async function downloadAuditPdf(
  audit: AuditReport,
  branding?: Partial<PublicBrandingConfig>
): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const brandName = (branding?.brandName || 'Traffic Pilot').trim();
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 40;
  const contentWidth = pageWidth - marginX * 2;
  const topY = 44;
  const bottomLimit = pageHeight - 48;
  let y = topY;

  const ensureSpace = (needed: number) => {
    if (y + needed > bottomLimit) {
      doc.addPage();
      y = topY;
    }
  };

  const drawSectionTitle = (title: string, subtitle?: string) => {
    ensureSpace(subtitle ? 46 : 32);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(15, 23, 42);
    doc.text(pdfText(title), marginX, y);
    y += 5;
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.8);
    doc.line(marginX, y, marginX + contentWidth, y);
    y += 14;
    if (subtitle) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(100, 116, 139);
      const lines = doc.splitTextToSize(pdfText(subtitle), contentWidth) as string[];
      doc.text(lines, marginX, y);
      y += lines.length * 11 + 6;
    }
  };

  const writeWrapped = (
    text: string,
    x: number,
    maxW: number,
    opts?: { size?: number; bold?: boolean; color?: [number, number, number]; lineHeight?: number }
  ) => {
    const size = opts?.size ?? 9;
    const lh = opts?.lineHeight ?? size * 1.38;
    const lines = doc.splitTextToSize(pdfText(text), maxW) as string[];
    for (const line of lines) {
      ensureSpace(lh + 2);
      doc.setFont('helvetica', opts?.bold ? 'bold' : 'normal');
      doc.setFontSize(size);
      const [r, g, b] = opts?.color ?? [51, 65, 85];
      doc.setTextColor(r, g, b);
      doc.text(line, x, y);
      y += lh;
    }
  };

  // ==================== HEADER BANNER ====================
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 108, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(96, 165, 250);
  doc.text(pdfText(brandName.toUpperCase()), marginX, 32);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(148, 163, 184);
  const reportDate = new Date(audit.auditDate).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
  doc.text(pdfText(`Website Audit Report | ${reportDate}`), marginX, 46);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.setTextColor(255, 255, 255);
  doc.text(pdfText(audit.domain), marginX, 74);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(pdfText(audit.url), marginX, 90);

  // Score Box on top-right
  const scoreSafe = Math.max(0, Math.min(100, Math.round(audit.overallScore)));
  const [sr, sg, sb] = getScoreRgb(scoreSafe);
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(pageWidth - marginX - 96, 22, 96, 66, 8, 8, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(24);
  doc.setTextColor(sr, sg, sb);
  doc.text(String(scoreSafe), pageWidth - marginX - 48, 54, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('OVERALL / 100', pageWidth - marginX - 48, 67, { align: 'center' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(sr, sg, sb);
  doc.text(pdfText(audit.scoreLabel), pageWidth - marginX - 48, 79, { align: 'center' });

  y = 132;

  // ==================== CATEGORY SCORES ====================
  drawSectionTitle('Score Breakdown');
  const maxScores = audit.scoreBreakdown?.maxScores;
  const categories = [
    { label: 'SEO Score', score: audit.seoScore, max: maxScores?.seo ?? 25 },
    { label: 'Technical SEO', score: audit.technicalScore, max: maxScores?.technical ?? 20 },
    { label: 'Performance', score: audit.performanceScore, max: maxScores?.performance ?? 20 },
    { label: 'Content Quality', score: audit.contentScore, max: maxScores?.content ?? 20 },
    { label: 'Mobile Usability', score: audit.mobileScore, max: maxScores?.mobile ?? 15 },
  ];

  const colW = (contentWidth - 20) / 2;
  categories.forEach((cat, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = marginX + col * (colW + 20);
    const barY = y + row * 34;
    const pct = Math.max(0, Math.min(100, Math.round((cat.score / Math.max(1, cat.max)) * 100)));
    const [br, bg, bb] = getScoreRgb(pct);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(30, 41, 59);
    doc.text(cat.label, x, barY);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(`${cat.score} / ${cat.max}`, x + colW, barY, { align: 'right' });

    doc.setFillColor(226, 232, 240);
    doc.roundedRect(x, barY + 6, colW, 7, 3, 3, 'F');
    if (pct > 0) {
      doc.setFillColor(br, bg, bb);
      doc.roundedRect(x, barY + 6, Math.max(6, (colW * pct) / 100), 7, 3, 3, 'F');
    }
  });
  y += Math.ceil(categories.length / 2) * 34 + 10;

  // ==================== KEY CRAWL & PAGESPEED SIGNALS ====================
  drawSectionTitle('Crawl Summary & Core Signals');
  const cs = audit.crawlSummary || {};
  const seo = audit.seoMetrics || {};
  const cm = audit.contentMetrics || {};
  const mm = audit.mobileMetrics || {};
  const summaryPairs: Array<[string, string]> = [
    ['HTTP Status', String(cs.homepageStatus ?? 'N/A')],
    ['Server Response (TTFB)', formatMs(cs.homepageTtfbMs)],
    ['HTTPS', cs.isHttps ? 'Enabled' : 'Not Detected'],
    ['Pages Crawled', String(cs.pagesCrawled ?? cs.pages?.length ?? 0)],
    ['robots.txt', cs.robotsTxtFound ? (cs.robotsDisallowsAll ? 'Found (Disallows All)' : 'Found') : 'Missing'],
    ['sitemap.xml', cs.sitemapFound ? `Found (${cs.sitemapUrlCount ?? 0} URLs)` : 'Missing'],
    ['Broken Links', String(cs.brokenLinks?.length ?? 0)],
    ['Avg. Word Count', String(cm.averageWordCount ?? 'N/A')],
    ['Images Missing Alt', `${seo.missingAltImages ?? 0} / ${seo.totalImages ?? 0}`],
    ['JSON-LD Schema', seo.hasJsonLd ? 'Detected' : 'Missing'],
    ['OpenGraph Tags', seo.hasOpenGraph ? 'Detected' : 'Missing'],
    ['Mobile Viewport', mm.hasViewportMeta ? 'Configured' : 'Missing'],
  ];

  const cellW = contentWidth / 3;
  summaryPairs.forEach(([k, v], i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const x = marginX + col * cellW;
    const cy = y + row * 28;
    ensureSpace(32);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(pdfText(k), x, cy);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(pdfText(v), x, cy + 11);
  });
  y += Math.ceil(summaryPairs.length / 3) * 28 + 10;

  // PageSpeed Insights block
  const psiMobile = audit.pageSpeedData?.mobile;
  const psiDesktop = audit.pageSpeedData?.desktop;
  if (psiMobile?.available || psiDesktop?.available) {
    ensureSpace(58);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(marginX, y, contentWidth, 48, 6, 6, 'FD');

    const drawPsiLine = (label: string, m: typeof psiMobile, rowY: number) => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
      doc.text(label, marginX + 12, rowY);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(51, 65, 85);
      const summary = m?.available
        ? `Perf: ${m.performanceScore ?? 'N/A'} | SEO: ${m.seoScore ?? 'N/A'} | A11y: ${m.accessibilityScore ?? 'N/A'} | LCP: ${formatMs(m.lcpMs)} | FCP: ${formatMs(m.fcpMs)} | CLS: ${m.cls ?? 'N/A'}`
        : 'Data temporarily unavailable';
      doc.text(pdfText(summary), marginX + 74, rowY);
    };

    drawPsiLine('Mobile PSI:', psiMobile, y + 19);
    drawPsiLine('Desktop PSI:', psiDesktop, y + 36);
    y += 62;
  }

  // ==================== TECHNICAL & ON-PAGE ISSUES ====================
  const sevOrder: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };
  const findings = [...(audit.findings || [])].sort(
    (a, b) => (sevOrder[a.severity] ?? 4) - (sevOrder[b.severity] ?? 4)
  );
  drawSectionTitle(
    `Technical & SEO Issues (${findings.length})`,
    `${audit.criticalCount} critical issue(s) identified from measured crawl checks.`
  );

  if (findings.length === 0) {
    writeWrapped('No major technical issues were detected during the crawl.', marginX, contentWidth, {
      color: [22, 163, 74],
      bold: true,
    });
    y += 8;
  } else {
    findings.forEach((f, idx) => {
      ensureSpace(54);
      const [fr, fg, fb] = getSeverityRgb(f.severity);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(fr, fg, fb);
      doc.text(pdfText(`[${f.severity.toUpperCase()}]  ${f.category.toUpperCase()}`), marginX, y);
      y += 11;

      writeWrapped(`${idx + 1}. ${f.title}`, marginX, contentWidth, {
        size: 9.5,
        bold: true,
        color: [15, 23, 42],
        lineHeight: 12.5,
      });
      writeWrapped(f.description, marginX + 10, contentWidth - 10, {
        size: 8.5,
        color: [71, 85, 105],
        lineHeight: 11.5,
      });
      if (f.evidence) {
        writeWrapped(`Evidence: ${f.evidence}`, marginX + 10, contentWidth - 10, {
          size: 8,
          color: [100, 116, 139],
          lineHeight: 10.5,
        });
      }
      if (f.affectedUrl) {
        writeWrapped(`URL: ${f.affectedUrl}`, marginX + 10, contentWidth - 10, {
          size: 7.5,
          color: [37, 99, 235],
          lineHeight: 10,
        });
      }
      y += 7;
    });
  }

  // ==================== IMPROVEMENT SUGGESTIONS ====================
  const recs = audit.recommendations || [];
  drawSectionTitle(`Improvement Suggestions (${recs.length})`);

  if (recs.length === 0) {
    writeWrapped('No improvement suggestions generated for this audit.', marginX, contentWidth);
    y += 6;
  } else {
    recs.forEach((rec, idx) => {
      ensureSpace(58);
      writeWrapped(
        `${idx + 1}. ${rec.title}  (${rec.priority} Priority | ${rec.difficulty} | ${rec.estimatedEffort})`,
        marginX,
        contentWidth,
        { size: 9.5, bold: true, color: [15, 23, 42], lineHeight: 12.5 }
      );
      writeWrapped(rec.suggestedSolution || rec.problemDescription, marginX + 10, contentWidth - 10, {
        size: 8.5,
        color: [51, 65, 85],
        lineHeight: 11.5,
      });
      if (rec.expectedBenefit) {
        writeWrapped(`Benefit: ${rec.expectedBenefit}`, marginX + 10, contentWidth - 10, {
          size: 8,
          color: [22, 101, 52],
          lineHeight: 10.5,
        });
      }
      y += 8;
    });
  }

  // ==================== CRAWLED PAGES ====================
  const pages = cs.pages || [];
  if (pages.length > 0) {
    drawSectionTitle(`Crawled Pages (${pages.length})`);
    pages.forEach((p) => {
      ensureSpace(34);
      writeWrapped(p.url, marginX, contentWidth, {
        size: 8.5,
        bold: true,
        color: [37, 99, 235],
        lineHeight: 11,
      });
      writeWrapped(
        `Status: HTTP ${p.statusCode} | TTFB: ${formatMs(p.ttfbMs)} | Words: ${p.wordCount} | Title: ${p.titleLength} chars | Meta: ${p.metaDescriptionLength} chars | H1s: ${p.h1Count} | Missing Alt: ${p.imagesWithoutAlt}/${p.totalImages}`,
        marginX + 8,
        contentWidth - 8,
        { size: 7.8, color: [71, 85, 105], lineHeight: 10.5 }
      );
      y += 5;
    });
  }

  // ==================== COMPETITOR INTELLIGENCE (IF COMPLETED) ====================
  const intel = audit.competitorIntelligence;
  if (intel && Array.isArray(intel.competitors) && intel.competitors.length > 0) {
    doc.addPage();
    y = topY;

    drawSectionTitle(
      `Competitor Intelligence (Top ${intel.competitors.length})`,
      `Niche: ${intel.targetProfile.businessNiche} | Queries searched: ${intel.queriesExecuted.length} | SERP results analyzed: ${intel.totalSerpResultsAnalyzed}`
    );

    writeWrapped(
      'Data transparency: Competitors, SERP positions, keyword overlap, and strategies come from live Google organic search results and public website crawling. Estimated traffic, Domain Authority, total ranking keywords, and referring domains require a paid SEO data provider and are marked N/A rather than fabricated.',
      marginX,
      contentWidth,
      { size: 8, color: [100, 116, 139], lineHeight: 10.5 }
    );
    y += 8;

    intel.competitors.forEach((comp) => {
      ensureSpace(58);
      const typeLabel =
        comp.competitorType === 'direct_business'
          ? 'Direct Business'
          : comp.competitorType === 'content'
          ? 'Content'
          : 'Organic SEO';

      writeWrapped(
        `${comp.rank}. ${comp.domain}  [${typeLabel} | Relevance ${comp.relevanceScore}/100 | Overlap ${comp.seoPerformance.keywordOverlapPercent}%]`,
        marginX,
        contentWidth,
        { size: 9.5, bold: true, color: [15, 23, 42], lineHeight: 12.5 }
      );
      writeWrapped(
        `SERP hits: ${comp.seoPerformance.serpAppearances} (avg. #${comp.seoPerformance.averageSerpPosition ?? 'N/A'}) | Traffic/DA/Ref. Domains: N/A | Strategy: ${comp.mainContentStrategySummary}`,
        marginX + 10,
        contentWidth - 10,
        { size: 8, color: [71, 85, 105], lineHeight: 10.8 }
      );
      if (comp.mainCompetitiveAdvantage) {
        writeWrapped(`Advantage: ${comp.mainCompetitiveAdvantage}`, marginX + 10, contentWidth - 10, {
          size: 8.2,
          color: [51, 65, 85],
          lineHeight: 11,
        });
      }
      if (comp.whatTheyAreDoing.opportunitiesToLearn) {
        writeWrapped(`Opportunity: ${comp.whatTheyAreDoing.opportunitiesToLearn}`, marginX + 10, contentWidth - 10, {
          size: 8.2,
          color: [30, 64, 175],
          lineHeight: 11,
        });
      }
      y += 7;
    });

    // Your Competitive Advantage Action Plan
    const adv = intel.competitiveAdvantage;
    if (adv) {
      drawSectionTitle('Your Competitive Advantage - Action Plan');
      writeWrapped(adv.executiveSummary, marginX, contentWidth, {
        size: 8.8,
        color: [30, 41, 59],
        lineHeight: 12,
      });
      y += 8;

      const planGroups: Array<{ label: string; color: [number, number, number]; items: typeof adv.priorityActionPlan.high }> = [
        { label: 'HIGH PRIORITY', color: [190, 18, 60], items: adv.priorityActionPlan.high || [] },
        { label: 'MEDIUM PRIORITY', color: [180, 83, 9], items: adv.priorityActionPlan.medium || [] },
        { label: 'LOW PRIORITY', color: [71, 85, 105], items: adv.priorityActionPlan.low || [] },
      ];

      for (const group of planGroups) {
        if (!group.items.length) continue;
        ensureSpace(28);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(...group.color);
        doc.text(group.label, marginX, y);
        y += 12;

        group.items.forEach((item) => {
          ensureSpace(34);
          writeWrapped(`- ${item.title}: ${item.action}`, marginX + 6, contentWidth - 6, {
            size: 8.5,
            bold: true,
            color: [15, 23, 42],
            lineHeight: 11.5,
          });
          writeWrapped(`Why: ${item.rationale} | Impact: ${item.impact}`, marginX + 14, contentWidth - 14, {
            size: 8,
            color: [71, 85, 105],
            lineHeight: 10.5,
          });
          y += 4;
        });
        y += 6;
      }

      if (adv.contentOpportunities?.length) {
        drawSectionTitle(`Recommended Content Opportunities (${adv.contentOpportunities.length})`);
        adv.contentOpportunities.forEach((opp, idx) => {
          ensureSpace(28);
          writeWrapped(
            `${idx + 1}. ${opp.title} (${opp.format} | ${opp.searchIntent})`,
            marginX,
            contentWidth,
            { size: 8.7, bold: true, color: [15, 23, 42], lineHeight: 11.5 }
          );
          writeWrapped(
            `Target Keyword: ${opp.targetKeyword} - ${opp.angle}`,
            marginX + 10,
            contentWidth - 10,
            { size: 8, color: [71, 85, 105], lineHeight: 10.5 }
          );
          y += 4;
        });
      }
    }
  }

  // ==================== FOOTERS & PAGE NUMBERS ====================
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.6);
    doc.line(marginX, pageHeight - 30, marginX + contentWidth, pageHeight - 30);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    const footerContact = branding?.contactEmail
      ? ` | ${branding.contactEmail}`
      : branding?.ctaUrl && /^https?:\/\//i.test(branding.ctaUrl)
      ? ` | ${branding.ctaUrl}`
      : '';
    doc.text(pdfText(`${brandName} | Audit Report for ${audit.domain}${footerContact}`), marginX, pageHeight - 18);
    doc.text(`Page ${p} of ${totalPages}`, marginX + contentWidth, pageHeight - 18, { align: 'right' });
  }

  doc.save(safeFilename(audit.domain, brandName));
}
