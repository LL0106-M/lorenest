import { execFileSync } from 'node:child_process';
import { readFileSync, mkdirSync, mkdtempSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const base = path.resolve('.local/ingestion');
mkdirSync(base, { recursive: true });
function setup() {
  const directory = mkdtempSync(path.join(base, 'test-'));
  const input = path.join(directory, 'input.json');
  writeFileSync(input, JSON.stringify({ samples: [{ sampleId: 's-1', platform: 'wechat', provenance: 'synthetic', text: '仅本机正文 SECRET' }] }));
  return { input, output: path.join(directory, 'result') };
}
function cli(input: string, output: string) {
  return execFileSync(process.execPath, ['--import', 'tsx', 'scripts/probe-ingestion.ts', '--input', input, '--output', output], { encoding: 'utf8', timeout: 10000, stdio: ['ignore', 'pipe', 'pipe'] });
}
describe('probe CLI', () => {
  it('writes a usable private result and a redacted report', () => {
    const { input, output } = setup();
    expect(cli(input, output)).toContain('report.md');
    const report = readFileSync(path.join(output, 'report.json'), 'utf8');
    expect(report).not.toContain('SECRET');
    expect(JSON.parse(report).platforms.find((p: any) => p.platform === 'wechat').realSampleCount).toBe(0);
    expect(readFileSync(path.join(output, 'materials.private.json'), 'utf8')).toContain('SECRET');
    expect(readFileSync(path.join(output, 'report.md'), 'utf8')).toContain('待验证');
  });
  it('rejects output paths outside the private workspace without writing there', () => {
    const { input } = setup(); const output = path.resolve(`escape-${Date.now()}`);
    expect(() => cli(input, output)).toThrow();
    expect(existsSync(output)).toBe(false);
  });
  it('does not overwrite a previous run', () => {
    const { input, output } = setup();
    cli(input, output);
    const before = readFileSync(path.join(output, 'report.json'), 'utf8');
    expect(() => cli(input, output)).toThrow();
    expect(readFileSync(path.join(output, 'report.json'), 'utf8')).toBe(before);
  });
});
