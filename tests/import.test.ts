import {describe,it,expect} from 'vitest';
import {parsePage,parseFeed,parseFile,importLink,coverRef} from '../src/import/service.js';
describe('unified import',()=>{
 it('extracts article metadata and resolves cover',()=>{const a=parsePage('<html><head><title>Blog</title><meta property="og:image" content="/cover.jpg"></head><body><article><h1>Blog</h1><p>'+ 'Article content. '.repeat(50)+'</p></article></body></html>','https://example.org/post');expect(a.title).toBe('Blog');expect(a.cover).toBe('https://example.org/cover.jpg');expect(a.body).toContain('Article content.');});
 it('keeps login gates out of knowledge',()=>{const a=parsePage('<title>安全验证</title><article>请完成验证码</article>','https://example.org/');expect(a.body).toBe('');expect(a.status).toBe('needs_input');});
 it('rejects dangerous covers',()=>expect(parsePage('<meta property="og:image" content="javascript:alert(1)">','https://example.org').cover).toBe(''));
 it('parses RSS excerpts without claiming full body',()=>{const a=parseFeed('<rss><channel><title>Feed</title><item><title>Hello</title><link>https://example.org/a</link><description><![CDATA[<p>excerpt</p>]]></description></item></channel></rss>','https://example.org/feed');expect(a.entries[0]!.body).toBe('excerpt');expect(a.entries[0]!.coverage).toBe('excerpt');});
 it('parses Atom relative links',()=>{const a=parseFeed('<feed xmlns="http://www.w3.org/2005/Atom"><title>A</title><entry><title>B</title><link href="/b"/><content>Body</content></entry></feed>','https://example.org/feed');expect(a.entries[0]!.url).toBe('https://example.org/b');});
 it('rejects DTD and invalid feeds',()=>{expect(()=>parseFeed('<!DOCTYPE rss [<!ENTITY x SYSTEM "file:///etc/passwd">]><rss/>','https://example.org')).toThrow();expect(()=>parseFeed('<html>not feed</html>','https://example.org')).toThrow();});
 it('imports bookmark HTML',async()=>{const a=await parseFile('bookmarks.html','<!DOCTYPE NETSCAPE-Bookmark-file-1><DL><DT><A HREF="https://example.org/a">Saved</A></DL>');expect(a.entries[0]!.title).toBe('Saved');expect(a.entries[0]!.body).toBe('');});
 it('imports markdown without executing HTML',async()=>{const a=await parseFile('note.md','# Note\nMy own idea');expect(a.entries[0]!.body).toContain('My own idea');expect(a.entries[0]!.provenance).toBe('file');});
 it('retains link on blocked fetch',async()=>{const a=await importLink('https://example.org',async()=>({ok:false,reason:'blocked_address'}));expect(a.status).toBe('needs_input');expect(a.body).toBe('');});
});

describe('file and metadata boundaries',()=>{
 it('handles OPML without fetching content',async()=>{const r=await parseFile('sources.opml','<opml><body><outline text="Blog" xmlUrl="https://example.org/feed"/></body></opml>');expect(r.entries[0]!.provenance).toBe('subscription');});
 it('removes executable HTML from source text',async()=>{const r=await parseFile('a.html','<article><p>Keep this text.</p><script>steal()</script><iframe src="http://localhost/"></iframe></article>');expect(r.entries[0]!.body).toContain('Keep this');expect(r.entries[0]!.body).not.toContain('steal');});
 it('deduplicates file identity by contents',async()=>{const a=await parseFile('a.md','Identical');const b=await parseFile('b.md','Identical');expect(a.entries[0]!.url).toBe(b.entries[0]!.url);});
 it('rejects unrelated JSON and too-long documents',async()=>{await expect(parseFile('a.json','{"body":"x"}')).rejects.toThrow();await expect(parseFile('a.md','x'.repeat(100001))).rejects.toThrow();});
 it('imports reviewed clip content but rejects script URLs',async()=>{const r=await parseFile('clip.json',JSON.stringify({format:'shizhi-clip-v1',url:'https://example.org',body:'Clipped body',cover:'javascript:alert(1)'}));expect(r.entries[0]!.cover).toBe('');expect(r.entries[0]!.coverage).toBe('clipped');});
 it('extracts PDF text layer',async()=>{const stream='BT /F1 12 Tf 72 720 Td (Hello PDF) Tj ET';const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`];let pdf='%PDF-1.4\n';const offsets=[0];objects.forEach((o,i)=>{offsets.push(pdf.length);pdf+=`${i+1} 0 obj\n${o}\nendobj\n`;});const start=pdf.length;pdf+='xref\n0 6\n0000000000 65535 f \n'+offsets.slice(1).map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`;const r=await parseFile('text.pdf',Buffer.from(pdf).toString('base64'));expect(r.entries[0]!.body).toContain('Hello PDF');});
});

describe('embedded cover import',()=>{
 it('preserves a raster cover in saved HTML and rejects SVG',()=>{const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aXioAAAAASUVORK5CYII=';expect(coverRef(png,'https://example.org')).toBe(png);expect(coverRef('data:image/svg+xml;base64,PHN2Zz4=','https://example.org')).toBe('');expect(parsePage('<article><img src="'+png+'"><p>My saved article</p></article>','https://example.org').cover).toBe(png);});
});

describe('content quality boundaries',()=>{
 it('does not treat captcha research as a challenge',()=>{const r=parsePage('<title>验证码识别研究</title><article><p>'+ '本文研究验证码与安全验证的设计。'.repeat(40)+'</p></article>','https://example.org/research');expect(r.status).toBe('ready');});
 it('does not treat video recommendation text as subtitles',()=>{const r=parsePage('<title>Example video</title><meta property="og:image" content="https://example.org/cover.jpg"><main>'+ 'Recommended videos '.repeat(100)+'</main>','https://www.bilibili.com/video/BV123456/');expect(r.body).toBe('');expect(r.coverage).toBe('metadata_only');});
});
