# 三平台收藏接入验证 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** 建立可重复运行的接入验证工具和证据报告，确定小红书、B 站收藏与公众号文章的可支持范围。

**Architecture:** 在当前空项目中建立独立 TypeScript 验证工具，以统一契约处理分享文本、用户提供的材料、经确认可用的远端来源。默认离线运行合成测试，真实验证显式开启；报告明确区分真实结果、模拟结果和缺失样本。通过验证的契约与纯函数可供后续 Web 和 Worker 复用。

**Tech Stack:** Node.js 当前受支持 LTS、TypeScript、Vitest、Zod；使用 npm 锁文件锁定经过检查的稳定依赖。本阶段不引入数据库、Web 框架、模型 API 或云部署。

**Spec:** ../../2026-12-29-mobile-knowledge-product-design.md

## Global Constraints

- 手机优先网页 + PWA 是产品形态，P0 的命令行工具只服务开发验证。
- “自动同步仍是核心能力，必须独立验证，不能用粘贴链接冒充已完成账号关联。”
- “网页版本不要求上传平台 Cookie 或账号密码。”
- “以平台条目 ID 对账，不按帖子发布时间判断新增收藏；旧帖子也可能刚被收藏。”
- “不因一次列表缺失就认定用户取消收藏”。
- “每个平台先覆盖至少 10 个样本”，样本结果不推算为全平台成功率。
- 真实运行只能使用用户主动提供或明确允许访问的样本；不读取本机浏览器凭证。
- 当前目录只有设计文档，未发现项目 AGENTS.md 或既有代码；执行时再次检查环境和上级指令。
- 本计划只详细定义 P0。P1–P3 见末尾覆盖表，后续计划依据 P0 证据细化。
- 若没有 Git 仓库，不自动创建或提交到上级仓库；记录任务结果。存在专用仓库时仅提交本任务文件，不混入用户改动。

## Review Focus

1. 分享文本中存在多个链接和尾随中文标点：要求用户选择，不能静默选错（任务 1）。
2. 短链接重定向到内网或 DNS 地址在连接时变化：实际连接仍必须受限（任务 2）。
3. 页面返回 200 但实际是登录/验证码页：不能当作完整正文（任务 3）。
4. 旧视频刚加入收藏、重复分页或中途停止：不漏新增，不宣称历史完整（任务 4）。
5. 合成测试通过或样本不足：报告不能标成真实平台可用（任务 5、6）。

## 文件与数据约定

```text
package.json / package-lock.json / tsconfig.json / vitest.config.ts
.gitignore
src/ingestion/contracts.ts           输入、完整度、能力与证据类型
src/ingestion/parse-share.ts         分享文本识别和候选链接
src/ingestion/safe-fetch.ts          限制远端访问与重定向
src/ingestion/extract.ts             材料归一化与完整度判定
src/ingestion/reconcile.ts           收藏分页对账，不做账号抓取
src/ingestion/report.ts              证据汇总与脱敏报告
scripts/probe-ingestion.ts           本地执行入口
tests/ingestion/*.test.ts            有明确断言的行为测试
tests/fixtures/ingestion/            合成文本、HTML、分页与字幕
docs/validation/sample-template.json 示例输入（合成）
docs/validation/connector-evidence.md 接口研究和实测证据
docs/validation/ingestion-results.md 脱敏后的验证结论
.local/ingestion/                    用户样本和原始结果，禁止提交
```

契约由任务 1 定义，后续不另起同义类型：

