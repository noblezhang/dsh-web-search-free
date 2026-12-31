# dsh-web-search-bing

[English](./README.md) | 简体中文

一个用于 **DeepSeek Harness（dsh）** 的**免费、无需密钥**的网页搜索提供者插件。

它直接抓取 **Bing** 的 HTML 结果，并注册为 `ctx.web` 搜索接缝（seam）中的一个提供者，
因此内置的 `web_search` 工具在**没有 API 密钥、没有本地网关、没有 DeepSeek 凭据**的情况下也能工作
——包括在 DuckDuckGo 和公共 SearXNG 实例不可达的网络环境（例如中国大陆）。

## 工作原理

- 通过 `ctx.web.registerSearchProvider` 注册 id 为 `bing` 的搜索提供者。
- 请求 `https://cn.bing.com/search?q=...&count=...`，并把自然结果
  `<li class="b_algo">` 解析为 `{ url, title, snippet }` 来源。
- 响应调用方的 `AbortSignal`；结果数量上限由 dsh 的 web 接缝统一约束。
- 零运行时依赖；使用 Node 内置的全局 `fetch`。

## 安装

在 dsh 中从本仓库安装 bundle，然后把它选为搜索提供者：

```bash
dsh plugin --profile desktop add github:noblezhang/dsh-web-search-bing
```

再在 profile 的 `cordis.patch.yml` 中设置提供者：

```yaml
- id: web
  name: "@deepseek-ai/dsh-web"
  config:
    fetchProvider: http
    searchProvider: bing
```

或者在 **插件 > 内置插件设置 > Web 搜索与抓取** 的「搜索」里选择
**Bing 网页搜索（免费）**。

## 配置项

| 字段 | 默认值 | 含义 |
|---|---|---|
| `baseURL` | `https://cn.bing.com/search` | Bing 搜索地址（查询串会追加） |
| `maxResults` | `10` | 每次搜索的结果数（上限 10） |
| `timeoutMs` | `15000` | 抓取超时（毫秒） |
| `userAgent` | 桌面版 Chrome UA | 每次请求发送的 `User-Agent` |

## 限制

- 解析的是 Bing 当前的 HTML 布局；Bing 标记结构变化可能使其失效。
- 属于页面抓取而非官方 API——大量使用可能被限流或封禁。
- 不返回 `publishedAt`（抓取视图里 Bing 未提供）。
