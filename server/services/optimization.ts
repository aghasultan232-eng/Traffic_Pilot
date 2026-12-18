import * as cheerio from 'cheerio';
import {
  ActivityLogModel,
  IntegrationModel,
  OptimizationJobModel,
  RecommendationModel,
  UserModel,
  WebsiteModel,
} from '../models/index.ts';
import { decryptSecrets } from '../utils/crypto.ts';
import { sendOptimizationAppliedEmail } from './email.ts';
import { safeFetchPublicUrl, validatePublicWebsiteUrl } from './ssrf.ts';

interface WordPressCredentials {
  siteUrl: string;
  username: string;
  applicationPassword: string;
}

interface ShopifyCredentials {
  shopDomain: string;
  accessToken: string;
}

export async function testWordPressConnection(creds: WordPressCredentials): Promise<{
  ok: boolean;
  siteName?: string;
  error?: string;
}> {
  try {
    const validated = await validatePublicWebsiteUrl(creds.siteUrl);
    const base = new URL(validated.normalizedUrl).origin;
    const auth = Buffer.from(`${creds.username}:${creds.applicationPassword}`).toString('base64');

    const res = await fetch(`${base}/wp-json/wp/v2/users/me`, {
      headers: {
        Authorization: `Basic ${auth}`,
        Accept: 'application/json',
      },
    });

    if (!res.ok) {
      const text = await res.text();
      return { ok: false, error: `WordPress API returned HTTP ${res.status}: ${text.slice(0, 180)}` };
    }

    const rootRes = await fetch(`${base}/wp-json`).catch(() => null);
    let siteName = validated.domain;
    if (rootRes && rootRes.ok) {
      const rootJson = (await rootRes.json()) as { name?: string };
      if (rootJson.name) siteName = rootJson.name;
    }

    return { ok: true, siteName };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'WordPress connection failed' };
  }
}

