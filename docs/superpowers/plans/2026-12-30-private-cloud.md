# Private Cloud Runtime Plan

Execution: superpowers:executing-plans; 用户已明确授权直接推进私人测试版。
Goal: Vercel 可运行的登录、持久收藏、后台摘要、服务器资料问答和笔记。
Architecture: 独立 cloud API 复用现有解析和 AI 服务；Supabase Auth 验证单个允许账户；service-only PostgreSQL RPC 事务化处理数据和任务。前端沿用现有页面，云模式隐藏尚未接入的高级入口。

- [ ] 数据库事务测试：用户范围、乐观并发、重复收藏、任务租约/抢占/取消、原文变更停止覆盖、容量与 AI 每日额度。
- [ ] 云端认证与 handler：HttpOnly access cookie、到期重新登录（首版不做自动刷新），拒绝非允许账户；同源写操作、全部 API 身份检查、禁止缓存。
- [ ] 云 store 与 worker：持久任务、租约、waitUntil 唤醒；原文先落库再调用模型，任务失败可重试；以明确额度限制调用，不声称金额预算。
- [ ] Web 登录/退出/401 回跳、云模式正确提示；Vercel 静态构建和单 API 路由。
- [ ] 本地数据库集成与 HTTP 测试、类型检查、回归、独立审查和文档。
- [ ] 真实 Supabase/Vercel 部署：依赖项目授权及配置；没有连接工具或凭证时明确阻碍，不伪造上线。

Scope: 首版只开放单条收集/手动补正文/摘要/问答/笔记。RSS、批量导入、设备令牌云端配对暂不开放，现有本机模式不变。
Limits: 每账户资料 JSON 总计 2 MB、单正文 100000 字符、单次摘要 20000 字符、每日模型调用 50 次、单处理器租约 180 秒；后续分页替代小规模快照。
Review: 密钥不得打包；Cookie 不含可任意信任的用户声明；所有 owner 从 Auth 验证得出；数据库 RPC 仅 service_role；取消/删除/用户改文不能被慢任务覆盖。
