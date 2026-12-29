import { z } from 'zod';

export const platformSchema = z.enum(['xiaohongshu', 'bilibili', 'wechat', 'unknown']);
export type Platform = z.infer<typeof platformSchema>;
export const coverageSchema = z.enum(['link_only', 'metadata_only', 'partial', 'full']);
export type Coverage = z.infer<typeof coverageSchema>;
export const provenanceSchema = z.enum(['remote', 'user_supplied', 'synthetic']);
export type Provenance = z.infer<typeof provenanceSchema>;
export const capabilitySchema = z.enum(['list', 'body', 'incremental', 'deletions']);
export type Capability = z.infer<typeof capabilitySchema>;
export type CapabilityStatus = 'verified' | 'needs_local_action' | 'unverified' | 'unsupported';
export type ShareResult = { kind: 'url'; url: string; platform: Platform }
  | { kind: 'choose'; urls: string[] } | { kind: 'text'; text: string };
export const materialSchema = z.object({
  sampleId: z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/), platform: platformSchema,
  provenance: provenanceSchema, url: z.string().url().max(10000).optional(),
  text: z.string().max(5 * 1024 * 1024).optional(),
  html: z.string().max(5 * 1024 * 1024).optional(),
  subtitle: z.string().max(5 * 1024 * 1024).optional(),
}).strict();
export type Material = z.infer<typeof materialSchema>;
export type Extracted = { sampleId: string; platform: Platform; provenance: Provenance;
  coverage: Coverage; title?: string; body?: string; missing: string[];
  reason?: 'needs_auth' | 'challenge' | 'unavailable' | 'unsupported_format';
  locators: Array<{ start: number; end: number; timeMs?: number }> };
export const entrySchema = z.object({ id: z.string().min(1).max(200), folderId: z.string().min(1).max(200),
  title: z.string().optional(), publishedAt: z.string().optional() }).strict();
export type SavedEntry = z.infer<typeof entrySchema>;
export const pageSchema = z.object({ entries: z.array(entrySchema).max(10000), nextCursor: z.string().min(1).max(1000).nullable() }).strict();
export type CollectionPage = z.infer<typeof pageSchema>;
export type Snapshot = { entries: SavedEntry[]; complete: boolean; stoppedReason?: string };
export const observationSchema = z.object({
  sampleId: z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/), platform: platformSchema, provenance: provenanceSchema,
  route: z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/), capability: capabilitySchema,
  passed: z.boolean(), coverage: coverageSchema, elapsedMs: z.number().nonnegative().finite(),
  reason: z.string().max(500).optional(), evidenceId: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/),
  checkedAt: z.string().datetime(), reviewed: z.boolean().default(false),
  operation: z.enum(['automatic', 'local_action']).default('local_action'),
}).strict();
export type ProbeObservation = z.infer<typeof observationSchema>;
export type RouteEvidence = { platform: Platform; route: string; capability: Capability;
  status: CapabilityStatus; evidenceIds: string[]; samples: number; failures: number };
export type EvidenceReport = { observations: ProbeObservation[]; routes: RouteEvidence[];
  platforms: Array<{ platform: Platform; realSampleCount: number; sampleTargetMet: boolean;
    capabilities: Record<Capability, CapabilityStatus> }> };