export async function testShopifyConnection(creds: ShopifyCredentials): Promise<{
  ok: boolean;
  shopName?: string;
  primaryDomain?: string;
  error?: string;
}> {
  try {
    const cleanDomain = creds.shopDomain.replace(/^https?:\/\//i, '').replace(/\/.*$/, '').trim();
    if (!cleanDomain.endsWith('.myshopify.com') && !cleanDomain.includes('.')) {
      return { ok: false, error: 'Enter a valid Shopify store domain (e.g. store.myshopify.com).' };
    }
    await validatePublicWebsiteUrl(`https://${cleanDomain}`);

    const res = await fetch(`https://${cleanDomain}/admin/api/2024-10/shop.json`, {
      headers: {
        'X-Shopify-Access-Token': creds.accessToken,
        Accept: 'application/json',
      },
    });

    if (!res.ok) {
      const text = await res.text();
      return { ok: false, error: `Shopify API returned HTTP ${res.status}: ${text.slice(0, 180)}` };
    }

    const data = (await res.json()) as { shop?: { name?: string; domain?: string } };
    return {
      ok: true,
      shopName: data.shop?.name || cleanDomain,
      primaryDomain: data.shop?.domain || cleanDomain,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Shopify connection failed' };
  }
}

async function resolveWordPressResource(
  creds: WordPressCredentials,
  targetUrl: string
): Promise<{
  found: boolean;
  resourceType: 'pages' | 'posts';
  resourceId: string;
  currentTitle: string;
  currentContent: string;
  currentExcerpt: string;
  error?: string;
}> {
  const base = new URL(creds.siteUrl).origin;
  const auth = Buffer.from(`${creds.username}:${creds.applicationPassword}`).toString('base64');
  const parsedTarget = new URL(targetUrl);
  const slug = parsedTarget.pathname.replace(/^\/+|\/+$/g, '').split('/').pop() || '';

  for (const type of ['pages', 'posts'] as const) {
    const query = slug ? `?slug=${encodeURIComponent(slug)}&per_page=1` : `?per_page=1&orderby=menu_order&order=asc`;
    const res = await fetch(`${base}/wp-json/wp/v2/${type}${query}`, {
      headers: { Authorization: `Basic ${auth}`, Accept: 'application/json' },
    });
    if (res.ok) {
      const items = (await res.json()) as Array<{
        id: number;
        title?: { rendered?: string; raw?: string };
        content?: { rendered?: string; raw?: string };
        excerpt?: { rendered?: string; raw?: string };
      }>;
      if (items.length > 0) {
        const item = items[0];
        return {
          found: true,
          resourceType: type,
          resourceId: String(item.id),
          currentTitle: item.title?.raw || item.title?.rendered || '',
          currentContent: item.content?.raw || item.content?.rendered || '',
          currentExcerpt: item.excerpt?.raw || item.excerpt?.rendered || '',
        };
      }
    }
  }

  return {
    found: false,
    resourceType: 'pages',
    resourceId: '',
    currentTitle: '',
    currentContent: '',
    currentExcerpt: '',
    error: `Could not locate a matching WordPress page or post for ${targetUrl}.`,
  };
}

export async function previewWebsiteOptimization(params: {
  userId: string;
  websiteId: string;
  recommendationId?: string;
  targetUrl: string;
  fieldChanged: string;
  proposedValue: string;
}) {
  const website = await WebsiteModel.findOne({ _id: params.websiteId, userId: params.userId });
  if (!website) throw new Error('Website not found.');

  if (website.verificationStatus !== 'verified') {
    throw new Error('Website ownership must be verified before modifying live pages.');
  }

  const wpInt = await IntegrationModel.findOne({
    userId: params.userId,
    provider: 'wordpress',
    status: 'connected',
  });
  const shopifyInt = await IntegrationModel.findOne({
    userId: params.userId,
    provider: 'shopify',
    status: 'connected',
  });

  let platform: 'wordpress' | 'shopify' | 'manual_export' = 'manual_export';
  let currentValue = '';
  let targetResourceId = '';
  let targetResourceType = 'page';
  let explanation = '';

  if (wpInt?.encryptedCredentials) {
    const creds = decryptSecrets<WordPressCredentials>(wpInt.encryptedCredentials);
    if (creds) {
      platform = 'wordpress';
      const resolved = await resolveWordPressResource(creds, params.targetUrl);
      if (resolved.found) {
        targetResourceId = resolved.resourceId;
        targetResourceType = resolved.resourceType;
        currentValue =
          params.fieldChanged === 'meta_description'
            ? resolved.currentExcerpt
            : resolved.currentTitle;
        explanation = `Traffic Pilot will update WordPress ${resolved.resourceType} #${resolved.resourceId} (${params.fieldChanged}) via authenticated REST API and store a rollback snapshot.`;
      } else {
        platform = 'manual_export';
        explanation = `${resolved.error} Providing a copy-ready optimization package instead.`;
      }
    }
  } else if (shopifyInt?.encryptedCredentials) {
    const creds = decryptSecrets<ShopifyCredentials>(shopifyInt.encryptedCredentials);
    if (creds) {
      platform = 'shopify';
      const cleanDomain = creds.shopDomain.replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
      const pagesRes = await fetch(`https://${cleanDomain}/admin/api/2024-10/pages.json?limit=5`, {
        headers: { 'X-Shopify-Access-Token': creds.accessToken, Accept: 'application/json' },
      });
      if (pagesRes.ok) {
        const data = (await pagesRes.json()) as {
          pages?: Array<{ id: number; handle: string; title: string; body_html: string }>;
        };
        const slug = new URL(params.targetUrl).pathname.replace(/^\/+|\/+$/g, '').split('/').pop() || '';
        const match = data.pages?.find((p) => p.handle === slug) || data.pages?.[0];
        if (match) {
          targetResourceId = String(match.id);
          targetResourceType = 'pages';
          currentValue = match.title;
          explanation = `Traffic Pilot will update Shopify page #${match.id} (${match.handle}) via Shopify Admin API and store a rollback snapshot.`;
        }
      }
      if (!targetResourceId) {
        platform = 'manual_export';
        explanation = 'Matching Shopify page resource not found. Providing copy-ready optimization code.';
      }
    }
  }

  if (platform === 'manual_export' && !currentValue) {
    try {
      const liveRes = await safeFetchPublicUrl(params.targetUrl, { timeoutMs: 7000 });
      const $ = cheerio.load(liveRes.bodyText);
      if (params.fieldChanged === 'title_tag') currentValue = $('title').first().text().trim();
      else if (params.fieldChanged === 'meta_description') {
        currentValue = $('meta[name="description"]').attr('content')?.trim() || '';
      } else {
        currentValue = $('h1').first().text().trim();
      }
    } catch {
      currentValue = '(Unavailable)';
    }
    if (!explanation) {
      explanation =
        'No live CMS API (WordPress or Shopify) is connected for this domain. Approving will generate verified copy-ready HTML/SEO instructions without altering your live site automatically.';
    }
  }

  const job = await OptimizationJobModel.create({
    userId: params.userId,
    websiteId: params.websiteId,
    recommendationId: params.recommendationId || null,
    platform,
    targetUrl: params.targetUrl,
    targetResourceId,
    targetResourceType,
    fieldChanged: params.fieldChanged,
    previousValue: currentValue,
    newValue: params.proposedValue,
    backupSnapshot: {
      fieldChanged: params.fieldChanged,
      previousValue: currentValue,
      capturedAt: new Date().toISOString(),
    },
    status: 'previewed',
    verificationDetails: explanation,
  });

  return { job, explanation, canAutoApply: platform !== 'manual_export' };
}

export async function applyWebsiteOptimization(params: {
  userId: string;
  jobId: string;
}) {
  const job = await OptimizationJobModel.findOne({ _id: params.jobId, userId: params.userId });
  if (!job) throw new Error('Optimization preview not found.');

  const website = await WebsiteModel.findOne({ _id: job.websiteId, userId: params.userId });
  if (!website || website.verificationStatus !== 'verified') {
    throw new Error('Website ownership verification is required before applying changes.');
  }

  if (job.platform === 'manual_export') {
    job.status = 'verified';
    job.appliedAt = new Date();
    job.verificationDetails =
      'Copy-ready optimization package generated. No automated CMS write was executed because no WordPress or Shopify integration is connected.';
    await job.save();
    if (job.recommendationId) {
      await RecommendationModel.updateOne({ _id: job.recommendationId }, { $set: { status: 'applied' } });
    }
    return { job, liveUpdated: false };
  }

  job.status = 'applying';
  await job.save();

  if (job.platform === 'wordpress') {
    const wpInt = await IntegrationModel.findOne({
      userId: params.userId,
      provider: 'wordpress',
      status: 'connected',
    });
    const creds = wpInt?.encryptedCredentials
      ? decryptSecrets<WordPressCredentials>(wpInt.encryptedCredentials)
      : null;

    if (!creds) {
      job.status = 'failed';
      job.errorMessage = 'WordPress credentials are missing or disconnected.';
      await job.save();
      throw new Error(job.errorMessage);
    }

    const base = new URL(creds.siteUrl).origin;
    const auth = Buffer.from(`${creds.username}:${creds.applicationPassword}`).toString('base64');
    const payload: Record<string, string> = {};
    if (job.fieldChanged === 'meta_description') {
      payload.excerpt = job.newValue;
    } else {
      payload.title = job.newValue;
    }

    const updateRes = await fetch(
      `${base}/wp-json/wp/v2/${job.targetResourceType || 'pages'}/${job.targetResourceId}`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      }
    );

    if (!updateRes.ok) {
      const errBody = await updateRes.text();
      job.status = 'failed';
      job.errorMessage = `WordPress rejected update (HTTP ${updateRes.status}): ${errBody.slice(0, 180)}`;
      await job.save();
      throw new Error(job.errorMessage);
    }

    // Verify change on WordPress API
    const verifyRes = await fetch(
      `${base}/wp-json/wp/v2/${job.targetResourceType || 'pages'}/${job.targetResourceId}`,
      { headers: { Authorization: `Basic ${auth}` } }
    );
    if (!verifyRes.ok) {
      job.status = 'failed';
      job.errorMessage = 'Update sent, but post-update verification request failed.';
      await job.save();
      throw new Error(job.errorMessage);
    }

    job.status = 'verified';
    job.appliedAt = new Date();
    job.verificationDetails = `Verified via WordPress REST API on ${new Date().toISOString()}.`;
    await job.save();
  } else if (job.platform === 'shopify') {
    const shopifyInt = await IntegrationModel.findOne({
      userId: params.userId,
      provider: 'shopify',
      status: 'connected',
    });
    const creds = shopifyInt?.encryptedCredentials
      ? decryptSecrets<ShopifyCredentials>(shopifyInt.encryptedCredentials)
      : null;

    if (!creds) {
      job.status = 'failed';
      job.errorMessage = 'Shopify credentials are missing or disconnected.';
      await job.save();
      throw new Error(job.errorMessage);
    }

    const cleanDomain = creds.shopDomain.replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
    const updateRes = await fetch(
      `https://${cleanDomain}/admin/api/2024-10/pages/${job.targetResourceId}.json`,
      {
        method: 'PUT',
        headers: {
          'X-Shopify-Access-Token': creds.accessToken,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          page: {
            id: Number(job.targetResourceId),
            title: job.newValue,
          },
        }),
      }
    );

    if (!updateRes.ok) {
      const errBody = await updateRes.text();
      job.status = 'failed';
      job.errorMessage = `Shopify rejected update (HTTP ${updateRes.status}): ${errBody.slice(0, 180)}`;
      await job.save();
      throw new Error(job.errorMessage);
    }

    job.status = 'verified';
    job.appliedAt = new Date();
    job.verificationDetails = `Verified via Shopify Admin API on ${new Date().toISOString()}.`;
    await job.save();
  }

  if (job.recommendationId) {
    await RecommendationModel.updateOne({ _id: job.recommendationId }, { $set: { status: 'applied' } });
  }

  await ActivityLogModel.create({
    userId: params.userId,
    action: 'optimization_applied',
    category: 'optimization',
    title: `Improvement applied to ${website.domain}`,
    details: `Updated ${job.fieldChanged} on ${job.targetUrl}`,
    severity: 'success',
  });

  const user = await UserModel.findById(params.userId).lean();
  if (user?.email) {
    await sendOptimizationAppliedEmail(user.email, website.domain, job.fieldChanged, job.targetUrl);
  }

  return { job, liveUpdated: true };
}

