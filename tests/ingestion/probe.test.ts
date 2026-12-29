import { describe, expect, it } from 'vitest';
import { runProbe } from '../../src/ingestion/probe.js';
const synthetic = { sampleId: 's-1', platform: 'wechat', provenance: 'synthetic', text: '测试正文。' };
describe('runProbe', () => {
  it('extracts offline content without claiming live evidence', async () => {
    const result = await runProbe({ samples: [synthetic] }, { allowNetwork: false });
    expect(result.materials[0]).toMatchObject({ body: '测试正文。', coverage: 'full' });
    expect(result.report.platforms.find((p: any) => p.platform === 'wechat')!.realSampleCount).toBe(0);
  });
  it('does not fetch or count an unexecuted remote sample in offline mode', async () => {
    const result = await runProbe({ samples: [{ sampleId: 's-1', platform: 'wechat', provenance: 'remote', url: 'https://mp.weixin.qq.com/s/abc', allowedToFetch: true }] }, {
      allowNetwork: false, fetch: async () => { throw new Error('must not fetch'); },
    });
    expect(result.skipped).toEqual([{ sampleId: 's-1', reason: 'network_disabled' }]);
    expect(result.report.observations).toEqual([]);
  });
  it('requires an explicit sample-level permission for remote fetching', async () => {
    const result = await runProbe({ samples: [{ sampleId: 's-1', platform: 'wechat', provenance: 'remote', url: 'https://mp.weixin.qq.com/s/abc' }] }, {
      allowNetwork: true, fetch: async () => { throw new Error('must not fetch'); },
    });
    expect(result.skipped[0]!.reason).toBe('permission_missing');
  });
  it('refuses to relabel supplied HTML as a remote observation', async () => {
    await expect(runProbe({ samples: [{ ...synthetic, provenance: 'remote', html: '<article>假装远程</article>' }] }, { allowNetwork: false })).rejects.toThrow();
  });
  it('asks for link selection before fetching multi-link shares', async () => {
    const result = await runProbe({ samples: [{ sampleId: 's-1', platform: 'unknown', provenance: 'user_supplied', shareText: 'https://b23.tv/a https://xhslink.com/b' }] }, { allowNetwork: false });
    expect(result.skipped[0]!.reason).toBe('choose_url');
  });
  it('does not call a link-only save successful body extraction', async () => {
    const result = await runProbe({ samples: [{ sampleId: 's-1', platform: 'bilibili', provenance: 'user_supplied', shareText: '收藏 https://b23.tv/a' }] }, { allowNetwork: false });
    expect(result.materials[0]!.coverage).toBe('link_only');
    expect(result.report.observations[0]!.passed).toBe(false);
  });
  it('extracts a fetched body but keeps it unreviewed and partial', async () => {
    const result = await runProbe({ samples: [{ sampleId: 's-1', platform: 'wechat', provenance: 'remote', url: 'https://mp.weixin.qq.com/s/abc', allowedToFetch: true }] }, {
      allowNetwork: true, fetch: async () => ({ ok: true, finalUrl: 'https://mp.weixin.qq.com/s/abc', status: 200, contentType: 'text/html; charset=utf-8', body: '<article>实际正文</article>' }),
    });
    expect(result.materials[0]).toMatchObject({ body: '实际正文', coverage: 'partial' });
    expect(result.report.observations[0]).toMatchObject({ reviewed: false, passed: true });
    expect(result.report.routes[0]!.status).toBe('unverified');
  });
  it('does not accept unsupported binary content as article text', async () => {
    const result = await runProbe({ samples: [{ sampleId: 's-1', platform: 'wechat', provenance: 'remote', url: 'https://mp.weixin.qq.com/s/abc', allowedToFetch: true }] }, {
      allowNetwork: true, fetch: async () => ({ ok: true, finalUrl: 'https://mp.weixin.qq.com/s/abc', status: 200, contentType: 'application/octet-stream', body: 'binary' }),
    });
    expect(result.report.observations[0]).toMatchObject({ passed: false, reason: 'unsupported_format' });
  });
  it('runs supplied collection pages through real reconciliation', async () => {
    const result = await runProbe({ samples: [{ sampleId: 'c-1', platform: 'bilibili', provenance: 'synthetic',
      pages: [{ entries: [{ id: 'one', folderId: 'f' }], nextCursor: 'next' }, { entries: [{ id: 'one', folderId: 'f' }], nextCursor: null }],
    }] }, { allowNetwork: false });
    expect(result.collections[0]!.snapshot).toEqual({ entries: [{ id: 'one', folderId: 'f' }], complete: true });
    expect(result.report.routes[0]!.status).toBe('unverified');
  });
  it('rejects duplicate sample IDs rather than merging different content', async () => {
    await expect(runProbe({ samples: [synthetic, synthetic] }, { allowNetwork: false })).rejects.toThrow('duplicate');
  });
});


