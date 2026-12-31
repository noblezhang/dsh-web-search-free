# dsh-web-search-bing

[Chinese](./README.zh-CN.md) | English

A free, no-key web search provider plugin for **DeepSeek Harness (dsh)**.

It scrapes **Bing**'s HTML results directly and registers a provider into the
`ctx.web` search seam, so the built-in `web_search` tool works with no API key,
no local gateway, and no DeepSeek credentials — including from networks where
DuckDuckGo and public SearXNG instances are unreachable (for example mainland
China).

## How it works

- Registers a search provider with id `bing` via `ctx.web.registerSearchProvider`.
- Fetches `https://cn.bing.com/search?q=...&count=...` and parses organic
  `<li class="b_algo">` results into `{ url, title, snippet }` sources.
- Honors the caller's `AbortSignal`; the dsh web seam enforces the result bound.
- Zero runtime dependencies; uses Node's global `fetch`.

## Install

In dsh, install the bundle from this repository, then select it as the search
provider:

```bash
dsh plugin --profile desktop add github:noblezhang/dsh-web-search-bing
```

Then set the provider in the profile's `cordis.patch.yml`:

```yaml
- id: web
  name: "@deepseek-ai/dsh-web"
  config:
    fetchProvider: http
    searchProvider: bing
```

Or use **Plugins > Built-in plugin settings > Web search and fetch** and choose
the **Bing** search provider under **Search**.

## Configuration

| Field | Default | Meaning |
|---|---|---|
| `baseURL` | `https://cn.bing.com/search` | Bing search URL (query is appended) |
| `maxResults` | `10` | Results per search (capped at 10) |
| `timeoutMs` | `15000` | Fetch timeout in ms |
| `userAgent` | a desktop Chrome UA | `User-Agent` sent with each request |

## Limits

- Parses Bing's current HTML layout; Bing markup changes can break it.
- Scraping is not an official API — heavy use may be rate-limited or blocked.
- No `publishedAt` is returned (Bing pages don't expose it in the scraped view).
