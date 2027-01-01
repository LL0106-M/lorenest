# LoreNest · 拾知

*Turn what you save into what you know.*

手机优先的 AI 个人知识库：收集文章与帖子，通过 AI 摘要、分类建议和带引用的问答，把收藏转化为自己的理解。提供本机 SQLite 版本与基于 Supabase 的登录云端内测版本；两个版本的导入能力尚未完全对齐。

**云端已有链接/正文收藏、浏览器扩展剪藏、AI 摘要与问答、AI 辅助笔记和多级文件夹推荐归档。Node 服务支持无需打开页面的后台任务；本机另有文件/RSS 导入。平台账号收藏同步、通用视频转录、语义检索及多资料草稿生成尚未实现。** 具体网站的正文读取受访问条件影响，不能保证全平台可用。详见[当前产品能力与缺口](docs/product-gap-audit.md)。

多级目录支持 8 层，收藏与笔记共用。云端数据库按顺序应用 foundation migration、`supabase/cloud-runtime.sql`、`supabase/auth-runtime.sql`、`supabase/folders-runtime.sql`、`supabase/capture-runtime.sql`。已有项目仅应用缺失的增量脚本，不要重复执行基础建表脚本。当前连接项目已完成这些迁移。扩展连接见[收集说明](docs/quick-capture.md)。

图文收藏另需增量应用 `supabase/image-runtime.sql`：支持最多六张配图识别和同一收藏补图。内测单条上限 2 MB、每用户总量 20 MB；扩容前需将图片迁移至私有对象存储。识别来源、实测范围与受限情况见[图文收藏说明](docs/image-ingestion.md)。

云端手机页 `/capture` 可粘贴分享链接，并开启“自动识别图片并由 AI 整理”。后端支持公开手机分享页及官方 rednote 跳转；2027-01-01 修复后，Render 仅凭原链接成功取得此前失败笔记的 932 字正文和 1 张配图，无需电脑常开、平台扫码或付费解析接口。此实测不代表所有链接均可读取。遇到受限链接，可在手机保存原图或截图，在同页选择最多 6 张图片并重新提交原链接，补全原收藏后进行图片识别及摘要。图片不跨页面刷新保留，刷新后需重选。

扩展 0.5.1 支持在获授权后读取小红书 CDN 配图、压缩并上传图片内容，并从当前笔记的页面数据读取尚未渲染的轮播图清单。先一次性应用 `supabase/clip-runtime.sql`，再应用可重复执行的 `supabase/clip-images-runtime.sql`：浏览器图文可以补全仅保存链接的收藏，也能给已有正文的收藏补入缺失图片，或用上传图片替换下载失败的图片地址；保留已有正文、原链接和个人想法。已保存或已识别的图片不会自动被覆盖。小红书云端请求可能被重定向到登录错误页，这种情况仍需在可正常查看笔记的浏览器中收集。

## 产品需求

公网内测部署：[Render 部署说明](docs/render-deployment.md)。仓库已提供免费实例的 `render.yaml`；这不代表已完成公网部署。免费实例会休眠，后台任务在服务运行时处理。

- [产品需求文档 PRD v0.1](docs/拾知-产品需求文档-PRD-v0.1.md)：产品边界、AI 工作流、Query 处理、调用预算与验收标准。
- [Query 评测种子集](docs/拾知-Query评测种子集-v0.1.md)：24 条待执行案例及原创测试材料。
- PRD 描述目标能力；请结合已实现列表区分当前功能与后续计划。

## 启动本地 Web 应用

需要 Node.js >=22.12.0。先运行 `npm.cmd ci --ignore-scripts`，再运行 `npm.cmd run dev`，打开 http://127.0.0.1:4173 。服务仅监听当前电脑，尚未公开部署，不能直接在另一部手机访问该地址。

使用 AI 前，将 `.env.example` 复制为 `.env` 并填写后端模型配置，参见 [AI 配置](docs/ai-setup.md)。不配置模型也可使用导入、阅读、关键词检索和笔记。真实密钥、个人收藏数据库、临时文件及依赖目录均不应提交至 Git。

页面包含收件箱、知识库、对话与笔记。数据保存到本机 SQLite；旧浏览器资料可无损合并迁移。对话支持带引用的 AI 问答及原文关键词检索。可导出 Markdown 与 JSON 备份。详细验收见 [原型验证记录](docs/validation/mobile-prototype-results.md)。

## 已实现

- 小红书、B 站和公众号分享文本中的链接识别，多链接要求选择，保留必要参数。
- 限制地址、重定向、响应大小与总时限的页面获取；不携带平台登录态。
- 用户正文、HTML 正文区域及 SRT/WebVTT 风格时间字幕提取；不根据标题猜测正文。
- 收藏分页、重复合并、旧内容新收藏识别和中断后的不完整快照。
- 本地验证报告，区分模拟材料、用户提供材料和远端获取；自动结果默认未经人工核验。

## 运行

环境：本次验证使用 Node 22.14.0 / npm 10.9.2。推荐使用受依赖支持的 Node 22 LTS 或 24 LTS。安装固定版本由 package-lock.json 管理。

```powershell
npm.cmd ci --ignore-scripts
npm.cmd test
npm.cmd run typecheck
npm.cmd run probe -- --input docs/validation/sample-template.json --output .local/ingestion/my-first-run
```

macOS/Linux 可将 `npm.cmd` 改为 `npm`。输出目录每次使用新名称，不覆盖旧结果。Windows 受限环境可能禁止 Node realpath 读取父目录，此时应在有项目访问权限的正常终端运行。

报告文件：

