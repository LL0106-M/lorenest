# AI 接入与运行

现有页面已提供：保存正文并生成摘要/分类建议、采用主题、摘要另存笔记、AI 知识库问答、引用回看、连接检测。默认 AI_PROVIDER=disabled。没有配置真实模型之前，页面只显示未配置，原文检索仍可用。

## 本地模型

安装 Ollama 并下载你选定的本地模型后，把 .env.example 复制为 .env，设置：

```dotenv
AI_PROVIDER=ollama
AI_BASE_URL=http://127.0.0.1:11434
AI_MODEL=qwen3:4b
```

重新运行 `npm run dev`，在“内容来源与连接”中检测。代码不会自动下载模型。服务检查只验证可达/模型列表，首次真实摘要和问答成功才算模型联通验收完成。

## 云端兼容接口

```dotenv
AI_PROVIDER=compatible
AI_BASE_URL=https://服务商的地址/v1
AI_MODEL=实际模型ID
AI_API_KEY=实际密钥
```

地址必须 HTTPS；服务需支持 POST chat/completions、messages、response_format=json_object；连接检测使用 GET models（有的服务不提供列表，此时可能检测失败但实际生成可用）。密钥只在后端读取，.env 不对网页开放、不加入版本管理。不要把密钥发到聊天里。

## 数据处理

- 摘要：正文最多 20,000 字；超出提示拆分，不暗中截断全文。
- 问答：浏览器将当前范围的标题/正文/记录ID/演示标记发到本机后端；后端通过中文双字和英文词匹配，最多选择 8 段、每段 1,000 字给模型。不是向量或语义检索，未命中会明确说明。
- 指定单篇资料的泛化问题允许取该篇前 8,000 字；长文问答仅依据被检索/选取的片段，不承诺覆盖全文。
- 最近 3 轮 AI 对话作为上下文发送；切换资料范围时清空历史。历史回答不是来源证据。
- 云端配置会把上述选定片段/摘要全文和对话上下文发送给服务商；个人想法和来源URL不发送给模型。页面有数据去向提示。
- AI 的引用来源编号和逐字引文由后端校验；这不能证明 AI 每个推断都正确。界面保留核对提醒。
- 分类建议不直接写入；采用后仍需保存修改。摘要可另存笔记，保留来源和模型名。
- 正文保存到本机SQLite；后台队列可在关闭网页后继续分析。服务只绑定 127.0.0.1，无账号系统，不能直接作为公开多用户服务部署。

## 接口

GET /api/ai/status；POST /api/ai/check、/api/ai/analyze、/api/ai/chat。
POST 必须同源 Origin、application/json 和 X-Shizhi-Request: 1。请求最多 2 MiB；模型响应最多 256 KiB；模型生成超时 90 秒；同一服务仅执行一个生成请求。

参考协议：https://docs.ollama.com/api/chat 、 https://docs.ollama.com/api/tags 、 https://docs.ollama.com/api/openai-compatibility 。
