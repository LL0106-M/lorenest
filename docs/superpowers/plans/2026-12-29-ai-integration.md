# AI integration Implementation Plan

**Goal:** Add real configurable model calls, classification suggestions and source-grounded chat.
**Architecture:** Node backend adapters + validated JSON APIs, existing localStorage data and UI retained.
**Tech Stack:** TypeScript, Node HTTP/fetch, Zod, Vitest, vanilla browser JS.
**Spec:** docs/2026-12-29-ai-integration-design.md

## Constraints
No Git initialization; no model download or paid provider selection without user choice. No credentials in browser. No automatic overwrites. Actual model availability must be distinguished from mocked tests.

- [x] Write failing tests for config, structured output, evidence retrieval and citation validation.
- [x] Implement src/ai/service.ts and same-origin routes in src/ai/routes.ts; integrate server and optional .env loading.
- [x] Add web/ai-ui.js controls, suggestion review, source links, stale-input protection and note save.
- [x] Test HTTP limits, regressions and browser disconnected behavior; document model setup and remaining real-model test requirement.

## 验证结论
135 项测试通过（单 worker，30秒测试超时）；类型检查通过。默认并发运行曾触发旧CLI测试的启动超时，降低并发/延长单测试等待后通过，未放宽断言。浏览器验证未配置模型提示、摘要防写入、连接检测、原文检索均正常。真实模型尚未选定，生成质量和真实模型端到端验收未完成；这不是模型已上线的声明。
