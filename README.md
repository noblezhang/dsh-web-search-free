# dsh-web-search-free

[Chinese](./README.zh-CN.md) | English

A free, multi-backend web search provider plugin for **DeepSeek Harness (dsh)**.
It ships four no-key search backends and lets you pick which one the built-in
`web_search` tool uses — no API key, no local gateway, no credentials.

## Backends

| Id | Display name | Source | Needs configuration |
|---|---|---|---|
| `bing` | Bing (free) | Scrapes Bing HTML results | No |
| `duckduckgo` | DuckDuckGo (free) | Scrapes DuckDuckGo Lite HTML results | No |
| `searxng` | SearXNG (free) | Queries a SearXNG instance JSON API | Set `searxng.baseURL` to a reachable instance with `format=json` enabled (default `https://searxng.world`) |
| `startpage` | Startpage (free) | Scrapes Startpage HTML results; solves Startpage's Anubis proof-of-work challenge automatically | No |

All enabled backends are registered when the plugin loads. The profile picks
the one `web_search` uses through `web.searchProvider`.

## Removed backends (1.3.0)

Earlier versions also shipped `brave` and `mojeek`. Both were removed in 1.3.0
because they could not return real results on the networks we tested. They are
no longer registered; `brave` and `mojeek` in the `backends` config are ignored.

- **Brave Search** — every search request returned **HTTP 429** with a
  JavaScript-required captcha page ("Your request has been flagged as being
  suspicious and Brave Search decided to schedule a captcha for you") and no
  search results. Tested on multiple networks/VPN exits (including Canada) and
  with different User-Agents, headers, and cookies fetched from the Brave home
  page — same result. The 429 is rate limiting/captcha on the exit IP, not a
  parser problem; the captcha is not bypassed.
- **Mojeek** — on some networks it is unreachable (connection timeout or
  `ECONNRESET`). On the Canadian route it is reachable, but every search
  returns **HTTP 200 with an ALTCHA CAPTCHA page** (title `Captcha`; challenge
  `PBKDF2/SHA-256`, cost 8000, 128-bit `keyPrefix`) instead of results. Solving
  that proof-of-work would need ~2^128 attempts and it is a captcha mechanism,
  so it is not solved or bypassed.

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
the backend under **Search** (any of the four backends).

## Configuration

These options live on the plugin row (`web-search-free`) in `cordis.patch.yml`:

| Field | Default | Meaning |
|---|---|---|
| `backends` | `[bing, duckduckgo, searxng, startpage]` | Which backends to register |
| `maxResults` | `10` | Results per search (capped at 10) |
| `timeoutMs` | `15000` | Fetch timeout in ms |
| `maxResponseBytes` | `5000000` | Maximum response body size in bytes; larger responses are rejected |
| `userAgent` | a desktop Chrome UA | `User-Agent` sent with each request |
| `bing.baseURL` | `https://cn.bing.com/search` | Bing search URL (query is appended) |
| `bing.market` | `cn` | Bing region: `cn` (domestic China site, default) or `global` (international `www.bing.com`) |
| `duckduckgo.baseURL` | `https://lite.duckduckgo.com/lite/` | DuckDuckGo search URL (Lite endpoint; the classic `html.duckduckgo.com` endpoint often returns an anti-bot challenge) |
| `searxng.baseURL` | `https://searxng.world` | SearXNG instance base URL (must allow `format=json`) |
| `startpage.baseURL` | `https://www.startpage.com/sp/search` | Startpage search URL |

## Limits

- HTML backends (Bing, DuckDuckGo, Startpage) parse the site's current layout; markup
  changes can break them.
- Scraping is not an official API — heavy use may be rate-limited or blocked.
- Search engines increasingly serve anti-bot challenge pages. Startpage's Anubis proof-of-work
  is solved automatically (the plugin does the same SHA-256 work as the page's own JavaScript).
  Captcha-style challenges are **not** solved. When a backend returns no results and the page is
  a challenge, the plugin reports an error instead of returning an empty list.
- Brave Search and Mojeek are not included (see [Removed backends](#removed-backends-130)).
  Unknown backend ids in the `backends` config are ignored.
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
