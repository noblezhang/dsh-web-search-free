# dsh-web-search-free

[Chinese](./README.zh-CN.md) | English

A free, multi-backend web search provider plugin for **DeepSeek Harness (dsh)**.
It ships six no-key search backends and lets you pick which one the built-in
`web_search` tool uses — no API key, no local gateway, no credentials.

## Backends

| Id | Display name | Source | Needs configuration |
|---|---|---|---|
| `bing` | Bing (free) | Scrapes Bing HTML results | No |
| `duckduckgo` | DuckDuckGo (free) | Scrapes DuckDuckGo Lite HTML results | No |
| `searxng` | SearXNG (free) | Queries a SearXNG instance JSON API | Set `searxng.baseURL` to a reachable instance with `format=json` enabled (default `https://searxng.world`) |
| `startpage` | Startpage (free) | Scrapes Startpage HTML results; solves Startpage's Anubis proof-of-work challenge automatically | No |
| `brave` | Brave Search (free) | Scrapes Brave Search HTML results | No |
| `mojeek` | Mojeek (free) | Scrapes Mojeek HTML results | No |

All enabled backends are registered when the plugin loads. The profile picks
the one `web_search` uses through `web.searchProvider`.

## How it works

- Registers each enabled backend as a search provider via `ctx.web.registerSearchProvider`.
- Fetches results and parses them into `{ url, title, snippet }` sources.
- Honors the caller's `AbortSignal`; the dsh web seam enforces the result bound.
- No bundled runtime dependencies; uses Node's global `fetch` and the `schemastery` package that DeepSeek Harness provides (for the settings schema).

## Install

In dsh, install the bundle from this repository:

```bash
dsh plugin --profile desktop add github:noblezhang/dsh-web-search-free
```

Then pick the backend in the profile's `cordis.patch.yml`:

```yaml
- id: web
  name: "@deepseek-ai/dsh-web"
  config:
    fetchProvider: http
    searchProvider: bing
```

Or use **Plugins > Built-in plugin settings > Web search and fetch** and choose
the backend under **Search** (any of the six backends).

## Configuration

These options live on the plugin row (`web-search-free`) in `cordis.patch.yml`:

| Field | Default | Meaning |
|---|---|---|
| `backends` | `[bing, duckduckgo, searxng, startpage, brave, mojeek]` | Which backends to register |
| `maxResults` | `10` | Results per search (capped at 10) |
| `timeoutMs` | `15000` | Fetch timeout in ms |
| `maxResponseBytes` | `5000000` | Maximum response body size in bytes; larger responses are rejected |
| `userAgent` | a desktop Chrome UA | `User-Agent` sent with each request |
| `bing.baseURL` | `https://cn.bing.com/search` | Bing search URL (query is appended) |
| `bing.market` | `cn` | Bing region: `cn` (domestic China site, default) or `global` (international `www.bing.com`) |
| `duckduckgo.baseURL` | `https://lite.duckduckgo.com/lite/` | DuckDuckGo search URL (Lite endpoint; the classic `html.duckduckgo.com` endpoint often returns an anti-bot challenge) |
| `searxng.baseURL` | `https://searxng.world` | SearXNG instance base URL (must allow `format=json`) |
| `startpage.baseURL` | `https://www.startpage.com/sp/search` | Startpage search URL |
| `brave.baseURL` | `https://search.brave.com/search` | Brave Search URL |
| `mojeek.baseURL` | `https://www.mojeek.com/search` | Mojeek search URL |

## Limits

- HTML backends (Bing, DuckDuckGo, Startpage, Brave, Mojeek) parse the site's current layout; markup
  changes can break them.
- Scraping is not an official API — heavy use may be rate-limited or blocked.
- Search engines increasingly serve anti-bot challenge pages. Startpage's Anubis proof-of-work
  is solved automatically (the plugin does the same SHA-256 work as the page's own JavaScript).
  Captcha-style challenges are **not** solved: Brave may return HTTP 429 and a captcha page on
  some networks/VPN exits, and Mojeek may be unreachable or return its ALTCHA CAPTCHA page on
  some networks. When a backend returns no results and the page is a challenge, the plugin
  reports an error instead of returning an empty list.
- `searxng` needs an instance reachable from your network; set `searxng.baseURL`
  to one that is.
- No backend returns `publishedAt`.

## Testing

Offline unit tests (no network, no API keys):

```bash
npm install
npm test
```

Live smoke test against the real search sites (network-dependent; run it when you want to
check which backends are reachable from your current network):

```bash
npm run test:live
```
