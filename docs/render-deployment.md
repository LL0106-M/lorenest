# LoreNest 公网内测部署

部署状态：代码已准备；只有取得 Render 部署成功结果并完成公网检查后，才能标记已上线。

## 架构与费用边界

- 一个 Render Node Web Service 同时提供页面、同源 API 和任务调度。
- 继续使用现有 Supabase 数据库、Auth 和已配置的 SMTP，不复制用户资料，不创建新数据库。
- `render.yaml` 明确使用 Free，关闭自动部署，不会自动升级付费实例。
- Free 闲置 15 分钟会休眠，重新访问需要冷启动；休眠时任务暂停，恢复后继续领取持久化任务。它适合受邀内测，不是全天后台处理的保证。
- 模型仍使用现有供应商，模型调用消耗原有额度，不能把免费托管描述为 AI 免费。

## 部署

1. 将当前发布代码推送到 `LL0106-M/lorenest` 的 `feat/vercel-supabase-setup` 分支。
2. Render 连接该仓库，使用 Blueprint `render.yaml` 创建免费 Web Service。
3. 在 Render 的服务端环境变量填写三个 Supabase 配置、三个 AI 配置及 `APP_ALLOWED_EMAILS`。值来自现有本机 `.env`；不要上传 `.env` 文件或复制到网页源码。
4. 不上传 `SUPABASE_ACCESS_TOKEN`、SMTP 授权码，也不要上传本机 `CLOUD_DEV=1` 或 `APP_ORIGIN=http://127.0.0.1:4173`。
5. 初次部署自动使用 Render 提供的 `RENDER_EXTERNAL_URL` 作为可信站点地址。以后绑定自定义域名时，设置 `APP_ORIGIN=https://实际域名` 并重新部署；不从请求 Host 推断可信域名。
6. `/healthz` 为进程健康检查，仅返回 `{ "status": "ok" }`，不包含账号或配置。它不代表数据库、邮件和模型都已通过联调。

## 上线验收

本地发布前验证已通过：284 项测试、TypeScript 检查、云端静态构建；生产模式启动测试覆盖平台域名、健康检查、静态文件、匿名拒绝和跨站拒绝。已扫描 160 个待发布文本文件，未发现本地配置中的真实凭证。以上不代替公网部署后的验收。

- 公网 `/login.html`、`/capture-settings.html`、扩展 ZIP 可访问；手机通过公网地址打开。
- 匿名 `/api/auth/session` 返回 401；跨站写入返回 403。
- 已有账户登录后只看见自己的收藏；新受邀邮箱注册、验证码、找回密码须在公网逐项验证。
- 在前端保存明确的测试资料，确认正文保存、AI 摘要和归档建议；完成后由用户决定是否保留。
- 停止本机服务后公网仍可使用；关闭页面后运行中的服务可以处理队列，休眠期间暂停。
- 扩展需将服务地址改为公网地址，并在公网登录后重新创建设备凭证；本机凭证不在页面间自动复制。

仍是邀请制：在 `APP_ALLOWED_EMAILS` 中增加受邀邮箱后重新部署。上线不自动取消模型额度和用户隔离，也不自动开放所有人注册。

## 更新与回退

自动部署关闭。发布前运行类型检查、测试及构建，再在 Render 手动部署指定提交。出错时回退上一成功部署。数据库迁移独立管理，代码回退不会回滚数据库。

官方参考：[免费实例限制](https://render.com/docs/free)、[Blueprint 配置](https://render.com/docs/blueprint-spec)、[平台环境变量](https://render.com/docs/environment-variables)。
