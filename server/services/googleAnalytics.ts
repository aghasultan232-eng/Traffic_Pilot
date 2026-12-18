import { env } from '../config/env.ts';
import { IntegrationModel } from '../models/index.ts';
import { decryptSecrets, encryptSecrets } from '../utils/crypto.ts';
import { toUserFriendlyError } from '../utils/userErrors.ts';

interface GoogleTokens {
  access_token: string;
  refresh_token?: string;
  expires_at?: number;
  scope?: string;
}

async function getValidAccessToken(userId: string, provider: 'google_search_console' | 'google_analytics_4') {
  const doc = await IntegrationModel.findOne({ userId, provider, status: 'connected' });
  if (!doc || !doc.encryptedCredentials) return null;

  const tokens = decryptSecrets<GoogleTokens>(doc.encryptedCredentials);
  if (!tokens) return null;

  if (tokens.expires_at && Date.now() < tokens.expires_at - 60_000) {
    return { accessToken: tokens.access_token, metadata: doc.metadata || {} };
  }

  if (!tokens.refresh_token || !env.googleClientId || !env.googleClientSecret) {
    return { accessToken: tokens.access_token, metadata: doc.metadata || {} };
  }

  const refreshRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.googleClientId,
      client_secret: env.googleClientSecret,
      refresh_token: tokens.refresh_token,
      grant_type: 'refresh_token',
    }),
  });

  if (!refreshRes.ok) {
    doc.status = 'error';
    doc.lastError = 'Google OAuth token expired and refresh failed.';
    await doc.save();
    return null;
  }

  const refreshed = (await refreshRes.json()) as { access_token: string; expires_in?: number };
  const updated: GoogleTokens = {
    ...tokens,
    access_token: refreshed.access_token,
    expires_at: Date.now() + (refreshed.expires_in || 3600) * 1000,
  };
  doc.encryptedCredentials = encryptSecrets(updated as unknown as Record<string, unknown>);
  await doc.save();
  return { accessToken: updated.access_token, metadata: doc.metadata || {} };
}