```ts
type Platform = 'xiaohongshu' | 'bilibili' | 'wechat' | 'unknown';
type Coverage = 'link_only' | 'metadata_only' | 'partial' | 'full';
type Provenance = 'remote' | 'user_supplied' | 'synthetic';
type Capability = 'list' | 'body' | 'incremental' | 'deletions';
type CapabilityStatus = 'verified' | 'needs_local_action' | 'unverified' | 'unsupported';
type ShareResult = { kind: 'url'; url: string; platform: Platform }
  | { kind: 'choose'; urls: string[] }
  | { kind: 'text'; text: string };
type Material = { sampleId: string; platform: Platform; provenance: Provenance;
  url?: string; text?: string; html?: string; subtitle?: string };
type Extracted = { sampleId: string; platform: Platform; provenance: Provenance;
  coverage: Coverage; title?: string; body?: string; missing: string[];
  reason?: 'needs_auth' | 'challenge' | 'unavailable' | 'unsupported_format';
  locators: Array<{ start: number; end: number; timeMs?: number }> };
type SavedEntry = { id: string; folderId: string; title?: string; publishedAt?: string };
type CollectionPage = { entries: SavedEntry[]; nextCursor: string | null };
type Snapshot = { entries: SavedEntry[]; complete: boolean; stoppedReason?: string };
type ProbeObservation = { sampleId: string; platform: Platform; provenance: Provenance;
  route: string; capability: Capability; passed: boolean; coverage: Coverage;
  elapsedMs: number; reason?: string; evidenceId: string; checkedAt: string };
type EvidenceReport = { observations: ProbeObservation[];
  platforms: Array<{ platform: Platform; realSampleCount: number; sampleTargetMet: boolean;
    capabilities: Record<Capability, CapabilityStatus> }> };
```

“用户补充内容”映射到 provenance=user_supplied，完整度独立记录，避免误以为用户上传必然完整。报告中的 verified 只限具体已验证 route/条件，不泛化到整个平台。

## Task 1：分享输入与可执行测试基线

**Files:** 创建 package.json、锁文件、tsconfig.json、vitest.config.ts、.gitignore、src/ingestion/contracts.ts、src/ingestion/parse-share.ts、tests/ingestion/parse-share.test.ts。

**Interfaces:** 产出上述类型及 `parseShare(input: string): ShareResult`。不访问网络，不读取剪贴板。

- [x] 建立 TypeScript/Vitest 测试基线，脚本为 `test`、`typecheck`、`probe`；忽略 .local、.env、node_modules，保留无秘密的 .env.example（如确有配置）。
- [x] 编写失败测试：一个微信链接尾随“。”得到无尾随标点的 URL；两个不同链接得到 kind=choose；纯中文笔记得到 kind=text；`bilibili.com.evil.example` 识别为 unknown；必要查询参数保持原样。
- [x] 运行 `npm test -- tests/ingestion/parse-share.test.ts`，确认失败来自缺失实现。
- [x] 实现 `parseShare` 和 Zod 输入边界；只按准确域名与子域规则识别平台。文件上传流程暂不实现。
- [x] 重跑该测试及 `npm run typecheck`，预期全部通过；记录或提交本任务文件。

## Task 2：安全、可诊断的页面获取

**Files:** 创建 src/ingestion/safe-fetch.ts、tests/ingestion/safe-fetch.test.ts。

**Interfaces:** 产出 `safeFetch(url: string, deps?: FetchDeps): Promise<FetchResult>`；FetchDeps 包含可注入 DNS resolver 与底层连接器，测试不依赖公网。FetchResult 为成功的 `{ok:true, finalUrl, status, contentType, body}` 或失败的 `{ok:false, reason}`；reason 为 blocked_address / too_large / timeout / redirect_limit / http_error。

- [x] 编写失败测试：HTTPS→127.0.0.1、IPv6 回环及映射地址均被阻止；公共域名解析到私网被阻止；实际连接不二次解析到未经校验地址；超过 5 次跳转、5 MiB 响应或 15 秒总时限返回对应原因。
- [x] 运行 `npm test -- tests/ingestion/safe-fetch.test.ts`，预期目标行为失败。
- [x] 实现上述限制：每次跳转重新验证，底层连接绑定已验证地址并保留正确 Host/TLS 主机名；禁用自动跳转；支持相对 Location；非 HTML/文本返回类型保留供上层判定。
- [x] 重跑本文件测试与 typecheck，预期通过；记录或提交。

## Task 3：材料提取与降级结果

**Files:** 创建 src/ingestion/extract.ts、tests/ingestion/extract.test.ts、tests/fixtures/ingestion/ 下的合成 HTML、正文与字幕。

