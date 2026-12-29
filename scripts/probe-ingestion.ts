import { readFile, writeFile, mkdir, lstat, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { runProbe } from '../src/ingestion/probe.js';

const project = fileURLToPath(new URL('../', import.meta.url));
const root = path.resolve(project, '.local/ingestion');
function within(parent: string, child: string): boolean {
  const relative = path.relative(parent, child);
  return relative !== '' && !relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative);
}
async function prepareOutput(directory: string): Promise<void> {
  if (!within(root, directory)) throw new Error('output_outside_private_directory');
  // Do not follow junctions or symlinks anywhere below the project directory.
  let current = project;
  for (const segment of path.relative(project, path.dirname(directory)).split(path.sep)) {
    current = path.join(current, segment);
    try {
      const info = await lstat(current);
      if (info.isSymbolicLink() || !info.isDirectory()) throw new Error('output_unsafe_path');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      await mkdir(current);
    }
  }
  const resolvedParent = await realpath(path.dirname(directory));
  const resolvedProject = await realpath(project);
  if (!within(resolvedProject, resolvedParent)) throw new Error('output_unsafe_path');
  try { await mkdir(directory); } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new Error('output_exists');
    throw error;
  }
}
async function main() {
  const { values } = parseArgs({ options: {
    input: { type: 'string' }, output: { type: 'string' }, 'allow-network': { type: 'boolean', default: false }, help: { type: 'boolean', default: false },
  }, strict: true, allowPositionals: false });
  if (values.help) {
    console.log('npm run probe -- --input samples.json --output .local/ingestion/run-name [--allow-network]\n默认离线；远程样本还需 allowedToFetch=true。输出目录必须是新目录。');
    return;
  }
  if (!values.input || !values.output) throw new Error('input_and_output_required');
  const inputPath = path.resolve(values.input);
  if ((await stat(inputPath)).size > 25 * 1024 * 1024) throw new Error('input_too_large');
  const input: unknown = JSON.parse((await readFile(inputPath, 'utf8')).replace(/^\uFEFF/, ''));
  const directory = path.resolve(values.output);
  await prepareOutput(directory);
  const result = await runProbe(input, { allowNetwork: values['allow-network'] });
  const write = (name: string, value: unknown) => writeFile(path.join(directory, name), JSON.stringify(value, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  await write('report.json', { ...result.report, summary: result.summary });
  await write('materials.private.json', { materials: result.materials, collections: result.collections, sources: result.sources });
  await write('skipped.json', result.skipped);
  const names: Record<string, string> = { xiaohongshu: '小红书', bilibili: '哔哩哔哩', wechat: '微信公众号' };
  const statuses: Record<string, string> = { verified: '已验证（限下列路径）', needs_local_action: '需本机操作', unverified: '待验证', unsupported: '暂不支持' };
  const lines = [
    '# 收藏接入验证报告', '', '合成样本不计入真实验证。样本通过不证明全平台稳定；正文、收藏列表、增量同步分别核验。', '',
    `本次记录链接 ${result.summary.linksRecorded} 条；部分正文 ${result.summary.partialBodies} 条；完整输入正文 ${result.summary.fullBodies} 条；正文失败 ${result.summary.bodyFailures} 条。`, '',
    '| 平台 | 真实唯一样本 | 样本目标 | 正文 | 收藏列表 | 增量 | 删除检测 |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...result.report.platforms.map(p => `| ${names[p.platform]} | ${p.realSampleCount} | ${p.sampleTargetMet ? '已达到 10 个' : '不足 10 个'} | ${statuses[p.capabilities.body]} | ${statuses[p.capabilities.list]} | ${statuses[p.capabilities.incremental]} | ${statuses[p.capabilities.deletions]} |`),
    '', '## 路径证据', '',
    ...result.report.routes.map(r => `- ${r.platform} / ${r.route} / ${r.capability}：${statuses[r.status]}；真实样本 ${r.samples}，失败 ${r.failures}。`),
    '', `跳过 ${result.skipped.length} 个样本；原因见 skipped.json。`, '',
    'materials.private.json 含正文及原始、跳转后的来源链接，只用于本机核对，请勿公开分享。报告中的已验证要求逐样本 reviewed=true，且同一路径至少 10 个真实唯一样本全部通过。',
  ];
  await writeFile(path.join(directory, 'report.md'), lines.join('\n') + '\n', { flag: 'wx', mode: 0o600 });
  console.log(`报告已生成：${path.join(directory, 'report.md')}\n私人材料：materials.private.json（请勿公开）`);
}
main().catch(error => {
  const known = new Set(['output_outside_private_directory', 'output_unsafe_path', 'output_exists', 'input_and_output_required', 'input_too_large', 'duplicate sampleId']);
  const code = error instanceof Error && known.has(error.message) ? error.message : 'invalid_input_or_execution_failed';
  console.error(`验证未完成：${code}。请检查输入格式、输出路径和访问权限；未输出原始内容或凭证。`);
  process.exitCode = 1;
});
