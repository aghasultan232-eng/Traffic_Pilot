import { jsPDF } from 'jspdf';
import type { Audit, AuditFinding, Recommendation } from '../types';

export function exportAuditPdf(
  audit: Audit,
  findings: AuditFinding[],
  recommendations: Recommendation[],
  includePaidInsights = true
) {
  const doc = new jsPDF({ unit: 'pt', format: 'letter' });
  let y = 48;
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 48;
  const contentWidth = pageWidth - margin * 2;

  const ensureSpace = (needed: number) => {
    if (y + needed > 740) {
      doc.addPage();
      y = 48;
    }
  };

  // Header
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 88, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('Traffic Pilot — Website Audit Report', margin, 38);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(
    `${audit.domain} · Audited ${new Date(audit.auditDate).toLocaleString()}`,
    margin,
    60
  );

  y = 114;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(`Overall Website Growth Score: ${audit.overallScore}/100 (${audit.scoreLabel})`, margin, y);
  y += 20;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(
    `SEO: ${audit.seoScore}/25   |   Technical: ${audit.technicalScore}/20   |   Performance: ${audit.performanceScore}/20   |   Content: ${audit.contentScore}/20   |   Mobile: ${audit.mobileScore}/15`,
    margin,
    y
  );
  y += 18;

  if (audit.scoreBreakdown?.disclaimer) {
    doc.setTextColor(71, 85, 105);
    doc.setFontSize(9);
    const lines = doc.splitTextToSize(audit.scoreBreakdown.disclaimer, contentWidth);
    doc.text(lines, margin, y);
    y += lines.length * 12 + 12;
  }

  // Findings
  ensureSpace(40);
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(`Diagnostic Findings (${findings.length})`, margin, y);
  y += 16;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  for (const f of findings.slice(0, 15)) {
    ensureSpace(44);
    doc.setFont('helvetica', 'bold');
    doc.text(`[${f.severity.toUpperCase()}] ${f.title}`, margin, y);
    y += 13;
    doc.setFont('helvetica', 'normal');
    const descLines = doc.splitTextToSize(`${f.description} (${f.evidence})`, contentWidth);
    doc.text(descLines, margin, y);
    y += descLines.length * 12 + 8;
  }

  // Top Competitors (Paid plans only)
  const competitors = includePaidInsights ? (audit.competitorData || []).slice(0, 10) : [];
  if (competitors.length > 0) {
    ensureSpace(44);
    y += 6;
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text(`Discovered Competitors (${competitors.length})`, margin, y);
    y += 16;

    doc.setFontSize(9.5);
    competitors.forEach((comp, idx) => {
      ensureSpace(40);
      doc.setFont('helvetica', 'bold');
      doc.text(`${idx + 1}. ${comp.domain}`, margin, y);
      y += 13;
      doc.setFont('helvetica', 'normal');
      const detailText =
        comp.strategyComparison ||
        (comp.contentTopics.length > 0
          ? `Topics: ${comp.contentTopics.join(', ')}`
          : 'Relevant competing domain in this niche.');
      const compLines = doc.splitTextToSize(detailText, contentWidth);
      doc.text(compLines, margin, y);
      y += compLines.length * 12 + 6;
    });
  }

  // Recommendations (Paid plans only)
  if (includePaidInsights) {
    ensureSpace(44);
    y += 6;
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text(`Prioritized Recommendations (${recommendations.length})`, margin, y);
    y += 16;

    doc.setFontSize(9.5);
    for (const r of recommendations.slice(0, 12)) {
      ensureSpace(54);
      doc.setFont('helvetica', 'bold');
      doc.text(`[${r.priority}] ${r.title}`, margin, y);
      y += 13;
      doc.setFont('helvetica', 'normal');
      const recLines = doc.splitTextToSize(
        `URL: ${r.affectedUrl} — ${r.suggestedSolution}`,
        contentWidth
      );
      doc.text(recLines, margin, y);
      y += recLines.length * 12 + 8;
    }
  }

  doc.save(`traffic-pilot-audit-${audit.domain}.pdf`);
}
