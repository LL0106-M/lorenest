# SDD ledger — plan: docs/superpowers/plans/2026-12-29-collection-ingestion-validation.md

## Setup

- 2026-12-29: 用户批准按当前会话顺序实施。工作目录独立，无 Git 仓库，Node v22.14.0 / npm 10.9.2。
- Ruling: 遵守计划的无仓库约束，直接在指定目录实现，不运行依赖 Git 的 worktree/任务脚本；用本日志保留任务证据，不创建仓库或提交。代价：无 Git 回退点。
- Pre-flight: 任务 1 Material → 任务 3 Extracted 一致；任务 2 FetchResult → 任务 5 CLI 需映射为 Material；任务 4 Snapshot → CLI 尚需显式样本输入结构。
- Ruling: 为 ProbeObservation 增加可选的人工核验和操作条件字段，并以 route 分组出报告；原计划的布尔 passed 不足以区分本地操作和证据已审核。代价：后续接入代码使用补充后的类型。
- Pre-flight: P0 工具不承载账户、文件上传、OCR 或 Web UI；对应后续产品工作包，不把 P0 当完整产品。
- npm 网络访问需要沙箱外下载，使用本项目 .local/npm-cache 保存缓存。

## Task status

- Task 1: in progress.
- Task 2–5: pending.
- Task 6: pending official research; actual samples/authorization not yet supplied.
- Task 1: complete — 分享识别 12/12 PASS，typecheck exit 0；初轮 10 个有效行为因 Not implemented 失败，随后实现通过。拒绝异常输入测试检查抛错；未将异常文案作为稳定契约。
- Ruling: 使用 parse5 8.1.1 代替 cheerio，首次依赖审计发现其传递依赖存在 9 项问题；替换后 npm audit 0 vulnerabilities。代价：正文选择使用小型树遍历而非 CSS 选择器。
- Runtime: Windows 沙箱禁止 Node realpath 父目录，测试和编译检查需沙箱外执行；命令仅面向当前项目。
- Task 2: in progress.
- Task 2: complete — 地址/重定向/5 MiB/15 秒等 19 tests PASS；初次基线全部失败。类型错误定位为 RequestOptions 不暴露 autoSelectFamily，移除冗余选项，固定 family + pinned lookup 保留安全属性，typecheck PASS。
- Task 3: complete — 13 tests RED→GREEN；正文输出为纯文本，HTML 完整度保守标记 partial；字幕不证明覆盖整个视频。
- Task 4: complete — 10 tests RED→GREEN，旧内容新收藏、游标循环、分页失败与完整性差异通过。
- Verification: tasks 1–4 total 54 tests PASS; typecheck exit 0。
- Task 5: in progress.
- Task 5: complete — report/probe/CLI 增量 RED→GREEN，全套 79 tests PASS；typecheck PASS；离线 demo-first 成功生成 report.md，三平台真实样本 0、状态 unverified。
- Ruling: HTML 与字幕自动提取采用保守完整度，页面局部正文可用也不称原平台全文完整。代价：更多材料需人工审核后才能提升证据状态。
- Task 6: official research recorded; real sample/authorization validation pending. 已向用户请求各平台初始 1–2 个链接；完整验证目标保持每平台至少 10 个。
- Final review: independent reviewer dispatched; no Git range, whole source review against plan/spec.
- User steering: 视频解析与其他通用能力优先复用 skill；已读 video-understanding、plugin-management，视频工具 ready=true，未上传视频。记录开发期工具与产品部署区别，见 skill-reuse.md。
- Verification: transport.test.ts 3/3 PASS，真实本机 HTTP 连接保持 Host 并使用指定地址，流式超限和压缩体拒绝有效。
- Final review: 3 Important，2 Minor；按用户影响重分级：表格边界丢失会改变标签与数值关系，提升 Important；链接/正文未分开计数是计划 Task5 验收缺口，提升 Important。五项一并修复，新增失败测试后验证。
- Final: Ruling: 真实平台稳定性仍缺样本，不据审阅宣称可用；Task6 保持待验证。代价：无法给出收藏同步上线承诺。
- Final: Ruling: 已有 HTTP transport 实测但没有 TLS/SNI 真实站点实测；保留为实测限制，默认使用 Node TLS 验证且不关闭证书校验。代价：HTTPS 部署环境兼容性需真实链接验证。
- Final: Ruling: 审阅者因沙箱 EPERM 未重跑整套测试，最终以主代理在允许环境的完整运行记录为准。代价：独立审阅仅提供代码检查，测试不是双重独立执行。

- Final verification: 2026-12-29 17:01，8 files / 92 tests PASS；npm run typecheck exit 0；demo-reviewed CLI exit 0，人工核对报告真实样本为 0、能力均待验证、统计与合成输入一致。五项审阅问题已修正，无遗留 Minor。
- Completion: Task1–5 完成，Task6 仅官方研究完成；其余真实验证等待样本。现有目录无 Git 仓库，不适用分支合并/PR/清理菜单，所有文件保留。
- 2026-12-29 real samples: 用户提供三平台各一个公开链接，整理粘连 Markdown 后保存私人 JSON；live-user-01 CLI exit 0，但 3/3 body observations blocked_address。DNS 诊断均为 198.19.*。浏览器站点策略拒绝微信，自动审批随后拒绝小红书，停止所有后续在线尝试；不修改地址防护，不绕过拒绝。记录 first-live-samples.md，收藏同步仍未验证。
