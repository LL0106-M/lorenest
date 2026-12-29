import { describe, expect, it } from 'vitest';
import { buildReport } from '../../src/ingestion/report.js';
import type { ProbeObservation } from '../../src/ingestion/contracts.js';
function observation(index: number, overrides: Partial<ProbeObservation> = {}): ProbeObservation {
  return { sampleId: `sample-${index}`, platform: 'wechat', provenance: 'remote', route: 'public-page', capability: 'body',
    passed: true, coverage: 'full', elapsedMs: 50, evidenceId: `e-${index}`, checkedAt: '2026-12-29T00:00:00Z',
    reviewed: true, operation: 'automatic', ...overrides };
}
describe('buildReport', () => {
  it('never counts synthetic results as platform evidence', () => {
    const report = buildReport(Array.from({ length: 30 }, (_, i) => observation(i, { provenance: 'synthetic' })));
    expect(report.platforms.find((p: any) => p.platform === 'wechat')).toMatchObject({ realSampleCount: 0, sampleTargetMet: false, capabilities: { body: 'unverified' } });
  });
  it('keeps nine unique real samples below the coverage target', () => {
    const report = buildReport(Array.from({ length: 9 }, (_, i) => observation(i)));
    expect(report.platforms.find((p: any) => p.platform === 'wechat')).toMatchObject({ realSampleCount: 9, sampleTargetMet: false, capabilities: { body: 'unverified' } });
  });
  it('does not count repeat observations as unique samples', () => {
    const report = buildReport(Array.from({ length: 10 }, () => observation(1)));
    expect(report.platforms.find((p: any) => p.platform === 'wechat')!.realSampleCount).toBe(1);
  });
  it('verifies only the tested route and capability', () => {
    const report = buildReport(Array.from({ length: 10 }, (_, i) => observation(i)));
    expect(report.platforms.find((p: any) => p.platform === 'wechat')).toMatchObject({ sampleTargetMet: true,
      capabilities: { body: 'verified', list: 'unverified', incremental: 'unverified', deletions: 'unverified' } });
    expect(report.routes[0]).toMatchObject({ route: 'public-page', status: 'verified', samples: 10 });
  });
  it('keeps manual collection distinct from automatic sync', () => {
    const report = buildReport(Array.from({ length: 10 }, (_, i) => observation(i, { operation: 'local_action', capability: 'list', provenance: 'user_supplied' })));
    expect(report.platforms.find((p: any) => p.platform === 'wechat')!.capabilities.list).toBe('needs_local_action');
  });
  it('cannot promote supplied materials to an automatic platform connection', () => {
    const report = buildReport(Array.from({ length: 10 }, (_, i) => observation(i, { provenance: 'user_supplied' })));
    expect(report.routes[0]!.status).toBe('needs_local_action');
  });
  it('does not verify an unreviewed extraction', () => {
    const report = buildReport(Array.from({ length: 10 }, (_, i) => observation(i, { reviewed: false })));
    expect(report.routes[0]!.status).toBe('unverified');
  });
  it('keeps partial bodies unverified even when text extraction succeeded', () => {
    expect(buildReport(Array.from({ length: 10 }, (_, i) => observation(i, { coverage: 'partial' }))).routes[0]!.status).toBe('unverified');
  });
  it('reports mixed failures without claiming the route reliable', () => {
    expect(buildReport([...Array.from({ length: 10 }, (_, i) => observation(i)), observation(11, { passed: false })]).routes[0])
      .toMatchObject({ status: 'unverified', failures: 1 });
  });
  it('keeps absent platforms and unsupported assumptions unverified', () => {
    expect(buildReport([]).platforms).toHaveLength(3);
    expect(buildReport([]).platforms.every((p: any) => Object.values(p.capabilities).every(v => v === 'unverified'))).toBe(true);
  });
  it('removes secrets from error explanations in shareable reports', () => {
    const report = buildReport([observation(0, { passed: false, reason: 'failed https://example.com/?token=secret private body' })]);
    expect(JSON.stringify(report)).not.toMatch(/secret|private body|https:/);
  });
  it('rejects URL-bearing route labels', () => {
    expect(() => buildReport([observation(1, { route: 'https://example.com/?secret=1' })])).toThrow();
  });
});
