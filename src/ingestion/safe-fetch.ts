import { lookup } from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import { isIP } from 'node:net';
import ipaddr from 'ipaddr.js';

export type Address = { address: string; family: 4 | 6 };
export type WireResponse = { status: number; headers: Record<string, string | undefined>; body: string };
export type ConnectionOptions = Address & { signal: AbortSignal; maxBytes: number; binary?: boolean };
export type FetchDeps = {
  resolve: (hostname: string) => Promise<Address[]>;
  transport: (url: URL, options: ConnectionOptions) => Promise<WireResponse>;
};
export type FetchResult = { ok: true; finalUrl: string; status: number; contentType: string; body: string }
  | { ok: false; reason: 'blocked_address' | 'too_large' | 'timeout' | 'redirect_limit' | 'http_error' };
const MAX_BYTES = 5 * 1024 * 1024;
const REDIRECTS = new Set([301, 302, 303, 307, 308]);

function publicAddress(value: string): boolean {
  try {
    const address = ipaddr.parse(value);
    // Only ordinary globally routable addresses. IPv4-mapped, transition and special ranges are excluded.
    if (address.range() !== 'unicast') return false;
    if (address.kind() === 'ipv6') return (address as ipaddr.IPv6).match(ipaddr.parse('2000::') as ipaddr.IPv6, 3);
    return true;
  } catch { return false; }
}

/** Transport uses only the checked address: Host/SNI stay with the original URL. */
export function nodeTransport(url: URL, options: ConnectionOptions): Promise<WireResponse> {
  return new Promise((resolve, reject) => {
    const request = url.protocol === 'https:' ? https.request : http.request;
    // XHS public share pages use a different, server-rendered mobile document.
    // Request it directly without platform cookies; all address checks still apply.
    const mobileShare = /(^|\.)(xiaohongshu\.com|xhslink\.com|rednote\.com)$/.test(url.hostname);
    const userAgent = mobileShare
      ? 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
      : 'PersonalKnowledgeProbe/0.1';
    const req = request(url, {
      agent: false, signal: options.signal,
      family: options.family,
      lookup: (_hostname, _lookupOptions, callback) => callback(null, options.address, options.family),
      headers: { 'accept-encoding': 'identity', 'user-agent': userAgent, accept: 'text/html,text/plain,application/xhtml+xml' },
    }, res => {
      const headers = Object.fromEntries(Object.entries(res.headers).map(([key, value]) => [key, Array.isArray(value) ? value.join(',') : value]));
      const status = res.statusCode ?? 0;
      if (REDIRECTS.has(status) || status < 200 || status >= 300) {
        resolve({ status, headers, body: '' }); res.destroy(); return;
      }
      if (Number(headers['content-length']) > options.maxBytes) {
        reject(new Error('too_large')); res.destroy(); return;
      }
      if (headers['content-encoding'] && headers['content-encoding'] !== 'identity') {
        reject(new Error('http_error')); res.destroy(); return;
      }
      const chunks: Buffer[] = [];
      let length = 0;
      res.on('data', (chunk: Buffer) => {
        length += chunk.length;
        if (length > options.maxBytes) { reject(new Error('too_large')); res.destroy(); return; }
        chunks.push(chunk);
      });
      res.on('end', () => resolve({ status, headers, body: Buffer.concat(chunks).toString(options.binary?'latin1':'utf8') }));
      res.on('error', reject);
      res.on('aborted', () => reject(new Error('http_error')));
    });
    req.on('error', reject);
    req.end();
  });
}

const defaults: FetchDeps = {
  resolve: async hostname => (await lookup(hostname, { all: true, verbatim: true })).map(a => ({ address: a.address, family: a.family as 4 | 6 })),
  transport: nodeTransport,
};

export async function safeFetch(input: string, deps: FetchDeps = defaults, binary=false): Promise<FetchResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  const aborted = new Promise<never>((_, reject) => controller.signal.addEventListener('abort', () => reject(new Error('timeout')), { once: true }));
  async function run(): Promise<FetchResult> {
    let url: URL;
    try { url = new URL(input); } catch { return { ok: false, reason: 'blocked_address' }; }
    for (let redirects = 0; ; redirects++) {
      if (controller.signal.aborted) return { ok: false, reason: 'timeout' };
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return { ok: false, reason: 'blocked_address' };
      const hostname = url.hostname.replace(/^\[|\]$/g, '');
      const family = isIP(hostname);
      const addresses = family ? [{ address: hostname, family: family as 4 | 6 }] : await deps.resolve(hostname);
      if (controller.signal.aborted) return { ok: false, reason: 'timeout' };
      if (!addresses.length || addresses.some(a => !publicAddress(a.address) || isIP(a.address) !== a.family)) return { ok: false, reason: 'blocked_address' };
      const response = await deps.transport(url, { ...addresses[0]!, signal: controller.signal, maxBytes: MAX_BYTES, binary });
      if (controller.signal.aborted) return { ok: false, reason: 'timeout' };
      if (REDIRECTS.has(response.status)) {
        if (redirects >= 5) return { ok: false, reason: 'redirect_limit' };
        if (!response.headers.location) return { ok: false, reason: 'http_error' };
        url = new URL(response.headers.location, url);
        continue;
      }
      if (response.status < 200 || response.status >= 300) return { ok: false, reason: 'http_error' };
      if (Buffer.byteLength(response.body, binary?'latin1':'utf8') > MAX_BYTES) return { ok: false, reason: 'too_large' };
      return { ok: true, finalUrl: url.href, status: response.status, contentType: response.headers['content-type'] ?? '', body: response.body };
    }
  }
  try { return await Promise.race([run(), aborted]); }
  catch (error) {
    if (controller.signal.aborted) return { ok: false, reason: 'timeout' };
    return { ok: false, reason: error instanceof Error && error.message === 'too_large' ? 'too_large' : 'http_error' };
  } finally { clearTimeout(timer); }
}