export async function fetchGoogleTrafficAnalytics(params: {
  userId: string;
  startDate: string;
  endDate: string;
  domain?: string;
}) {
  const gscCreds = await getValidAccessToken(params.userId, 'google_search_console');
  const ga4Creds = await getValidAccessToken(params.userId, 'google_analytics_4');

  const result: {
    gscConnected: boolean;
    ga4Connected: boolean;
    gscData: null | {
      siteUrl: string;
      clicks: number;
      impressions: number;
      ctr: number;
      avgPosition: number;
      dailyTrends: Array<{ date: string; clicks: number; impressions: number }>;
      topQueries: Array<{ query: string; clicks: number; impressions: number; ctr: number; position: number }>;
      topPages: Array<{ page: string; clicks: number; impressions: number; ctr: number; position: number }>;
    };
    ga4Data: null | {
      propertyId: string;
      totalUsers: number;
      sessions: number;
      organicSessions: number;
      dailyUsers: Array<{ date: string; users: number; sessions: number }>;
    };
    errors: string[];
  } = {
    gscConnected: Boolean(gscCreds),
    ga4Connected: Boolean(ga4Creds),
    gscData: null,
    ga4Data: null,
    errors: [],
  };

  if (gscCreds) {
    try {
      // List verified sites in Search Console
      const sitesRes = await fetch('https://www.googleapis.com/webmasters/v3/sites', {
        headers: { Authorization: `Bearer ${gscCreds.accessToken}` },
      });
      if (sitesRes.ok) {
        const sitesJson = (await sitesRes.json()) as {
          siteEntry?: Array<{ siteUrl: string; permissionLevel: string }>;
        };
        const sites = sitesJson.siteEntry || [];
        const matched =
          sites.find((s) => params.domain && s.siteUrl.toLowerCase().includes(params.domain.toLowerCase())) ||
          sites[0];

        if (matched) {
          const encodedSite = encodeURIComponent(matched.siteUrl);
          const queryUrl = `https://www.googleapis.com/webmasters/v3/sites/${encodedSite}/searchAnalytics/query`;

          const [dateRes, queryRes, pageRes] = await Promise.all([
            fetch(queryUrl, {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${gscCreds.accessToken}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                startDate: params.startDate,
                endDate: params.endDate,
                dimensions: ['date'],
              }),
            }),
            fetch(queryUrl, {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${gscCreds.accessToken}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                startDate: params.startDate,
                endDate: params.endDate,
                dimensions: ['query'],
                rowLimit: 15,
              }),
            }),
            fetch(queryUrl, {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${gscCreds.accessToken}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                startDate: params.startDate,
                endDate: params.endDate,
                dimensions: ['page'],
                rowLimit: 15,
              }),
            }),
          ]);

          type GscRow = { keys: string[]; clicks: number; impressions: number; ctr: number; position: number };
          const dateRows = dateRes.ok ? (((await dateRes.json()) as { rows?: GscRow[] }).rows || []) : [];
          const queryRows = queryRes.ok ? (((await queryRes.json()) as { rows?: GscRow[] }).rows || []) : [];
          const pageRows = pageRes.ok ? (((await pageRes.json()) as { rows?: GscRow[] }).rows || []) : [];

          const totals = dateRows.reduce(
            (acc, r) => ({
              clicks: acc.clicks + r.clicks,
              impressions: acc.impressions + r.impressions,
              posSum: acc.posSum + r.position,
            }),
            { clicks: 0, impressions: 0, posSum: 0 }
          );

          result.gscData = {
            siteUrl: matched.siteUrl,
            clicks: totals.clicks,
            impressions: totals.impressions,
            ctr: totals.impressions > 0 ? Number(((totals.clicks / totals.impressions) * 100).toFixed(2)) : 0,
            avgPosition: dateRows.length > 0 ? Number((totals.posSum / dateRows.length).toFixed(1)) : 0,
            dailyTrends: dateRows.map((r) => ({
              date: r.keys[0],
              clicks: r.clicks,
              impressions: r.impressions,
            })),
            topQueries: queryRows.map((r) => ({
              query: r.keys[0],
              clicks: r.clicks,
              impressions: r.impressions,
              ctr: Number((r.ctr * 100).toFixed(2)),
              position: Number(r.position.toFixed(1)),
            })),
            topPages: pageRows.map((r) => ({
              page: r.keys[0],
              clicks: r.clicks,
              impressions: r.impressions,
              ctr: Number((r.ctr * 100).toFixed(2)),
              position: Number(r.position.toFixed(1)),
            })),
          };
        } else {
          result.errors.push('No verified Search Console properties found on the connected Google account.');
        }
      } else {
        result.errors.push(
          sitesRes.status === 401 || sitesRes.status === 403
            ? 'Google Search Console access expired or was not granted. Please reconnect your account in Integrations.'
            : 'We could not load Search Console data right now. Please try again in a moment.'
        );
      }
    } catch (err) {
      result.errors.push(
        toUserFriendlyError(
          err,
          'We could not load Search Console data right now. Please try again in a moment.',
          'integrations'
        )
      );
    }
  }

  if (ga4Creds) {
    try {
      let propertyId = String((ga4Creds.metadata as Record<string, unknown>)?.propertyId || '');
      if (!propertyId) {
        const acctRes = await fetch('https://analyticsadmin.googleapis.com/v1beta/accountSummaries', {
          headers: { Authorization: `Bearer ${ga4Creds.accessToken}` },
        });
        if (acctRes.ok) {
          const acctJson = (await acctRes.json()) as {
            accountSummaries?: Array<{ propertySummaries?: Array<{ property: string }> }>;
          };
          const firstProp = acctJson.accountSummaries?.[0]?.propertySummaries?.[0]?.property;
          if (firstProp) propertyId = firstProp.replace('properties/', '');
        }
      }

      if (propertyId) {
        const reportRes = await fetch(
          `https://analyticsdata.googleapis.com/v1beta/properties/${propertyId}:runReport`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${ga4Creds.accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              dateRanges: [{ startDate: params.startDate, endDate: params.endDate }],
              dimensions: [{ name: 'date' }, { name: 'sessionDefaultChannelGroup' }],
              metrics: [{ name: 'totalUsers' }, { name: 'sessions' }],
            }),
          }
        );

        if (reportRes.ok) {
          const reportJson = (await reportRes.json()) as {
            rows?: Array<{
              dimensionValues: Array<{ value: string }>;
              metricValues: Array<{ value: string }>;
            }>;
          };
          const rows = reportJson.rows || [];
          let totalUsers = 0;
          let sessions = 0;
          let organicSessions = 0;
          const byDate = new Map<string, { users: number; sessions: number }>();

          for (const row of rows) {
            const rawDate = row.dimensionValues[0]?.value || '';
            const channel = (row.dimensionValues[1]?.value || '').toLowerCase();
            const u = Number(row.metricValues[0]?.value || 0);
            const s = Number(row.metricValues[1]?.value || 0);
            totalUsers += u;
            sessions += s;
            if (channel.includes('organic search')) organicSessions += s;
            const fmtDate =
              rawDate.length === 8
                ? `${rawDate.slice(0, 4)}-${rawDate.slice(4, 6)}-${rawDate.slice(6, 8)}`
                : rawDate;
            const prev = byDate.get(fmtDate) || { users: 0, sessions: 0 };
            byDate.set(fmtDate, { users: prev.users + u, sessions: prev.sessions + s });
          }

          result.ga4Data = {
            propertyId,
            totalUsers,
            sessions,
            organicSessions,
            dailyUsers: Array.from(byDate.entries())
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([date, val]) => ({ date, ...val })),
          };
        } else {
          result.errors.push(
            reportRes.status === 401 || reportRes.status === 403
              ? 'Google Analytics access expired or was not granted. Please reconnect your account in Integrations.'
              : 'We could not load Google Analytics data right now. Please try again in a moment.'
          );
        }
      } else {
        result.errors.push('No GA4 property was found on your connected Google account.');
      }
    } catch (err) {
      result.errors.push(
        toUserFriendlyError(
          err,
          'We could not load Google Analytics data right now. Please try again in a moment.',
          'integrations'
        )
      );
    }
  }

  return result;
}
