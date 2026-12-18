import dns from 'dns/promises';
import * as cheerio from 'cheerio';
import { IntegrationModel, WebsiteModel } from '../models/index.ts';
import { safeFetchPublicUrl } from './ssrf.ts';

export async function verifyWebsiteOwnership(params: {
  userId: string;
  websiteId: string;
  method: 'dns_txt' | 'html_file' | 'html_meta' | 'cms_oauth';
}): Promise<{ verified: boolean; message: string }> {
  const website = await WebsiteModel.findOne({ _id: params.websiteId, userId: params.userId });
  if (!website) {
    throw new Error('Website not found.');
  }

  const token = website.verificationToken;
  const domain = website.domain;
  const expectedRecord = `traffic-pilot-verification=${token}`;

  if (params.method === 'dns_txt') {
    try {
      const txtRecords = await dns.resolveTxt(domain);
      const flattened = txtRecords.map((chunks) => chunks.join('').trim());
      const matched = flattened.some(
        (rec) => rec === expectedRecord || rec.includes(token)
      );
      if (!matched) {
        await WebsiteModel.updateOne(
          { _id: website._id },
          { $set: { verificationStatus: 'failed', verificationMethod: 'dns_txt' } }
        );
        return {
          verified: false,
          message: `TXT record "${expectedRecord}" was not found on ${domain}. DNS propagation can take several minutes.`,
        };
      }
    } catch (err) {
      await WebsiteModel.updateOne(
        { _id: website._id },
        { $set: { verificationStatus: 'failed', verificationMethod: 'dns_txt' } }
      );
      return {
        verified: false,
        message: `DNS TXT lookup failed for ${domain}: ${err instanceof Error ? err.message : 'Lookup error'}`,
      };
    }
  } else if (params.method === 'html_file') {
    try {
      const target = `${new URL(website.url).origin}/traffic-pilot-verification.txt`;
      const res = await safeFetchPublicUrl(target, { timeoutMs: 8000, maxBytes: 50_000 });
      if (!res.ok || !res.bodyText.includes(token)) {
        await WebsiteModel.updateOne(
          { _id: website._id },
          { $set: { verificationStatus: 'failed', verificationMethod: 'html_file' } }
        );
        return {
          verified: false,
          message: `Verification token was not found at ${target} (HTTP ${res.status}).`,
        };
      }
    } catch (err) {
      await WebsiteModel.updateOne(
        { _id: website._id },
        { $set: { verificationStatus: 'failed', verificationMethod: 'html_file' } }
      );
      return {
        verified: false,
        message: `Could not fetch verification file: ${err instanceof Error ? err.message : 'Fetch error'}`,
      };
    }
  } else if (params.method === 'html_meta') {
    try {
      const res = await safeFetchPublicUrl(website.url, { timeoutMs: 9000 });
      const $ = cheerio.load(res.bodyText);
      const metaVal = $('meta[name="traffic-pilot-verification"]').attr('content')?.trim() || '';
      if (metaVal !== token) {
        await WebsiteModel.updateOne(
          { _id: website._id },
          { $set: { verificationStatus: 'failed', verificationMethod: 'html_meta' } }
        );
        return {
          verified: false,
          message: `Meta tag <meta name="traffic-pilot-verification" content="${token}"> was not detected on ${website.url}.`,
        };
      }
    } catch (err) {
      await WebsiteModel.updateOne(
        { _id: website._id },
        { $set: { verificationStatus: 'failed', verificationMethod: 'html_meta' } }
      );
      return {
        verified: false,
        message: `Could not inspect homepage HTML: ${err instanceof Error ? err.message : 'Fetch error'}`,
      };
    }
  } else if (params.method === 'cms_oauth') {
    const integrations = await IntegrationModel.find({
      userId: params.userId,
      provider: { $in: ['wordpress', 'shopify'] },
      status: 'connected',
    }).lean();

    const matching = integrations.find((intg) => {
      const siteUrl = String((intg.metadata as Record<string, unknown>)?.siteUrl || '').toLowerCase();
      return siteUrl.includes(domain);
    });

    if (!matching) {
      return {
        verified: false,
        message: `No connected WordPress or Shopify integration matches ${domain}. Connect your CMS in Integrations first.`,
      };
    }
  }

  await WebsiteModel.updateOne(
    { _id: website._id },
    {
      $set: {
        verificationStatus: 'verified',
        verificationMethod: params.method,
        verifiedAt: new Date(),
      },
    }
  );

  return {
    verified: true,
    message: `Ownership verified for ${domain} via ${params.method.replace('_', ' ').toUpperCase()}.`,
  };
}