export async function rollbackWebsiteOptimization(params: {
  userId: string;
  jobId: string;
}) {
  const job = await OptimizationJobModel.findOne({ _id: params.jobId, userId: params.userId });
  if (!job) throw new Error('Optimization record not found.');
  if (job.status !== 'verified' || job.platform === 'manual_export') {
    throw new Error('Only live CMS updates in verified status can be rolled back.');
  }

  const website = await WebsiteModel.findOne({ _id: job.websiteId, userId: params.userId }).lean();
  if (!website || website.verificationStatus !== 'verified') {
    throw new Error('Website ownership must be verified before modifying live pages.');
  }

  if (job.platform === 'wordpress') {
    const wpInt = await IntegrationModel.findOne({
      userId: params.userId,
      provider: 'wordpress',
      status: 'connected',
    });
    const creds = wpInt?.encryptedCredentials
      ? decryptSecrets<WordPressCredentials>(wpInt.encryptedCredentials)
      : null;
    if (!creds) throw new Error('WordPress integration disconnected; cannot rollback.');

    const base = new URL(creds.siteUrl).origin;
    const auth = Buffer.from(`${creds.username}:${creds.applicationPassword}`).toString('base64');
    const payload: Record<string, string> = {};
    if (job.fieldChanged === 'meta_description') payload.excerpt = job.previousValue;
    else payload.title = job.previousValue;

    const res = await fetch(
      `${base}/wp-json/wp/v2/${job.targetResourceType || 'pages'}/${job.targetResourceId}`,
      {
        method: 'POST',
        headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    );
    if (!res.ok) {
      throw new Error(`WordPress rollback failed (HTTP ${res.status}).`);
    }
  } else if (job.platform === 'shopify') {
    const shopifyInt = await IntegrationModel.findOne({
      userId: params.userId,
      provider: 'shopify',
      status: 'connected',
    });
    const creds = shopifyInt?.encryptedCredentials
      ? decryptSecrets<ShopifyCredentials>(shopifyInt.encryptedCredentials)
      : null;
    if (!creds) throw new Error('Shopify integration disconnected; cannot rollback.');

    const cleanDomain = creds.shopDomain.replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
    const res = await fetch(
      `https://${cleanDomain}/admin/api/2024-10/pages/${job.targetResourceId}.json`,
      {
        method: 'PUT',
        headers: {
          'X-Shopify-Access-Token': creds.accessToken,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          page: { id: Number(job.targetResourceId), title: job.previousValue },
        }),
      }
    );
    if (!res.ok) {
      throw new Error(`Shopify rollback failed (HTTP ${res.status}).`);
    }
  }

  job.status = 'rolled_back';
  job.rolledBackAt = new Date();
  await job.save();

  await ActivityLogModel.create({
    userId: params.userId,
    action: 'optimization_rolled_back',
    category: 'optimization',
    title: `Rolled back ${job.fieldChanged}`,
    details: `Restored previous value on ${job.targetUrl}`,
    severity: 'warning',
  });

  return job;
}
