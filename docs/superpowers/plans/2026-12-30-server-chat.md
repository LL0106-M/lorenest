# Server-owned Chat Implementation Plan

> 执行：superpowers:executing-plans；用户已要求继续开发，当前会话实施，最后独立审查。

**Goal:** 浏览器只提交问题、scope 和请求编号，后端读取资料、解析简单指代，保存可恢复的有出处对话。
**Architecture:** 新 ChatService 复用现有模型 chat 与引用校验；SQLite 每个 scope 一份最近 20 轮对话，revision 防止生成中清空/修改被覆盖；按引用源版本检测失效。
**Stack:** 现有 Node/TypeScript、SQLite、原生 JS，无新增模型和依赖。
**Spec:** docs/2026-12-29-功能缺口与跨平台收集路线.md 第二包中的问答接口、基础 Query、会话。

## Decisions and limits
- 现有 roadmap 已授权直接开发，本轮交付一个完整问答切片；向量索引、模型调度账本与长文分析不在本轮。
- Query 用显式规则：这篇/这段未选来源时澄清；第二点等追问需有效历史；过去七天/本周/上周按北京时间收藏日期筛选。未识别复杂日期表达先澄清，不猜测。
- 全库问答仍使用现有关键词检索，最多八段；明确显示覆盖限制。历史答案仅作对话上下文，不能作事实证据。
- 每个范围保留最近20轮；清空真正删除该范围对话内容，SQLite备份包含对话，普通资料JSON导出暂不包含对话。
- 生成中改动引用源或清空会话返回冲突，不写入旧答案。模型失败保留输入可重试。

## Tasks
- [ ] 新建 tests/ai/conversations.test.ts 验证：只使用数据库原文、拒绝客户端正文、指代澄清不调用模型、日期筛选、历史恢复、来源删除失效、同请求幂等、清空期间生成冲突；先运行观察失败。
- [ ] src/ai/query.ts 实现 query 规则与日期窗口；src/ai/conversations.ts 实现严格入参、服务端资料读取、历史与引用版本；store 新增 conversations 表和 read/save/reset 方法。
- [ ] src/ai/routes.ts / prototype/server.ts 接入持久 ChatService；chat/history 和 chat/reset 复用同源写保护；新增 HTTP 回归。
- [ ] web/ai-ui.js 使用轻量请求、恢复与清空按钮、范围切换隔离与输入失败恢复；旧前端不再上传全库。增加浏览器自动化验收。
- [ ] 类型检查、完整回归、独立审查、文档和提交。

## Review focus
- 请求正文/伪造历史不允许替代数据库事实。
- 源内容改动/删除后，旧答案不可进入下一轮上下文。
- 异步完成后不得覆盖用户已切换的会话或已清空的历史。
- 空日期范围/不明确指代不调用模型编造。
- 重试和并发不重复写入；模型错误不丢用户问题。

## Ledger
- 2026-12-30：检查现有代码后选择在现有服务前增加持久化层，保留模型适配和逐字引用验证；模型实际评测单列，不把mock测试当真实模型效果。
