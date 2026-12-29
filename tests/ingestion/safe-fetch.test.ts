import { afterEach, describe, expect, it, vi } from 'vitest';
import { safeFetch } from '../../src/ingestion/safe-fetch.js';

const publicIp = [{ address: '93.184.216.34', family: 4 as const }];
const response = { status: 200, headers: { 'content-type': 'text/html' }, body: '<article>正文</article>' };
function dependencies(overrides: Record<string, unknown> = {}) {
  return { resolve: async () => publicIp, transport: async () => response, ...overrides };
}
afterEach(() => vi.useRealTimers());
describe('safeFetch', () => {
  it('returns content from a public target', async () => {
    expect(await safeFetch('https://example.com/a', dependencies())).toMatchObject({ ok: true, status: 200, body: '<article>正文</article>' });
  });
  it.each(['http://127.0.0.1', 'http://[::1]', 'http://[::ffff:127.0.0.1]', 'http://169.254.169.254', 'http://0x7f000001', 'http://2130706433', 'file:///tmp/x', 'https://u:p@example.com'])('blocks %s', async url => {
    expect(await safeFetch(url, dependencies())).toEqual({ ok: false, reason: 'blocked_address' });
  });
  it('blocks a hostname resolving to a private address', async () => {
    expect(await safeFetch('https://example.com', dependencies({ resolve: async () => [{ address: '10.1.2.3', family: 4 }] })))
      .toEqual({ ok: false, reason: 'blocked_address' });
  });
  it('rejects a mixed public/private DNS result', async () => {
    expect(await safeFetch('https://example.com', dependencies({ resolve: async () => [...publicIp, { address: '192.168.0.1', family: 4 }] })))
      .toEqual({ ok: false, reason: 'blocked_address' });
  });
  it('passes the checked address and original hostname to the connection boundary', async () => {
    let seen: unknown;
    const result = await safeFetch('https://example.com/path', dependencies({ transport: async (url: URL, options: unknown) => {
      seen = { hostname: url.hostname, ...options as object }; return response;
    } }));
    expect(result).toMatchObject({ ok: true });
    expect(seen).toMatchObject({ hostname: 'example.com', address: '93.184.216.34', family: 4 });
  });
  it('checks redirects before making a second connection', async () => {
    let calls = 0;
    const result = await safeFetch('https://example.com', dependencies({ transport: async () => {
      calls++; return { status: 302, headers: { location: 'http://127.0.0.1/secret' }, body: '' };
    } }));
    expect(result).toEqual({ ok: false, reason: 'blocked_address' });
    expect(calls).toBe(1);
  });
  it('resolves relative redirects', async () => {
    const result = await safeFetch('https://example.com/start', dependencies({ transport: async (url: URL) =>
      url.pathname === '/start' ? { status: 302, headers: { location: '/end' }, body: '' } : response }));
    expect(result).toMatchObject({ ok: true, finalUrl: 'https://example.com/end' });
  });
  it('stops after five redirects', async () => {
    const result = await safeFetch('https://example.com', dependencies({ transport: async () => ({ status: 302, headers: { location: '/again' }, body: '' }) }));
    expect(result).toEqual({ ok: false, reason: 'redirect_limit' });
  });
  it('rejects a body larger than 5 MiB', async () => {
    expect(await safeFetch('https://example.com', dependencies({ transport: async () => ({ ...response, body: 'x'.repeat(5 * 1024 * 1024 + 1) }) })))
      .toEqual({ ok: false, reason: 'too_large' });
  });
  it('applies the 15-second deadline to DNS as well as HTTP', async () => {
    vi.useFakeTimers();
    const pending = safeFetch('https://example.com', dependencies({ resolve: () => new Promise(() => {}) }));
    await vi.advanceTimersByTimeAsync(15001);
    expect(await pending).toEqual({ ok: false, reason: 'timeout' });
  });
  it('reports HTTP errors without including response text', async () => {
    expect(await safeFetch('https://example.com', dependencies({ transport: async () => ({ ...response, status: 403, body: 'secret' }) })))
      .toEqual({ ok: false, reason: 'http_error' });
  });
  it('does not expose network error details', async () => {
    expect(await safeFetch('https://example.com?token=secret', dependencies({ transport: async () => { throw new Error('secret'); } })))
      .toEqual({ ok: false, reason: 'http_error' });
  });
});
