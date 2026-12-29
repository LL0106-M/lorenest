import { describe, expect, it } from 'vitest';
import { parseShare } from '../../src/ingestion/parse-share.js';

describe('parseShare', () => {
  it('removes Chinese prose punctuation without losing access parameters', () => {
    expect(parseShare('推荐 https://mp.weixin.qq.com/s?__biz=abc&mid=1&sn=keep。'))
      .toEqual({ kind: 'url', url: 'https://mp.weixin.qq.com/s?__biz=abc&mid=1&sn=keep', platform: 'wechat' });
  });
  it('asks to choose when different URLs occur', () => {
    expect(parseShare('https://b23.tv/abc https://xhslink.com/def'))
      .toEqual({ kind: 'choose', urls: ['https://b23.tv/abc', 'https://xhslink.com/def'] });
  });
  it('deduplicates identical URLs in a share message', () => {
    expect(parseShare('https://b23.tv/abc https://b23.tv/abc')).toMatchObject({ kind: 'url', platform: 'bilibili' });
  });
  it('retains personal text instead of inventing a URL', () => {
    expect(parseShare('  我的学习笔记  ')).toEqual({ kind: 'text', text: '我的学习笔记' });
  });
  it.each([
    ['https://bilibili.com.evil.example/x', 'unknown'],
    ['https://www.bilibili.com/video/BV123', 'bilibili'],
    ['https://www.xiaohongshu.com/explore/123?xsec_token=keep', 'xiaohongshu'],
    ['http://xhslink.com/a/123', 'xiaohongshu'],
    ['https://weixin.qq.com/s', 'unknown'],
  ])('identifies %s by hostname', (url, platform) => {
    expect(parseShare(url)).toMatchObject({ kind: 'url', platform, url });
  });
  it('rejects URL credentials rather than making them an import target', () => {
    expect(() => parseShare('https://user:secret@b23.tv/x')).toThrow();
  });
  it('preserves a balanced parenthesis belonging to a URL', () => {
    expect(parseShare('(https://example.com/a(b))')).toMatchObject({ url: 'https://example.com/a(b)' });
  });
  it('rejects empty or oversized input', () => {
    expect(() => parseShare(' ')).toThrow();
    expect(() => parseShare('a'.repeat(100001))).toThrow();
  });
});
