# 手机知识库交互原型实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 本地可运行的手机优先网页，完成添加链接、收藏浏览、补充正文、检索提问和笔记导出的可操作流程。
**Architecture:** 独立 web 静态界面 + 仅监听回环地址的 Node 服务。业务数据保存在浏览器 localStorage；原有接入验证工具保持独立。本轮不发起第三方请求。
**Tech Stack:** 原生 HTML/CSS/JavaScript，现有 Node/TypeScript/Vitest，无新增依赖。
**Spec:** docs/2026-12-29-mobile-knowledge-product-design.md；用户确认的手机网页及统一助手方向。

## Global Constraints
- 原型不是 P1 正式服务；不声称账号、云端、解析或 AI 已连接。
- 自动收藏同步仍是核心目标，连接能力保持待验证。
- 示例资料明确标记，不能冒充用户真实链接正文；不读取私人样本文件到网页。
- 不绕过此前平台访问拒绝；仅本地开发与验证。

## Review Focus
- 混合分享文本/多个链接必须明确选择，不静默截取。
- localStorage 不可写或损坏不能静默丢失数据。
- 仅链接不能作为问答正文；引用指向当前可访问条目。
- 用户文本不得作为 HTML 执行；服务器只暴露固定静态文件。
- 手机键盘、底部导航、长 URL 与弹窗不能遮挡操作。

## Task 1: 数据逻辑
- [x] 编写 model 行为失败测试：输入/去重/持久化格式/正文检索/导出。
- [x] 实现 web/model.js；通过测试。
## Task 2: 界面与本地服务器
- [x] 实现 web/index.html、styles.css、app.js：收藏、详情、添加、搜索、证据匹配、笔记。
- [x] 实现 scripts/serve-prototype.ts，固定文件白名单与回环监听；增加启动脚本。
- [x] 全套测试、类型检查；浏览器检查桌面和手机视口以及添加/刷新/引用/导出路径。
## Task 3: 审阅和交付
- [x] 独立审阅一轮，修正重要问题，更新 README 与验证记录，打开预览。

## Rulings
- 使用独立零依赖原型而非直接实施 Next.js/数据库：先验证交互，成本是正式服务阶段需迁移界面与存储适配。
- 本地正文摘录检索代替生成式回答：没有模型配置，成本是暂时不能语义综合或生成摘要；界面明确说明。
- 目录无 Git 仓库，保持原目录，不创建分支/提交或清理文件，成本是无 Git 回退点。

## Execution ledger

Task1 model: missing module RED → 11 tests GREEN。Task2 server: missing module RED → 2 tests GREEN；全套初次 105 PASS、typecheck PASS。浏览器验证桌面与 390px 主流程。Task3 independent review 3 findings + one regraded count consistency finding；分享边界/旧快照/过期引用 4 regression tests RED → GREEN；另增加数量边界测试。最终 110 PASS，typecheck PASS。详细 rulings 和验收见 docs/validation/mobile-prototype-results.md。无 Git，不运行依赖提交历史的计划清理脚本。