**Interfaces:** 消费 Material；产出 `extractMaterial(material: Material): Extracted`。处理用户正文、字幕及页面中可验证正文区域，不调用模型，不假装支持未经验证的实际页面结构。

- [x] 编写失败测试：仅标题→metadata_only 且 body 缺失；登录页→needs_auth；验证码页→challenge；脚本与事件属性不能进入可显示结果；存在截断标记→partial；用户字幕保留时间定位与 user_supplied 来源。
- [x] 运行 `npm test -- tests/ingestion/extract.test.ts`，预期目标断言失败。
- [x] 实现材料归一化和提取；无法证明正文完整时采用 partial；图片正文尚未 OCR 时记录 missing=images，不把标题当全文。测试中的平台 HTML 是合成材料，不代表线上接口验证。
- [x] 重跑该测试与 typecheck，预期通过；记录或提交。

## Task 4：收藏分页与增量对账契约

**Files:** 创建 src/ingestion/reconcile.ts、tests/ingestion/reconcile.test.ts。

**Interfaces:** 产出 `collectPages(loadPage: (cursor: string | null) => Promise<CollectionPage>, maxPages: number): Promise<Snapshot>`；`diffSnapshot(previous: Snapshot, current: Snapshot): { added: SavedEntry[]; removalCandidates: SavedEntry[] }`。由未来平台连接器提供 loadPage，本任务不构造未经核实的接口。

- [x] 编写失败测试：同 ID 同分组跨页重复只留一条；不同分组关系保留；发布日期很旧的新收藏仍为 added；游标循环及页数上限使 complete=false；中途异常保留已收条目；不完整快照的 removalCandidates 为空。
- [x] 运行 `npm test -- tests/ingestion/reconcile.test.ts`，预期目标行为失败。
- [x] 实现分页与对账，条目去重键为平台 ID + 分组 ID；停止原因明确，不以帖子发布时间作水位。完整快照差异只输出候选变化，不删除本地内容。
- [x] 重跑该测试和 typecheck，预期通过；记录或提交。

## Task 5：验证入口与不能夸大结果的报告

**Files:** 创建 scripts/probe-ingestion.ts、src/ingestion/report.ts、tests/ingestion/report.test.ts、docs/validation/sample-template.json。

**Interfaces:** `buildReport(observations: ProbeObservation[]): EvidenceReport`。CLI：`npm run probe -- --input <json> --output <directory> [--allow-network]`；默认离线，默认只允许输出到 .local/ingestion 下。

- [x] 编写失败测试：30 个 synthetic 样本仍为 realSampleCount=0；9 个真实唯一样本 target=false；重复 sampleId 不增加计数；正文成功不推导 list/incremental 成功；needs_local_action 不伪装成全自动 verified；未测试能力为 unverified。
- [x] 运行 `npm test -- tests/ingestion/report.test.ts`，预期断言失败。
- [x] 实现 CLI 串接任务 1–4；无 --allow-network 不发请求；默认并发 1。真实输入清单逐条指定许可来源，不自动发现或遍历用户账号。
- [x] 实现脱敏汇总：正文、访问令牌、带访问参数的完整链接不进入公开报告；使用 sampleId 关联本地原始数据。对真实样本不足显示“待验证”，统计保存成功与正文成功分别列出。
- [x] 执行 `npm test`、`npm run typecheck`，并用合成模板运行 CLI；预期报告明确为合成验证，无任何平台被标为真实可用。记录或提交。

## Task 6：官方能力研究、真实样本与结果判定

**Files:** 创建 docs/validation/connector-evidence.md、docs/validation/ingestion-results.md；真实输入与结果仅置于 .local/ingestion/。

**Interfaces:** 消费前述 CLI 与报告契约；产出每个平台每条接入路径的能力结论、证据日期、操作前提、失败原因与后续任务。

