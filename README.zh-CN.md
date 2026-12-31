# dsh-web-search-free

[English](./README.md) | 简体中文

一个用于 **DeepSeek Harness（dsh）** 的**免费、多后端**网页搜索提供者插件。
内置六个无需密钥的搜索后端，可选用其中的任意一个作为内置 `web_search` 工具的搜索来源
——无需 API 密钥、无需本地网关、无需任何凭据。

## 支持的后端

| 标识 | 显示名 | 来源 | 需要配置 |
|---|---|---|---|
| `bing` | Bing（免费） | 抓取 Bing 网页结果 | 否 |
| `duckduckgo` | DuckDuckGo（免费） | 抓取 DuckDuckGo 网页结果 | 否 |
| `searxng` | SearXNG（免费） | 查询 SearXNG 实例的 JSON API | 设置 `searxng.baseURL` 为可达实例 |
| `startpage` | Startpage（免费） | 抓取 Startpage 网页结果 | 否 |
| `brave` | Brave Search（免费） | 抓取 Brave 搜索网页结果 | 否 |
| `mojeek` | Mojeek（免费） | 抓取 Mojeek 网页结果 | 否 |

插件加载时会注册所有启用的后端；profile 通过 `web.searchProvider` 指定 `web_search` 使用哪一个。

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
（六个后端中任意一个）。

## 配置项

这些配置位于插件行 `web-search-free` 的 `cordis.patch.yml` 中：

| 字段 | 默认值 | 含义 |
|---|---|---|
| `backends` | `[bing, duckduckgo, searxng, startpage, brave, mojeek]` | 注册哪些后端 |
| `maxResults` | `10` | 每次搜索的结果数（上限 10） |
| `timeoutMs` | `15000` | 抓取超时（毫秒） |
| `userAgent` | 桌面版 Chrome UA | 每次请求发送的 `User-Agent` |
| `bing.baseURL` | `https://cn.bing.com/search` | Bing 搜索地址（查询串会追加） |
| `bing.market` | `cn` | Bing 区域：`cn`（国内版，默认）或 `global`（国际版 `www.bing.com`） |
| `duckduckgo.baseURL` | `https://html.duckduckgo.com/html/` | DuckDuckGo 搜索地址 |
| `searxng.baseURL` | `https://searx.be` | SearXNG 实例地址 |
| `startpage.baseURL` | `https://www.startpage.com/sp/search` | Startpage 搜索地址 |
| `brave.baseURL` | `https://search.brave.com/search` | Brave 搜索地址 |
| `mojeek.baseURL` | `https://www.mojeek.com/search` | Mojeek 搜索地址 |

## 限制

- HTML 后端（Bing、DuckDuckGo、Startpage、Brave、Mojeek）解析的是站点当前布局；标记结构变化可能使其失效。
- 属于页面抓取而非官方 API——大量使用可能被限流或封禁。
- `searxng` 需要一个从你的网络可达的实例；把 `searxng.baseURL` 设为一个可达的即可。
- 所有后端都不返回 `publishedAt`。
