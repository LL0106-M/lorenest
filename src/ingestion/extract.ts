import { parse, type DefaultTreeAdapterMap } from 'parse5';
import { materialSchema, type Material, type Extracted } from './contracts.js';
type Node = DefaultTreeAdapterMap['node'];
type Element = DefaultTreeAdapterMap['element'];
const excluded = new Set(['script', 'style', 'noscript', 'iframe', 'object', 'embed', 'template', 'nav']);
const blocks = new Set(['p', 'div', 'section', 'article', 'li', 'h1', 'h2', 'h3', 'blockquote', 'br', 'table', 'tr']);
function element(node: Node): node is Element { return 'tagName' in node; }
function attribute(node: Node, name: string): string | undefined {
  return element(node) ? node.attrs.find(a => a.name === name)?.value : undefined;
}
function walk(root: Node): Node[] {
  const out: Node[] = []; const pending: Node[] = [root];
  while (pending.length) {
    const node = pending.pop()!;
    if (element(node) && (excluded.has(node.tagName) || attribute(node, 'hidden') !== undefined || attribute(node, 'aria-hidden') === 'true')) continue;
    out.push(node);
    if ('childNodes' in node) for (let i = node.childNodes.length - 1; i >= 0; i--) pending.push(node.childNodes[i]!);
  }
  return out;
}
function plain(root: Node): string {
  return walk(root).map(node => node.nodeName === '#text' && 'value' in node ? node.value : element(node) && blocks.has(node.tagName) ? '\n' : element(node) && (node.tagName === 'td' || node.tagName === 'th') ? '\t' : '')
    .join('').replace(/[ \u00a0]+/g, ' ').split(/\r?\n/).map(line => line.trim()).filter(Boolean).join('\n').trim();
}
function locations(body: string): Extracted['locators'] {
  const result: Extracted['locators'] = []; let start = 0;
  for (const line of body.split('\n')) { if (line) result.push({ start, end: start + line.length }); start += line.length + 1; }
  return result;
}
const truncated = /展开全文|查看剩余|内容已截断|read more|show more/i;

function accessGate(text: string): Extracted['reason'] | undefined {
  const value = text.trim().replace(/[。！!．.]$/, '');
  if (/^(?:请)?(?:完成|输入)?(?:验证码|安全验证)(?:后继续)?$|^captcha$|^verify you are human$/i.test(value)) return 'challenge';
  if (/^(?:请)?(?:先)?登录(?:后)?(?:查看|继续)?$|^sign in to continue$/i.test(value)) return 'needs_auth';
  if (/^(?:文章已删除|内容不存在|页面不存在|page not found)$/i.test(value)) return 'unavailable';
  return undefined;
}

export function extractMaterial(input: Material): Extracted {
  const material = materialSchema.parse(input);
  const result: Extracted = { sampleId: material.sampleId, platform: material.platform, provenance: material.provenance, coverage: 'link_only', missing: ['body'], locators: [] };
  if (material.subtitle !== undefined) {
    const text: string[] = []; const locators: Extracted['locators'] = []; let offset = 0;
    const timestamp = /^(?:(\d{2,}):)?([0-5]\d):([0-5]\d)[,.](\d{3})\s+-->\s+(?:(\d{2,}):)?([0-5]\d):([0-5]\d)[,.](\d{3})(?:\s.*)?$/;
    for (const block of material.subtitle.replace(/\r/g, '').split(/\n\s*\n/)) {
      const lines = block.trim().split('\n'); const index = lines.findIndex(line => timestamp.test(line));
      if (index < 0) continue;
      const match = lines[index]!.match(timestamp)!;
      const timeMs = ((Number(match[1] ?? 0) * 60 + Number(match[2])) * 60 + Number(match[3])) * 1000 + Number(match[4]);
      const endMs = ((Number(match[5] ?? 0) * 60 + Number(match[6])) * 60 + Number(match[7])) * 1000 + Number(match[8]);
      const line = plain(parse(`<article>${lines.slice(index + 1).join('\n')}</article>`));
      if (!line || endMs < timeMs) continue;
      text.push(line); locators.push({ start: offset, end: offset + line.length, timeMs }); offset += line.length + 1;
    }
    if (!text.length) return { ...result, reason: 'unsupported_format' };
    return { ...result, coverage: 'partial', body: text.join('\n'), missing: ['video_coverage_unverified'], locators };
  }
  if (material.text?.trim()) {
    const body = material.text.trim().replace(/\r\n/g, '\n');
    const gate = accessGate(body);
    if (gate) return { ...result, reason: gate };
    const missing: string[] = [];
    if (truncated.test(body)) missing.push('truncated');
    if (material.provenance === 'remote') missing.push('coverage_unverified');
    return { ...result, body, coverage: missing.length ? 'partial' : 'full', missing, locators: locations(body) };
  }
  if (!material.html) return result;
  const document = parse(material.html); const nodes = walk(document);
  const titleNode = nodes.find(n => attribute(n, 'id') === 'activity-name') ?? nodes.find(n => element(n) && n.tagName === 'title');
  const title = titleNode ? plain(titleNode) : '';
  if (title) { result.title = title; result.coverage = 'metadata_only'; }
  const article = nodes.find(n => attribute(n, 'id') === 'js_content') ?? nodes.find(n => element(n) && n.tagName === 'article');
  const body = article ? plain(article) : '';
  const bodyGate = accessGate(body);
  if (bodyGate) return { ...result, reason: bodyGate };
  const gate = title + (!body ? '\n' + plain(document) : '');
  if (/验证码|安全验证|captcha|verify you are human/i.test(gate)) return { ...result, reason: 'challenge' };
  if (/请先登录|登录后查看|^登录\s*$|sign in to continue/i.test(gate.trim())) return { ...result, reason: 'needs_auth' };
  if (/文章已删除|内容不存在|页面不存在|page not found/i.test(gate)) return { ...result, reason: 'unavailable' };
  if (!body) return result;
  const missing: string[] = [];
  if (walk(article!).some(n => element(n) && n.tagName === 'img')) missing.push('images');
  if (truncated.test(body)) missing.push('truncated');
  missing.push('coverage_unverified');
  return { ...result, body, coverage: 'partial', missing, locators: locations(body) };
}
