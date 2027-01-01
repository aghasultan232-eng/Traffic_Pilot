import type { AuditReport, CompetitorProfile } from '../types';

function escapeCsvCell(raw: unknown): string {
  let str = String(raw ?? '').replace(/\r?\n/g, ' ').trim();
  // Neutralize spreadsheet formula injection when opened in Excel / Google Sheets
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function triggerCsvDownload(filename: string, headers: string[], rows: unknown[][]): void {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function cleanSlug(domain: string): string {
  return (
    domain
      .toLowerCase()
      .replace(/^www\./, '')
      .replace(/[^a-z0-9.-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 50) || 'website'
  );
}

export function downloadIssuesCsv(audit: AuditReport): void {
  const dateStamp = new Date().toISOString().slice(0, 10);
  const headers = [
    'Severity',
    'Category',
    'Title',
    'Description',
    'Evidence',
    'Affected URL',
    'Score Impact',
  ];
  const rows = (audit.findings || []).map((f) => [
    f.severity,
    f.category,
    f.title,
    f.description,
    f.evidence,
    f.affectedUrl,
    f.scoreImpact,
  ]);
  triggerCsvDownload(`seo-issues-${cleanSlug(audit.domain)}-${dateStamp}.csv`, headers, rows);
}

export function downloadCompetitorsCsv(domain: string, competitors: CompetitorProfile[]): void {
  const dateStamp = new Date().toISOString().slice(0, 10);
  const headers = [
    'Rank',
    'Domain',
    'Website URL',
    'Type',
    'Relevance Score',
    'Keyword Overlap %',
    'SERP Appearances',
    'Avg SERP Position',
    'Est. Traffic',
    'Ranking Keywords Count',
    'Referring Domains',
    'Main Content Strategy',
    'Main Competitive Advantage',
    'Opportunity To Learn',
  ];
  const rows = competitors.map((c) => [
    c.rank,
    c.domain,
    c.websiteUrl,
    c.competitorType === 'direct_business'
      ? 'Direct Business'
      : c.competitorType === 'content'
      ? 'Content'
      : 'Organic SEO',
    c.relevanceScore,
    c.seoPerformance.keywordOverlapPercent,
    c.seoPerformance.serpAppearances,
    c.seoPerformance.averageSerpPosition ?? '',
    c.seoPerformance.estimatedOrganicTraffic ?? 'N/A',
    c.seoPerformance.rankingKeywordsCount ?? 'N/A',
    c.seoPerformance.referringDomains ?? 'N/A',
    c.mainContentStrategySummary,
    c.mainCompetitiveAdvantage,
    c.whatTheyAreDoing.opportunitiesToLearn,
  ]);
  triggerCsvDownload(`competitors-${cleanSlug(domain)}-${dateStamp}.csv`, headers, rows);
}
