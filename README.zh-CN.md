# dsh-web-search-free

[English](./README.md) | 简体中文

一个用于 **DeepSeek Harness（dsh）** 的**免费、多后端**网页搜索提供者插件。
内置四个无需密钥的搜索后端，可选用其中的任意一个作为内置 `web_search` 工具的搜索来源
——无需 API 密钥、无需本地网关、无需任何凭据。

## 支持的后端

| 标识 | 显示名 | 来源 | 需要配置 |
|---|---|---|---|
| `bing` | Bing（免费） | 抓取 Bing 网页结果 | 否 |
| `duckduckgo` | DuckDuckGo（免费） | 抓取 DuckDuckGo Lite 网页结果 | 否 |
| `searxng` | SearXNG（免费） | 查询 SearXNG 实例的 JSON API | 设置 `searxng.baseURL` 为可达且启用 `format=json` 的实例（默认 `https://searxng.world`） |
| `startpage` | Startpage（免费） | 抓取 Startpage 网页结果；自动完成 Startpage 的 Anubis 工作量证明挑战 | 否 |

插件加载时会注册所有启用的后端；profile 通过 `web.searchProvider` 指定 `web_search` 使用哪一个。

## 已移除的后端（1.3.0）

早期版本还包含 `brave` 和 `mojeek`。这两个后端在 1.3.0 中被移除，原因是在我们测试过的网络中它们都无法返回真实结果。现在它们不再被注册，`backends` 配置中的 `brave` 和 `mojeek` 会被忽略。

- **Brave Search** —— 每次搜索请求都返回 **HTTP 429** 和一个要求 JavaScript 的验证码页面（“Your request has been flagged as being suspicious and Brave Search decided to schedule a captcha for you”），没有任何搜索结果。在多个网络环境下测试过，也换过不同的 User-Agent、请求头以及从 Brave 首页获取的 cookie —— 结果相同。HTTP 429 是网络请求被限流/触发验证码，不是解析器问题；该验证码不会被绕过。
- **Mojeek** —— 在部分网络中不可达（连接超时或 `ECONNRESET`）。在部分网络下可以连上，但每次搜索都返回 **HTTP 200 的 ALTCHA 验证码页面**（标题 `Captcha`；挑战为 `PBKDF2/SHA-256`、cost 8000、128 位 `keyPrefix`）而不是搜索结果。求解该工作量证明需要约 2^128 次尝试，且它属于验证码机制，因此没有求解或绕过。

## 工作原理

- 通过 `ctx.web.registerSearchProvider` 注册每个启用的后端。
- 请求搜索结果并解析为 `{ url, title, snippet }` 来源。
- 响应调用方的 `AbortSignal`；结果数量上限由 dsh 的 web 接缝统一约束。
- 无捆绑的运行时依赖；使用 Node 内置的全局 `fetch` 与 DeepSeek Harness 已提供的 `schemastery`（用于设置 schema）。

## 安装

在 dsh 中从本仓库安装 bundle：

```bash
dsh plugin --profile desktop add github:noblezhang/dsh-web-search-free
```

再在 profile 的 `cordis.patch.yml` 中指定后端：

```yaml
- id: web
  name: "@deepseek-ai/dsh-web"
  config:
    fetchProvider: http
    searchProvider: bing
```

或者在 **插件 > 内置插件设置 > Web 搜索与抓取** 的「搜索」里选择后端
（四个后端中任意一个）。

## 配置项

这些配置位于插件行 `web-search-free` 的 `cordis.patch.yml` 中：

| 字段 | 默认值 | 含义 |
|---|---|---|
| `backends` | `[bing, duckduckgo, searxng, startpage]` | 注册哪些后端 |
| `maxResults` | `10` | 每次搜索的结果数（上限 10） |
| `timeoutMs` | `15000` | 抓取超时（毫秒） |
| `maxResponseBytes` | `5000000` | 响应体大小上限（字节），超过则拒绝 |
| `userAgent` | 桌面版 Chrome UA | 每次请求发送的 `User-Agent` |
| `bing.baseURL` | `https://cn.bing.com/search` | Bing 搜索地址（查询串会追加） |
| `bing.market` | `cn` | Bing 端点预设：`cn` 使用 `https://cn.bing.com/search`（默认），`global` 使用 `https://www.bing.com/search` |
| `duckduckgo.baseURL` | `https://lite.duckduckgo.com/lite/` | DuckDuckGo 搜索地址（Lite 端点；经典 `html.duckduckgo.com` 端点常返回反爬验证页） |
| `searxng.baseURL` | `https://searxng.world` | SearXNG 实例地址（需允许 `format=json`） |
| `startpage.baseURL` | `https://www.startpage.com/sp/search` | Startpage 搜索地址 |

## 限制

- HTML 后端（Bing、DuckDuckGo、Startpage）解析的是站点当前布局；标记结构变化可能使其失效。
- 属于页面抓取而非官方 API——大量使用可能被限流或封禁。
- 搜索引擎越来越多地返回反爬挑战页。Startpage 的 Anubis 工作量证明会自动求解（插件执行与该页面自身 JavaScript 相同的 SHA-256 计算）；**验证码式挑战不会被绕过**。当后端返回 0 条且页面是验证页时，插件会报错而不是返回空列表。
- Brave Search 和 Mojeek 不在插件中（详见[已移除的后端](#已移除的后端130)）。`backends` 配置中的未知后端标识会被忽略。
- `searxng` 需要一个从你的网络可达的实例；把 `searxng.baseURL` 设为一个可达的即可。
- 所有后端都不返回 `publishedAt`。

## 测试

离线单元测试（不联网、无需密钥）：

```bash
npm install
npm test
```

真实联网冒烟测试（依赖网络；用于确认当前网络下哪些后端可用）：

```bash
npm run test:live
```