- `report.md`：可读的能力矩阵。
- `report.json`：脱敏后的逐条观测与路径状态。
- `materials.private.json`：含正文和收藏数据，仅用于本机核对。
- `skipped.json`：未执行的样本及原因。

`.local/` 被 Git 忽略；这不等于加密，也不防止电脑上的其他账户访问。不要分享私人材料文件。

## 准备真实样本

把 JSON 放入 `.local/ingestion/`，保持每条 sampleId 唯一。先各提供 1–2 条做连通性检查，完整验证再达到每平台至少 10 条且覆盖不同情形。

直接提供正文，不联网：

```json
{
  "samples": [
    {
      "sampleId": "wechat-note-01",
      "platform": "wechat",
      "provenance": "user_supplied",
      "text": "在这里粘贴你允许用于测试的正文。"
    }
  ]
}
```

链接验证：将真实分享链接填入 url；`provenance=remote` 的样本不能同时含用户提供的正文、HTML、字幕或分页。

```json
{
  "samples": [
    {
      "sampleId": "wechat-link-01",
      "platform": "wechat",
      "provenance": "remote",
      "url": "https://mp.weixin.qq.com/s/替换为你的文章链接",
      "allowedToFetch": true
    }
  ]
}
```

明确打开联网才会获取页面：

```powershell
npm.cmd run probe -- --input .local/ingestion/my-samples.json --output .local/ingestion/live-run-01 --allow-network
```

`allowedToFetch` 与 `--allow-network` 缺一不会发起对应请求。不支持上传 Cookie、读取浏览器凭证或登录页绕过。URL 经验证后可以跟随最多 5 次重定向，最终仍可能因访问条件或页面结构无法获得正文。图片 OCR、动态渲染、媒体转写均未实现。

输入 `shareText` 可解析整段分享文案；纯文字按笔记处理；多链接记为 `choose_url`，请明确选择一个链接后重试。`platform` 可为 xiaohongshu / bilibili / wechat / unknown。

收藏分页验证使用合成或用户提供的 `pages` 数组，见示例文件。它验证对账逻辑，不代表已经接通 B 站或小红书收藏接口。

## 如何解读结果

- `full` 对用户文本仅代表保存了所提供文本，不证明原平台全文完整。
- 自动 HTML 提取保守标为 `partial`；图片缺失、截断或缺少字幕会列在 missing。
- 模拟样本永远不计真实样本数；未执行的网络样本也不计入。
- 自动结果默认 `reviewed=false`。只有逐样本核对来源、范围和结果后才能在批次的 `observations` 中提供人工核验记录（字段见 contracts.ts）；这是本地人工证据记录，不是平台认证。
- 某条路径至少 10 个真实唯一样本、全部通过且审核，才可能标为已验证。手动提供内容始终属于需本机操作；正文能力不会升级收藏列表或增量同步能力。
- `unsupported` 不能从单次网络失败推断。本工具缺证据时使用待验证。

## 文档

- 产品设计：`docs/2026-12-29-mobile-knowledge-product-design.md`
- 实施计划：`docs/superpowers/plans/2026-12-29-collection-ingestion-validation.md`
- 官方资料与接入边界：`docs/validation/connector-evidence.md`
- 本轮结果：`docs/validation/ingestion-results.md`
- 执行记录：`docs/validation/execution-ledger.md`

## 现有能力复用

视频处理优先采用已有字幕或现有 Video Understanding 工具；图片文字优先接成熟 OCR。开发期 skill 与正式产品可部署接口分开评估，具体边界见 [复用方案](docs/validation/skill-reuse.md)。当前尚未处理真实视频；手机优先界面已连接后台解析和持久化任务队列；平台字幕自动获取仍未实现。

报告分别统计链接记录、部分正文、完整输入正文与正文失败。原始链接及跳转后的链接仅保存在 materials.private.json；跨平台跳转标记 source_changed，不计入原平台成功证据。远程纯文字也保守标记 partial。


## AI 后端接入（2026-12-29）

已增加本地 Ollama / 云端兼容 API 适配、摘要与分类建议、带出处的 AI 问答。默认禁用，需选择并配置真实模型后使用。原文关键词检索保留。正文保存到本机数据库，不是云端多用户产品。

参见 [AI 配置与边界](docs/ai-setup.md)。.env.example 提供配置模板，切勿提交或公开真实 .env。

## 统一导入

点击“添加收藏”打开导入中心，支持批量网页链接、RSS/Atom与OPML、书签HTML、文章HTML、Markdown、TXT、PDF文字层、拾知剪藏文件。可自动调用已配置AI保存摘要和标签。资料卡支持原始封面及文字封面回退。

浏览器剪藏扩展位于 `browser-extension/`，需要在Chrome/Edge手动加载。新版本首次配置设备凭证后，点击图标直接收下，失败可重试。快速收集页位于 `/capture`，设备管理位于 `/capture-settings.html`。详见 [快速收集说明](docs/quick-capture.md) 和 [导入说明](docs/import-guide.md)。RSS定时更新由后端执行，关闭网页后继续；本机服务必须保持启动。账号收藏同步尚未实现。

## 本机持久化与后台处理

`npm run dev` 使用 `.local/knowledge/library.sqlite`。链接、文件和RSS任务在数据库中排队，正文与AI分析分阶段保存，重启后恢复。浏览器只提交和查看任务。可在“内容来源与连接”中导出/合并恢复JSON；启动时按天保存数据库快照。详情见 [导入与数据说明](docs/import-guide.md)。

云端部署准备：目标为 Vercel + Supabase，当前应用仍使用本机 SQLite，尚未上线。配置与迁移边界见 [接入说明](docs/vercel-supabase.md)。
