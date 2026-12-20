import { env } from '../config/env.ts';

export interface GoogleTokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
}

export interface GscReport {
  siteUrl: string;
  clicks: number;
  impressions: number;
  ctr: number;
  avgPosition: number;
  dailyTrends: Array<{ date: string; clicks: number; impressions: number }>;
  topQueries: Array<{ query: string; clicks: number; impressions: number; ctr: number; position: number }>;
  topPages: Array<{ page: string; clicks: number; impressions: number; ctr: number; position: number }>;
}

export interface Ga4Report {
  propertyId: string;
  totalUsers: number;
  sessions: number;
  organicSessions: number;
  dailyUsers: Array<{ date: string; users: number; sessions: number }>;
}

export async function exchangeGoogleCode(params: {
  code: string;
  redirectUri: string;
}): Promise<GoogleTokenResponse> {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code: params.code,
      client_id: env.googleClientId,
      client_secret: env.googleClientSecret,
      redirect_uri: params.redirectUri,
      grant_type: 'authorization_code',
    }),
  });
  if (!res.ok) {
    throw new Error(`Google token exchange failed (${res.status})`);
  }
  return (await res.json()) as GoogleTokenResponse;
}

export async function refreshGoogleAccessToken(refreshToken: string): Promise<GoogleTokenResponse | null> {
  if (!refreshToken || !env.googleClientId || !env.googleClientSecret) {
    return null;
  }
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.googleClientId,
      client_secret: env.googleClientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  });
  if (!res.ok) return null;
  return (await res.json()) as GoogleTokenResponse;
}

export async function fetchGoogleSearchConsoleSites(accessToken: string): Promise<string[]> {
  const res = await fetch('https://www.googleapis.com/webmasters/v3/sites', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error(`Search Console sites lookup failed (${res.status})`);
  }
  const data = (await res.json()) as { siteEntry?: Array<{ siteUrl: string }> };
  return (data.siteEntry || []).map((entry) => entry.siteUrl).filter(Boolean);
}

export async function fetchGoogleAnalyticsAccounts(
  accessToken: string
): Promise<Array<{ propertyId: string; displayName: string }>> {
  const res = await fetch('https://analyticsadmin.googleapis.com/v1beta/accountSummaries', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error(`GA4 account summaries lookup failed (${res.status})`);
  }
  const data = (await res.json()) as {
    accountSummaries?: Array<{
      propertySummaries?: Array<{ property: string; displayName?: string }>;
    }>;
  };
  const properties: Array<{ propertyId: string; displayName: string }> = [];
  for (const acct of data.accountSummaries || []) {
    for (const prop of acct.propertySummaries || []) {
      const propertyId = prop.property.replace(/^properties\//, '');
      if (propertyId) {
        properties.push({
          propertyId,
          displayName: prop.displayName || propertyId,
        });
      }
    }
  }
  return properties;
}

export async function fetchGscReport(params: {
  accessToken: string;
  siteUrl: string;
  startDate: string;
  endDate: string;
}): Promise<GscReport> {
  const encodedSite = encodeURIComponent(params.siteUrl);
  const queryUrl = `https://www.googleapis.com/webmasters/v3/sites/${encodedSite}/searchAnalytics/query`;

  const [dateRes, queryRes, pageRes] = await Promise.all([
    fetch(queryUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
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
        Authorization: `Bearer ${params.accessToken}`,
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
        Authorization: `Bearer ${params.accessToken}`,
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

  if (!dateRes.ok) {
    throw new Error(`Search Console report failed (${dateRes.status})`);
  }

  type GscRow = { keys: string[]; clicks: number; impressions: number; ctr: number; position: number };
  const dateRows = ((await dateRes.json()) as { rows?: GscRow[] }).rows || [];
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

  return {
    siteUrl: params.siteUrl,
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
}

export async function fetchGa4Report(params: {
  accessToken: string;
  propertyId: string;
  startDate: string;
  endDate: string;
}): Promise<Ga4Report> {
  const res = await fetch(
    `https://analyticsdata.googleapis.com/v1beta/properties/${params.propertyId}:runReport`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        dateRanges: [{ startDate: params.startDate, endDate: params.endDate }],
        dimensions: [{ name: 'date' }, { name: 'sessionDefaultChannelGroup' }],
        metrics: [{ name: 'totalUsers' }, { name: 'sessions' }],
      }),
    }
  );
  if (!res.ok) {
    throw new Error(`GA4 report failed (${res.status})`);
  }
  const json = (await res.json()) as {
    rows?: Array<{
      dimensionValues: Array<{ value: string }>;
      metricValues: Array<{ value: string }>;
    }>;
  };
  let totalUsers = 0;
  let sessions = 0;
  let organicSessions = 0;
  const byDate = new Map<string, { users: number; sessions: number }>();

  for (const row of json.rows || []) {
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

  return {
    propertyId: params.propertyId,
    totalUsers,
    sessions,
    organicSessions,
    dailyUsers: Array.from(byDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, val]) => ({ date, ...val })),
  };
}
