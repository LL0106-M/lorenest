# LoreNest 注册与找回密码邮件

## 应用状态（2026-12-31）

已通过管理 API 将本文的 SMTP 设置、LoreNest 注册/密码重置模板、6 位 OTP、600 秒有效期和 60 秒重发间隔应用到配置的 LoreNest Supabase 项目。PATCH 成功后 GET 回读核对了全部非密码字段。2026-12-31 已通过产品注册页向获授权的测试邮箱发信，用户已收到并提供验证码。注册、用户名/邮箱密码登录、找回密码页面及后端已接入；真实注册提交、登录与找回密码的完整验收仍待用户操作，不能据此视为产品已上线。

用户确定：用户名/邮箱 + 密码登录；邮箱验证码用于注册验证和找回密码。不是纯验证码登录。

发件邮箱沿用 careerpilot@163.com，显示名称为 LoreNest 拾知。注册标题为「【LoreNest】你的注册验证码」，找回标题为「【LoreNest】你的密码重置验证码」。验证码 6 位、600 秒有效、同一地址重发间隔 60 秒。

## 发信路径

浏览器 → LoreNest 后端 → Supabase Auth HTTPS → smtp.163.com:465 → 用户邮箱。

密码与验证码由 Supabase Auth 管理。后端不复用 CareerPilot 的用户库、验证码记录或接口。注册发码使用 signUp 与服务端随机临时密码，确认用 verifyOtp；仅在邮箱验证通过后写入用户选择的密码（避免预注册密码占用）；登录使用 signInWithPassword；找回密码走 recovery 验证。应用的用户名需要单独、唯一且服务端管理的映射，不能作为可编辑 metadata 的授权凭据。注册/重发接口仍需邀请、全站额度和频率控制。

Render 免费实例不能直连 SMTP 465，所以配置 SMTP 的位置是 **Supabase Auth**。该路径仍须真实验证网易是否接受 Supabase 出站连接及收件箱送达，不能据配置生成成功宣称可用。

## 本地准备与应用

本地 .env 中设置 LORENEST_SMTP_ACCOUNT 和 LORENEST_SMTP_AUTHORIZATION_CODE。授权码不是邮箱登录密码。已获得用户同意时，可执行 `node scripts/reuse-mail-config.mjs <已有项目.env路径>`，仅复制两个指定字段，来源项目不会被修改。

运行 `npm run auth:mail:configure` 只检查并准备配置，不发送邮件、不修改云端。

应用方式任选其一：

1. Supabase 控制台 Authentication → Email/SMTP，填写上述主机、465 端口、账号、授权码和发件名称；开启邮箱确认，设置 OTP 6 位/600 秒、SMTP 最小间隔 60 秒。分别将 supabase/templates/confirmation.html、recovery.html 填入注册确认和密码重置模板，设置对应标题。
2. 在本地 .env 设置 SUPABASE_ACCESS_TOKEN（Supabase 管理令牌，**不是** sb_secret / sb_publishable），运行 `npm run auth:mail:configure -- --apply`。脚本只修改当前 SUPABASE_URL 对应项目的邮件配置，回读核对非密码字段，不自动调整公开注册开关或发送邮件。不把管理令牌部署进前端或 Render 运行环境。

以上设置必须实际应用后，10 分钟和 60 秒才是服务端规则；邮件文案本身不实施规则。需要再用授权测试邮箱验收：注册收信、错误码、过期码、重复发送、一次性消费、找回密码和旧密码失效。

## 官方资料

管理令牌入口：https://supabase.com/dashboard/account/tokens 。创建短期、仅 LoreNest 项目的令牌。当前更新 Auth 配置接口要求 auth_config_write 和 project_admin_write 权限；回读也需对应读取权限。令牌只保存在本机 .env 的 SUPABASE_ACCESS_TOKEN 中，不粘贴聊天、不提交 Git。

- https://render.com/docs/free
- https://supabase.com/docs/guides/auth/auth-smtp
- https://supabase.com/docs/guides/auth/auth-email-templates
- https://supabase.com/docs/reference/api/v1-update-auth-service-config