describe('remote evidence regression', () => {
  it('never replaces fetched article text with the share caption', async () => {
    const result = await runProbe({ samples: [{ sampleId: 'remote-caption', platform: 'wechat', provenance: 'remote',
      shareText: '这是我的推荐语，不是原文', url: 'https://mp.weixin.qq.com/s/abc', allowedToFetch: true }] }, {
      allowNetwork: true, fetch: async () => ({ ok: true, finalUrl: 'https://mp.weixin.qq.com/s/abc', status: 200,
        contentType: 'text/html', body: '<article>这才是原文内容。</article>' }),
    });
    expect(result.materials[0]).toMatchObject({ body: '这才是原文内容。', provenance: 'remote', coverage: 'partial' });
    expect(result.materials[0]?.body).not.toContain('推荐语');
  });
});

describe('remote source and response validation', () => {
  const remote = { sampleId: 'r-1', platform: 'bilibili', provenance: 'remote', url: 'https://b23.tv/test', allowedToFetch: true };
  it('does not attribute an external redirect to the original platform', async () => {
    const result = await runProbe({ samples: [remote] }, { allowNetwork: true, fetch: async () => ({ ok: true, finalUrl: 'https://example.com/landing', status: 200, contentType: 'text/html', body: '<article>外站内容</article>' }) });
    expect(result.report.observations).toEqual([]);
    expect(result.skipped[0]?.reason).toBe('source_changed');
    expect(result.sources[0]).toMatchObject({ originalUrl: 'https://b23.tv/test', finalUrl: 'https://example.com/landing' });
  });
  it('accepts same-platform short-link resolution and records private source URLs', async () => {
    const result = await runProbe({ samples: [remote] }, { allowNetwork: true, fetch: async () => ({ ok: true, finalUrl: 'https://www.bilibili.com/video/BVtest', status: 200, contentType: 'text/html', body: '<article>页面正文</article>' }) });
    expect(result.materials[0]?.body).toBe('页面正文');
    expect(result.sources[0]).toMatchObject({ originalUrl: 'https://b23.tv/test', finalUrl: 'https://www.bilibili.com/video/BVtest' });
  });
  it('does not treat a plain-text login response as a full remote article', async () => {
    const result = await runProbe({ samples: [remote] }, { allowNetwork: true, fetch: async () => ({ ok: true, finalUrl: 'https://www.bilibili.com/video/BVtest', status: 200, contentType: 'text/plain', body: '请先登录后查看' }) });
    expect(result.report.observations[0]).toMatchObject({ passed: false, reason: 'needs_auth' });
    expect(result.materials[0]).not.toHaveProperty('body');
  });
  it('does not infer full source coverage from a nonempty remote text response', async () => {
    const result = await runProbe({ samples: [remote] }, { allowNetwork: true, fetch: async () => ({ ok: true, finalUrl: 'https://www.bilibili.com/video/BVtest', status: 200, contentType: 'text/plain', body: '可获取的一部分文字' }) });
    expect(result.materials[0]).toMatchObject({ coverage: 'partial', missing: ['coverage_unverified'] });
  });
  it('counts recorded links separately from missing bodies', async () => {
    const result = await runProbe({ samples: [{ sampleId: 'l-1', platform: 'bilibili', provenance: 'user_supplied', url: 'https://b23.tv/test' }] }, { allowNetwork: false });
    expect(result.summary).toMatchObject({ linksRecorded: 1, partialBodies: 0, fullBodies: 0, bodyFailures: 1 });
  });
});