- [x] 检索三平台当前官方文档，记录列表/正文/授权/配额的已确认事实；官方资料不足标注“未找到依据”，不能直接等同“不存在”。第三方示例仅可作为待验证线索。
- [ ] 收集用户允许测试的样本，每平台至少 10 个，涵盖失效、登录要求、图文/长文和有无字幕；无样本时先完成合成工具和官方资料研究，真实部分保持未完成。
- [ ] 按已核实路径执行低频只读验证；需要授权由用户在平台完成。不读取或上传浏览器 Cookie，不通过验证码或签名绕过补齐数据。
- [ ] 收藏连接另验证多页、重复导入、旧内容新收藏与授权失效；能获取单条公开内容不能证明私人收藏可读取。无法测试某条件时明确记录缺口。
- [ ] 用 CLI 输出并人工核对每个平台至少 10 个唯一真实样本的字段与正文范围；即使数量满足，缺乏收藏证据的能力仍不得标为 verified。
- [ ] 写入最终能力表和决策：可重复支持、需用户操作、待验证、当前不支持；真实环境限制造成失败时不将其说成测试通过。
- [ ] 完成报告后记录或提交脱敏文件。两个收藏平台均无法可靠连接时，提出是否接受手动收集原型的范围决定，不能自动宣布目标完成。

## 后续产品工作包与设计覆盖

下列为后续实施顺序，不作为已经具备完整接口与细节的执行计划。P0 的能力报告是连接器工作包的输入；可以并行细化不依赖账号权限的产品设计，但不预估未验证连接器的确定工期。

| 工作包 | 实现范围 | 主要验收 |
| --- | --- | --- |
| P1-A 账号与保存 | Next.js 手机布局、成熟身份组件、邀请制、私有 items/item_sources、原子任务入库、文本/截图入口 | 两用户隔离，重复导入 3 次一个条目，必要权限和持久化成功确认 |
| P1-B 后台处理 | PostgreSQL 任务租约、原文版本、文件存储、OCR、结构化摘要、模型配额与费用记录 | 中断可恢复，缺正文不造摘要，版本不变不重复计费分析 |
| P1-C 知识库 | 三导航、来源与主题筛选、分类修改保护、中文关键词搜索、详情证据展示 | 中文/英文名称找得到，手动分类不被覆盖，原文与摘要分离 |
| P1-D 对话与输出 | pgvector 精确检索、排名融合、范围过滤、引用映射、流式 Chat、专题笔记与提纲 | 30 道问题评估，90% 可核验事实主张有支持证据，无答案不造来源 |
| P2 收藏连接 | 仅实现已验证路线，历史导入、增量、连接失效和能力状态；必要时单列本机助手 | 分页不漏、旧帖新收藏不漏、未验证能力不可用、取消收藏不误删 |
| P3 使用与生命周期 | 桌面入口、静态缓存、弱网草稿、退出清理、目标偏好、批量整理、导出与删除 | 三种手机浏览器基础流程；来源删除后不再检索；笔记和旧聊天行为符合设计 |
| 发布验证 | 100/1,000 条样本、保存/分析/首段时延、费用、备份恢复、托管与隐私配置 | 指标实测对照设计目标，未达标如实记录；公开发布前确认部署事项 |

## 自审记录

- 全设计要求已映射到上述工作包；本计划的已定义任务只覆盖 P0，不将路线表冒充已实施。
- 分享与远端访问、完整度、收藏差异、报告证据具有明确类型和对应测试。
- 五项 Review Focus 已分别落到任务 1–5；真实覆盖不足由任务 6 保持未完成。
- provenance 与 coverage 分离；能力状态按接入路径限定；不会因离线测试通过推导线上可用。
- 尚无测试执行结果：本文件是计划，代码、依赖与真实探测尚未执行。

## 执行交接

推荐主代理在当前会话顺序实施 P0：任务小且契约紧密关联，真实样本验证依赖用户资料，不适合把尚未确认的平台接口分派开发。可选择逐任务独立代理实现与审阅，但会增加协调与上下文成本。

按照 writing-plans 技能，实施前由用户审阅此计划并选择执行方式。用户已批准产品设计，不把它等同于审阅了本次新生成的实施计划。
