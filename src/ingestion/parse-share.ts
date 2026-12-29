import { z } from 'zod';
import type { Platform, ShareResult } from './contracts.js';

export function identifyPlatform(url: URL): Platform {
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  const within = (domain: string) => host === domain || host.endsWith(`.${domain}`);
  if (within('xiaohongshu.com') || within('xhslink.com')) return 'xiaohongshu';
  if (within('bilibili.com') || within('b23.tv')) return 'bilibili';
  if (host === 'mp.weixin.qq.com') return 'wechat';
  return 'unknown';
}

export function parseShare(input: string): ShareResult {
  const text = z.string().trim().min(1).max(100000).parse(input);
  const candidates = text.match(/https?:\/\/[^\s<>"'，。！？；、“”]+/giu) ?? [];
  const urls: string[] = [];
  for (let candidate of candidates) {
    candidate = candidate.replace(/[.,!?;:，。！？；：、）】》]+$/u, '');
    while (candidate.endsWith(')') && (candidate.match(/\)/g)?.length ?? 0) > (candidate.match(/\(/g)?.length ?? 0)) {
      candidate = candidate.slice(0, -1);
    }
    let url: URL;
    try { url = new URL(candidate); } catch { continue; }
    if (url.username || url.password) throw new Error('URL credentials are not allowed');
    if (!urls.includes(url.href)) urls.push(url.href);
  }
  if (!urls.length) return { kind: 'text', text };
  if (urls.length > 1) return { kind: 'choose', urls };
  const url = urls[0]!;
  return { kind: 'url', url, platform: identifyPlatform(new URL(url)) };
}
