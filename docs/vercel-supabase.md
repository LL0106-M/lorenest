# LoreNest：Vercel + Supabase 接入准备

状态：准备接入，未上线。现有应用仍运行在本机 SQLite；以下迁移和客户端尚未接入生产 API。

## 选择
Vercel 承载前端和请求式 API；Supabase 提供 PostgreSQL 和 Auth。当前常驻 Node 队列不能直接照搬为函数内 setInterval；后续改为数据库任务领取、租约、重试和可靠触发。不能只上传 web 目录就宣称产品可用。

## 已准备
- `src/cloud/supabase.ts`：官方 SDK，托管项目地址校验，Publishable key 限定，每次用户请求独立客户端，调用 Auth 验证身份后使用用户令牌遵守 RLS。
- `supabase/migrations/202612300001_lorenest_foundation.sql`：资料、任务、设备凭证摘要、幂等回执表；全部开启 RLS。资料按 owner_id 隔离，其余表仅服务端可访问。
- `supabase/tests/ownership.sql`：两位临时测试用户的跨用户隔离检查；事务结束回滚，不保留测试数据。必须用测试项目执行。
- `npm run supabase:check`：只读探测匿名资料访问是否被明确拒绝，不代表全部权限或应用上线验收通过。

## 创建云项目后
1. 在 Supabase 建立专用测试项目，不复用其他应用的生产数据库；数据库密码由你保存，不发到聊天。
2. 在 SQL Editor 执行 migration 文件。不要重复执行；现有同名表会令事务失败。随后在测试项目执行 ownership.sql。
3. 在 Connect / API Keys 取得 Project URL 和 `sb_publishable_...`；填入本机 .env 的 SUPABASE_URL 和 SUPABASE_PUBLISHABLE_KEY。
4. 运行 `npm run supabase:check`。不需要 Secret 或 service_role key。
5. 登录与服务端适配完成后，给 Vercel 配置同名变量；AI_API_KEY 只在服务端环境中使用。凭证不放进 GitHub、前端 JS 或 URL。
6. 首版关闭公开注册，仅创建自己的测试账号，设置准确的 Site URL / Redirect URL；预览环境与正式环境分开数据库配置。

## 上线前仍需完成
- 登录页、登录会话及全部 API 的身份验证。
- 将同步 SQLite store 改为异步云数据库实现；事务、去重和并发修改校验需由数据库执行，不能下载全库改完再覆盖。
- 设备令牌归属与云端配对，保留只写权限。
- 后台任务的原子领取、租约及定时触发；模型并发/预算限制。
- 本地资料一次性导入，并验证数量、正文和关联；不得把旧本机资料自动分配给未验证的用户。
- Vercel API 入口、HTTPS/Origin 检查、限流、请求大小与运行时长适配。
- 真机分享、扩展、跨账户访问、刷新持久化和真实 AI 生成验收。

本轮没有生成一个把原服务器假装包装成 Vercel Function 的配置：其 SQLite 和后台进程假设尚未成立。也没有将 `.env` 或数据库写入部署目录。

## 官方依据
- [Vercel Function 文件系统与 SQLite 限制](https://vercel.com/docs/functions/runtimes)
- [Vercel 后台工作](https://vercel.com/kb/guide/background-workers-on-vercel)
- [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys)
- [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)

## 本轮验证
类型检查和 5 项 SDK/配置边界测试通过，网络响应用测试桩模拟。尚未连接真实 Supabase 项目，SQL migration 和两用户隔离脚本尚未在 PostgreSQL 执行，不能据此宣称云端数据隔离已验收。

完整回归：206/207 通过；旧 CLI 防覆盖测试出现 spawnSync ETIMEDOUT。该测试文件单独重跑 3/3 通过，保留为环境超时记录，未修改旧测试时限。
