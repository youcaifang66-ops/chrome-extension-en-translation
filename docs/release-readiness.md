# 发布就绪清单

更新日期：2026-08-21

## 已完成的自动化验收

- Manifest V3 仅声明 `activeTab`、`scripting`、`storage` 与 `sidePanel` 权限；网关访问仅限本地开发地址 `http://127.0.0.1:8787/*`。
- Manifest 的工具栏 `action` 不包含 `default_popup`；点击扩展图标直接打开或聚焦全高 Side Panel。
- 扩展页面 CSP 为 `script-src 'self'; object-src 'self';`。
- 模型 API Key 仅从服务端环境变量读取；构建产物已扫描，未发现 `TRANSLATION_API_KEY` 或测试密钥文本。
- 正文和图片 URL 仅接受 HTTP(S) 协议；`javascript:`、`data:` 等不可信图片地址会被剔除。
- 网关请求具备 45 秒超时；用户取消与超时分别处理，均不会覆盖最近成功结果。
- 已覆盖 Service Worker 重启后的会话恢复、提取失败、网关失败、取消和下载内容一致性。

## 已知限制

- 付费墙、登录后内容、跨域 iframe 与被浏览器限制注入的页面无法提取正文。
- 图片可能受 CDN 防盗链或过期 URL 限制，Markdown 会保留原图 URL，但无法保证后续仍可访问。
- 极端动态页面若在用户触发后尚未渲染出正文，可能被判定为“未识别到文章正文”。
- 当前扩展 Manifest 仅允许本地开发网关；发布前必须根据实际 HTTPS 网关域名更新 host permission，并在服务端配置对应的扩展 Origin 白名单。
- `md-wx` 的传递依赖 `prismjs` 目前存在 4 个中危审计项，`npm audit` 报告为无可用修复版本；发布前应持续跟踪上游修复或评估替代版本。

## 发布前仍需人工验收

- 在 `server/.env` 中配置 Qwen 兼容网关、模型、API Key 及实际扩展 Origin。
- 在 Chrome 开发者模式加载 `dist`，确认点击扩展图标不出现 popup、侧栏占满可用高度，并使用至少一个可公开访问的英文文章完成“侧栏启动 → 提取 → 流式翻译 → 重开侧栏 → 下载”的冒烟测试。
- 检查扩展 Service Worker、侧栏和目标网页控制台没有错误，并人工确认下载文件中的图片 Markdown 与侧栏结果一致。
