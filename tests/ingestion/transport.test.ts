import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { nodeTransport } from '../../src/ingestion/safe-fetch.js';
async function withServer(handler: http.RequestListener, run: (port: number) => Promise<void>) {
  const server = http.createServer(handler);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try { await run((server.address() as AddressInfo).port); }
  finally { server.closeAllConnections(); await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
}
describe('nodeTransport connection boundary', () => {
  it('connects to the pinned address without resolving the original hostname and retains Host', async () => {
    await withServer((req, res) => { res.setHeader('content-type', 'text/plain'); res.end(`${req.headers.host}${req.url}`); }, async port => {
      const result = await nodeTransport(new URL(`http://unresolvable.invalid:${port}/article`), { address: '127.0.0.1', family: 4, signal: new AbortController().signal, maxBytes: 1024 });
      expect(result.body).toBe(`unresolvable.invalid:${port}/article`);
    });
  });
  it('enforces size during streaming, even without Content-Length', async () => {
    await withServer((_req, res) => { res.write('12345'); res.end('67890'); }, async port => {
      await expect(nodeTransport(new URL(`http://unresolvable.invalid:${port}/`), { address: '127.0.0.1', family: 4, signal: new AbortController().signal, maxBytes: 5 })).rejects.toThrow('too_large');
    });
  });
  it('refuses compressed bodies instead of decoding beyond the response budget', async () => {
    await withServer((_req, res) => { res.setHeader('content-encoding', 'gzip'); res.end('pretend-compressed'); }, async port => {
      await expect(nodeTransport(new URL(`http://unresolvable.invalid:${port}/`), { address: '127.0.0.1', family: 4, signal: new AbortController().signal, maxBytes: 1024 })).rejects.toThrow('http_error');
    });
  });
});
