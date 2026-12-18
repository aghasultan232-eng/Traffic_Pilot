import dns from 'dns/promises';
import net from 'net';

function isPrivateOrReservedIPv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // link-local / cloud metadata 169.254.0.0/16
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
  if (a >= 224) return true; // multicast & reserved
  return false;
}

function isPrivateOrReservedIPv6(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === '::1' || lower === '::' || lower === '0:0:0:0:0:0:0:1') return true;
  if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // unique local
  if (lower.startsWith('fe8') || lower.startsWith('fe9') || lower.startsWith('fea') || lower.startsWith('feb')) {
    return true; // link-local
  }
  if (lower.startsWith('::ffff:')) {
    const mapped = lower.slice(7);
    if (net.isIPv4(mapped)) return isPrivateOrReservedIPv4(mapped);
  }
  return false;
}

export function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) return isPrivateOrReservedIPv4(ip);
  if (net.isIPv6(ip)) return isPrivateOrReservedIPv6(ip);
  return true;
}

export interface ValidatedUrlResult {
  url: URL;
  normalizedUrl: string;
  domain: string;
  resolvedIps: string[];
}

export async function validatePublicWebsiteUrl(rawUrl: string): Promise<ValidatedUrlResult> {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    throw new Error('Please enter a website URL.');
  }

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error('Invalid URL format. Example: https://example.com');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only HTTP and HTTPS website URLs are supported.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('Please enter a standard website link without a username or password.');
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.localhost') ||
    !hostname.includes('.')
  ) {
    throw new Error('Please enter a valid public website address (example: https://yourbusiness.com).');
  }

  if (net.isIP(hostname)) {
    if (isPrivateIp(hostname)) {
      throw new Error('Private or local network addresses cannot be audited. Please enter a public website URL.');
    }
    return {
      url: parsed,
      normalizedUrl: `${parsed.protocol}//${hostname}${parsed.port ? `:${parsed.port}` : ''}${parsed.pathname === '/' ? '' : parsed.pathname}`,
      domain: hostname.replace(/^www\./, ''),
      resolvedIps: [hostname],
    };
  }

  let records: Array<{ address: string; family: number }> = [];
  try {
    records = await dns.lookup(hostname, { all: true });
  } catch {
    throw new Error(`We couldn't find "${hostname}" online. Please check the spelling and make sure the website is live.`);
  }

  if (!records.length) {
    throw new Error(`We couldn't find "${hostname}" online. Please verify the website address and try again.`);
  }

  for (const rec of records) {
    if (isPrivateIp(rec.address)) {
      throw new Error('That website address cannot be audited. Please enter a public website URL.');
    }
  }

  const domain = hostname.replace(/^www\./, '');
  const cleanOrigin = `${parsed.protocol}//${hostname}${parsed.port ? `:${parsed.port}` : ''}`;
  const pathPart = parsed.pathname === '/' ? '' : parsed.pathname;

  return {
    url: parsed,
    normalizedUrl: `${cleanOrigin}${pathPart}`,
    domain,
    resolvedIps: records.map((r) => r.address),
  };
}

export interface SafeFetchResponse {
  status: number;
  ok: boolean;
  finalUrl: string;
  headers: Headers;
  bodyText: string;
  ttfbMs: number;
  redirectCount: number;
}

export async function safeFetchPublicUrl(
  targetUrl: string,
  options: { timeoutMs?: number; maxBytes?: number; method?: 'GET' | 'HEAD' } = {}
): Promise<SafeFetchResponse> {
  const timeoutMs = options.timeoutMs ?? 10000;
  const maxBytes = options.maxBytes ?? 1_500_000;
  const method = options.method ?? 'GET';

  let currentUrl = targetUrl;
  let redirectCount = 0;
  const maxRedirects = 4;

  const start = Date.now();

  while (redirectCount <= maxRedirects) {
    await validatePublicWebsiteUrl(currentUrl);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(currentUrl, {
        method,
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'TrafficPilotBot/1.0 (+https://trafficpilot.io/crawler)',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        if (!location) {
          clearTimeout(timer);
          return {
            status: res.status,
            ok: false,
            finalUrl: currentUrl,
            headers: res.headers,
            bodyText: '',
            ttfbMs: Date.now() - start,
            redirectCount,
          };
        }
        currentUrl = new URL(location, currentUrl).toString();
        redirectCount += 1;
        clearTimeout(timer);
        continue;
      }

      const ttfbMs = Date.now() - start;
      let bodyText = '';

      if (method !== 'HEAD' && res.body) {
        const reader = res.body.getReader();
        const chunks: Uint8Array[] = [];
        let received = 0;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            received += value.byteLength;
            if (received > maxBytes) {
              chunks.push(value.subarray(0, Math.max(0, maxBytes - (received - value.byteLength))));
              await reader.cancel();
              break;
            }
            chunks.push(value);
          }
        }
        const merged = Buffer.concat(chunks);
        bodyText = merged.toString('utf8');
      }

      clearTimeout(timer);
      return {
        status: res.status,
        ok: res.ok,
        finalUrl: currentUrl,
        headers: res.headers,
        bodyText,
        ttfbMs,
        redirectCount,
      };
    } catch (err) {
      clearTimeout(timer);
      throw err;
    }
  }

  throw new Error('Too many redirects while fetching target website.');
}
