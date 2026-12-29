import { z } from 'zod';
import { materialSchema, pageSchema, entrySchema, observationSchema, type Material, type Extracted, type ProbeObservation, type Snapshot } from './contracts.js';
import { parseShare, identifyPlatform } from './parse-share.js';
import { safeFetch, type FetchResult } from './safe-fetch.js';
import { extractMaterial } from './extract.js';
import { collectPages, diffSnapshot } from './reconcile.js';
import { buildReport } from './report.js';

const snapshotSchema = z.object({ entries: z.array(entrySchema), complete: z.boolean(), stoppedReason: z.string().optional() }).strict();
const sampleSchema = materialSchema.extend({
  shareText: z.string().max(100000).optional(), allowedToFetch: z.boolean().default(false),
  pages: z.array(pageSchema).max(1000).optional(), previous: snapshotSchema.optional(),
}).superRefine((item, context) => {
  if (item.provenance === 'remote' && [item.text, item.html, item.subtitle, item.pages].some(value => value !== undefined)) {
    context.addIssue({ code: 'custom', message: 'remote samples cannot contain supplied content' });
  }
});
const batchSchema = z.object({ samples: z.array(sampleSchema).max(1000), observations: z.array(observationSchema).max(10000).default([]) }).strict();
export type ProbeOptions = { allowNetwork: boolean; fetch?: (url: string) => Promise<FetchResult> };

export async function runProbe(input: unknown, options: ProbeOptions) {
  const batch = batchSchema.parse(input);
  if (new Set(batch.samples.map(item => item.sampleId)).size !== batch.samples.length) throw new Error('duplicate sampleId');
  const observations: ProbeObservation[] = [...batch.observations];
  const materials: Extracted[] = [];
  const sources: Array<{ sampleId: string; originalUrl: string; finalUrl?: string }> = [];
  const skipped: Array<{ sampleId: string; reason: string }> = [];
  const collections: Array<{ sampleId: string; snapshot: Snapshot; changes?: ReturnType<typeof diffSnapshot> }> = [];
  for (const sample of batch.samples) {
    const start = performance.now();
    const material: Material = { sampleId: sample.sampleId, platform: sample.platform, provenance: sample.provenance,
      url: sample.url, text: sample.text, html: sample.html, subtitle: sample.subtitle };
    const observe = (capability: ProbeObservation['capability'], route: string, passed: boolean, coverage: ProbeObservation['coverage'], reason?: string) => {
      observations.push({ sampleId: sample.sampleId, platform: material.platform, provenance: sample.provenance, route, capability, passed, coverage,
        elapsedMs: Math.max(0, performance.now() - start), reason, evidenceId: `${sample.sampleId}-${capability}`, checkedAt: new Date().toISOString(),
        reviewed: false, operation: sample.provenance === 'remote' ? 'automatic' : 'local_action' });
    };
    if (sample.pages) {
      let index = 0;
      const snapshot = await collectPages(async () => {
        const page = sample.pages![index++]; if (!page) throw new Error('incomplete supplied pages'); return page;
      }, 1000);
      const changes = sample.previous ? diffSnapshot(sample.previous, snapshot) : undefined;
      collections.push({ sampleId: sample.sampleId, snapshot, changes });
      observe('list', 'supplied-collection-pages', snapshot.complete, 'metadata_only', snapshot.stoppedReason);
      // A supplied pair can test diff logic, but does not demonstrate live incremental synchronization.
      continue;
    }
    if (sample.shareText) {
      const share = parseShare(sample.shareText);
      if (share.kind === 'choose') { skipped.push({ sampleId: sample.sampleId, reason: 'choose_url' }); continue; }
      if (share.kind === 'url') {
        if (material.url && material.url !== share.url) { skipped.push({ sampleId: sample.sampleId, reason: 'choose_url' }); continue; }
        material.url = share.url;
      } else if (sample.provenance !== 'remote' && !material.text) material.text = share.text;
    }
    if (material.url) {
      const platform = identifyPlatform(new URL(material.url));
      if (material.platform !== 'unknown' && platform !== material.platform) { skipped.push({ sampleId: sample.sampleId, reason: 'platform_mismatch' }); continue; }
      material.platform = platform;
      sources.push({ sampleId: sample.sampleId, originalUrl: material.url });
    }
    if (sample.provenance === 'remote') {
      if (!options.allowNetwork) { skipped.push({ sampleId: sample.sampleId, reason: 'network_disabled' }); continue; }
      if (!sample.allowedToFetch) { skipped.push({ sampleId: sample.sampleId, reason: 'permission_missing' }); continue; }
      if (!material.url) { skipped.push({ sampleId: sample.sampleId, reason: 'missing_url' }); continue; }
      const result = await (options.fetch ?? safeFetch)(material.url);
      if (!result.ok) { observe('body', 'public-page', false, 'link_only', result.reason); continue; }
      const source = sources.find(item => item.sampleId === sample.sampleId)!;
      source.finalUrl = result.finalUrl;
      const finalPlatform = identifyPlatform(new URL(result.finalUrl));
      if (finalPlatform === 'unknown' || finalPlatform !== material.platform) {
        skipped.push({ sampleId: sample.sampleId, reason: 'source_changed' }); continue;
      }
      const mime = result.contentType.split(';')[0]!.trim().toLowerCase();
      if (mime === 'text/html' || mime === 'application/xhtml+xml') material.html = result.body;
      else if (mime === 'text/plain') material.text = result.body;
      else { observe('body', 'public-page', false, 'link_only', 'unsupported_format'); continue; }
    }
    const extracted = extractMaterial(material);
    materials.push(extracted);
    observe('body', sample.provenance === 'remote' ? 'public-page' : 'supplied-material', Boolean(extracted.body), extracted.coverage, extracted.reason ?? (extracted.body ? undefined : 'missing_body'));
  }
  const current = observations.slice(batch.observations.length);
  const summary = {
    linksRecorded: sources.length,
    partialBodies: materials.filter(item => item.coverage === 'partial' && item.body).length,
    fullBodies: materials.filter(item => item.coverage === 'full' && item.body).length,
    bodyFailures: current.filter(item => item.capability === 'body' && !item.passed).length,
    skipped: skipped.length,
  };
  return { report: buildReport(observations), materials, collections, skipped, sources, summary };
}
