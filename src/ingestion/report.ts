import { observationSchema, type ProbeObservation, type EvidenceReport, type RouteEvidence, type Capability, type CapabilityStatus, type Platform } from './contracts.js';
const platforms: Platform[] = ['xiaohongshu', 'bilibili', 'wechat'];
const capabilities: Capability[] = ['list', 'body', 'incremental', 'deletions'];
const publicReasons = new Set(['needs_auth', 'challenge', 'unavailable', 'unsupported_format', 'blocked_address', 'too_large', 'timeout', 'redirect_limit', 'http_error', 'network_disabled', 'permission_missing', 'choose_url', 'page_error', 'invalid_page', 'cursor_loop', 'page_limit', 'missing_body']);

export function buildReport(input: ProbeObservation[]): EvidenceReport {
  const observations = input.map(item => {
    const parsed = observationSchema.parse(item);
    return { ...parsed, reason: parsed.reason ? publicReasons.has(parsed.reason) ? parsed.reason : 'details_redacted' : undefined };
  });
  const groups = new Map<string, ProbeObservation[]>();
  for (const observation of observations) {
    const key = JSON.stringify([observation.platform, observation.route, observation.capability]);
    groups.set(key, [...(groups.get(key) ?? []), observation]);
  }
  const routes: RouteEvidence[] = [...groups.values()].map(group => {
    const first = group[0]!;
    const real = group.filter(item => item.provenance !== 'synthetic');
    const samples = new Set(real.map(item => item.sampleId)).size;
    const failures = real.filter(item => !item.passed).length;
    let status: CapabilityStatus = 'unverified';
    const sufficient = samples >= 10 && failures === 0 && real.every(item => item.reviewed && (item.capability !== 'body' || item.coverage === 'full'));
    if (sufficient) status = real.some(item => item.operation === 'local_action' || item.provenance === 'user_supplied') ? 'needs_local_action' : 'verified';
    return { platform: first.platform, route: first.route, capability: first.capability, status, samples, failures,
      evidenceIds: [...new Set(real.map(item => item.evidenceId))] };
  });
  return { observations, routes, platforms: platforms.map(platform => {
    const realSampleCount = new Set(observations.filter(item => item.platform === platform && item.provenance !== 'synthetic').map(item => item.sampleId)).size;
    const statuses = Object.fromEntries(capabilities.map(capability => {
      const candidates = routes.filter(route => route.platform === platform && route.capability === capability);
      const status: CapabilityStatus = candidates.some(route => route.status === 'verified') ? 'verified'
        : candidates.some(route => route.status === 'needs_local_action') ? 'needs_local_action' : 'unverified';
      return [capability, status];
    })) as Record<Capability, CapabilityStatus>;
    return { platform, realSampleCount, sampleTargetMet: realSampleCount >= 10, capabilities: statuses };
  }) };
}
