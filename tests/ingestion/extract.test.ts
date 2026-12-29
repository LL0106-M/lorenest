import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { extractMaterial } from '../../src/ingestion/extract.js';
const base = { sampleId: 'sample-1', platform: 'wechat' as const, provenance: 'synthetic' as const };
describe('extractMaterial', () => {
  it('does not invent a body from a title', () => {
    expect(extractMaterial({ ...base, html: '<html><title>只有标题</title></html>' })).toMatchObject({ coverage: 'metadata_only', title: '只有标题', missing: ['body'] });
    expect(extractMaterial({ ...base, html: '<html><title>只有标题</title></html>' })).not.toHaveProperty('body');
  });
  it.each([
    ['<title>登录</title><main>请先登录后查看</main>', 'needs_auth'],
    ['<title>安全验证</title><main>请完成验证码</main>', 'challenge'],
    ['<title>文章已删除</title>', 'unavailable'],
  ])('classifies an access gate instead of a body', (html, reason) => {
    expect(extractMaterial({ ...base, html })).toMatchObject({ reason, missing: ['body'] });
    expect(extractMaterial({ ...base, html })).not.toHaveProperty('body');
  });
  it('returns plain text only and marks images as missing', () => {
    const html = readFileSync(new URL('../fixtures/ingestion/article.html', import.meta.url), 'utf8');
    const result = extractMaterial({ ...base, html });
    expect(result).toMatchObject({ coverage: 'partial', body: '这是一段用于测试的正文。\n第二段 & 引用。', missing: ['images', 'coverage_unverified'] });
    expect(JSON.stringify(result)).not.toMatch(/stealSecret|onclick|evil\(\)|<script/);
  });
  it('marks truncated user text partial', () => {
    expect(extractMaterial({ ...base, provenance: 'user_supplied', text: '第一段。\n展开全文' })).toMatchObject({ provenance: 'user_supplied', coverage: 'partial', missing: ['truncated'] });
  });
  it('retains supplied text and paragraph locations', () => {
    expect(extractMaterial({ ...base, provenance: 'user_supplied', text: '甲\n乙' }))
      .toMatchObject({ coverage: 'full', body: '甲\n乙', locators: [{ start: 0, end: 1 }, { start: 2, end: 3 }] });
  });
  it('extracts SRT timestamps without presenting supplied text as platform captions', () => {
    expect(extractMaterial({ ...base, platform: 'bilibili', provenance: 'user_supplied', subtitle: '1\n00:00:01,500 --> 00:00:02,700\n你好\n\n2\n00:00:03,000 --> 00:00:04,000\n世界' }))
      .toMatchObject({ coverage: 'partial', provenance: 'user_supplied', body: '你好\n世界', missing: ['video_coverage_unverified'], locators: [{ start: 0, end: 2, timeMs: 1500 }, { start: 3, end: 5, timeMs: 3000 }] });
  });
  it('refuses malformed subtitles', () => {
    expect(extractMaterial({ ...base, subtitle: 'not a subtitle' })).toMatchObject({ reason: 'unsupported_format', missing: ['body'] });
  });
  it('does not confuse article discussion of login with a login wall', () => {
    expect(extractMaterial({ ...base, html: '<title>设计登录体验</title><article><p>请先登录这句话会影响转化。</p></article>' }))
      .toMatchObject({ coverage: 'partial', body: '请先登录这句话会影响转化。' });
  });
  it('accepts the WeChat content container but keeps coverage conservative', () => {
    expect(extractMaterial({ ...base, html: '<h1 id="activity-name">测试标题</h1><div id="js_content"><p>正文一。</p><p>正文二。</p></div>' }))
      .toMatchObject({ title: '测试标题', body: '正文一。\n正文二。', coverage: 'partial' });
  });
  it('does not extract navigation as article text', () => {
    expect(extractMaterial({ ...base, html: '<title>网站</title><nav>首页 收藏 登录</nav>' })).not.toHaveProperty('body');
  });
  it('retains link-only inputs', () => {
    expect(extractMaterial({ ...base, url: 'https://example.com' })).toMatchObject({ coverage: 'link_only', missing: ['body'] });
  });
});

describe('access gates inside article containers', () => {
  it.each([
    ['请先登录后查看', 'needs_auth'],
    ['请完成验证码', 'challenge'],
    ['文章已删除', 'unavailable'],
  ])('does not count %s as the article', (message, reason) => {
    const result = extractMaterial({ ...base, html: `<title>某篇笔记</title><article><p>${message}</p></article>` });
    expect(result).toMatchObject({ reason, missing: ['body'] });
    expect(result).not.toHaveProperty('body');
  });
});

describe('structured article text', () => {
  it('preserves table rows and columns including inline cell markup', () => {
    expect(extractMaterial({ ...base, html: '<article><table><tr><th>名称</th><th>数值</th></tr><tr><td><b>甲</b></td><td>12</td></tr><tr><td>乙</td><td>34</td></tr></table></article>' }))
      .toMatchObject({ body: '名称\t数值\n甲\t12\n乙\t34' });
  });
});
