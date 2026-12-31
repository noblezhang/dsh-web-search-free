/**
 * @noblezhang/dsh-web-search-free
 *
 * A free, multi-backend web search provider plugin for the DeepSeek Harness
 * web seam (ctx.web). It ships six no-key backends and lets the profile
 * pick which one `web_search` uses:
 *
 *   - `bing`       — scrapes Bing HTML results (domestic `cn.bing.com` or global `www.bing.com`).
 *   - `duckduckgo` — scrapes DuckDuckGo HTML results.
 *   - `searxng`    — queries a SearXNG instance's JSON API.
 *   - `startpage`  — scrapes Startpage HTML results.
 *   - `brave`      — scrapes Brave Search HTML results.
 *   - `mojeek`     — scrapes Mojeek HTML results.
 *
 * None of them needs an API key or a local gateway. The set of enabled
 * backends is configurable (`backends`); the one the profile selects through
 * `web.searchProvider` answers `web_search`.
 *
 * @module @noblezhang/dsh-web-search-free
 */

import crypto from 'node:crypto'
import z from '@deepseek-ai/schemastery'

/** Cordis plugin name used by loader diagnostics. */
export const name = 'web-search-free'

/** The web seam this provider registers into. */
export const inject = ['web']

const DEFAULT_BACKENDS = ['bing', 'duckduckgo', 'searxng', 'startpage', 'brave', 'mojeek']

/**
 * Config schema so the dsh settings UI renders these options (for example the
 * `bing.market` enum as a dropdown). Field defaults are filled by schemastery
 * before `apply` runs; unknown fields (per-backend `baseURL` overrides) pass
 * through unchanged.
 */
export const Config = z.object({
  backends: z.array(z.string()).default(DEFAULT_BACKENDS),
  maxResults: z.number().default(10),
  timeoutMs: z.number().default(15000),
  maxResponseBytes: z.number().default(5000000),
  userAgent: z.string(),
  bing: z.object({
    market: z.union([z.const('cn'), z.const('global')]).default('cn'),
    baseURL: z.string(),
  }),
  duckduckgo: z.object({ baseURL: z.string() }),
  searxng: z.object({ baseURL: z.string() }),
  startpage: z.object({ baseURL: z.string() }),
  brave: z.object({ baseURL: z.string() }),
  mojeek: z.object({ baseURL: z.string() }),
})

const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'

const DEFAULT_MAX_RESPONSE_BYTES = 5000000

/** Decode a handful of common HTML entities, then any numeric ones. */
function decodeEntities(s) {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&ensp;/g, ' ')
    .replace(/&emsp;/g, ' ')
    .replace(/&ndash;/g, '–')
    .replace(/&mdash;/g, '—')
    .replace(/&#0183;/g, '·')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => {
      try { return String.fromCodePoint(parseInt(h, 16)) } catch { return ' ' }
    })
    .replace(/&#(\d+);/g, (_, d) => {
      try { return String.fromCodePoint(parseInt(d, 10)) } catch { return ' ' }
    })
}

/** Strip markup and collapse whitespace. */
function stripHtml(s) {
  return decodeEntities(
    s.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]*>/g, ' '),
  ).replace(/\s+/g, ' ').trim()
}

/** Combine the caller's signal with a hard timeout. */
function withTimeout(signal, ms) {
  const timer = AbortSignal.timeout(ms)
  return signal ? AbortSignal.any([signal, timer]) : timer
}

/**
 * Resolve a Bing result link to its real URL. Bing may wrap results in a
 * `/ck/a?...&u=a1<base64>` redirect; otherwise the href is already direct.
 */
export function resolveBingHref(href) {
  let h = decodeEntities(href)
  const m = h.match(/[?&]u=a1([^&]+)/)
  if (m) {
    try {
      const b64 = decodeURIComponent(m[1])
      const url = Buffer.from(b64, 'base64').toString('utf8')
      if (/^https?:/i.test(url)) return url
    } catch { /* fall through to the raw href */ }
  }
  if (/^https?:/i.test(h)) return h
  return null
}

/** Parse Bing HTML into { url, title, snippet } sources. */
export function parseBingHtml(html, limit) {
  const sources = []
  // Each organic result is a <li ... class="...b_algo..."> block; match the
  // opening tag regardless of attribute order or quote style.
  const starts = [...html.matchAll(/<li\b[^>]*\bclass=["'][^"']*\bb_algo\b[^"']*["'][^>]*>/gi)]
  for (let i = 0; i < starts.length; i++) {
    const block = html.slice(
      starts[i].index + starts[i][0].length,
      i + 1 < starts.length ? starts[i + 1].index : html.length,
    )
    const linkMatch = block.match(/<h2[^>]*>[\s\S]*?<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i)
    if (!linkMatch) continue
    const url = resolveBingHref(linkMatch[1])
    if (!url) continue
    const title = stripHtml(linkMatch[2])
    let snippet = ''
    const capMatch = block.match(/<p[^>]*>([\s\S]*?)<\/p>/i)
    if (capMatch) snippet = stripHtml(capMatch[1])
    sources.push({ url, title, snippet })
    if (sources.length >= limit) break
  }
  return sources
}

/**
 * Resolve a DuckDuckGo result link. DDG wraps organic links in a
 * `//duckduckgo.com/l/?uddg=<encoded>` redirect; decode it when present.
 */
export function resolveDuckDuckGoHref(href) {
  let h = decodeEntities(href)
  const m = h.match(/[?&]uddg=([^&]+)/)
  if (m) {
    try {
      const url = decodeURIComponent(m[1])
      if (/^https?:/i.test(url)) return url
    } catch { /* fall through to the raw href */ }
  }
  if (/^https?:/i.test(h)) return h
  return null
}

/** Parse DuckDuckGo HTML into { url, title, snippet } sources. */
export function parseDuckDuckGoHtml(html, limit) {
  const sources = []
  const blocks = html.split(/<div class="result/).slice(1)
  for (const block of blocks) {
    // Match <a> whose class list contains result__a, whatever the attribute order.
    let linkMatch = block.match(/<a\b[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i)
    if (!linkMatch) linkMatch = block.match(/<a\b[^>]*href="([^"]+)"[^>]*class="[^"]*result__a[^"]*"[^>]*>([\s\S]*?)<\/a>/i)
    if (!linkMatch) continue
    const url = resolveDuckDuckGoHref(linkMatch[1])
    if (!url) continue
    const title = stripHtml(linkMatch[2])
    let snippet = ''
    const sMatch = block.match(/<a\b[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>/i)
    if (sMatch) {
      snippet = stripHtml(sMatch[1])
    } else {
      const sMatch2 = block.match(/<a\b[^>]*href="[^"]+"[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>/i)
      if (sMatch2) snippet = stripHtml(sMatch2[1])
    }
    sources.push({ url, title, snippet })
    if (sources.length >= limit) break
  }
  return sources
}

/**
 * Parse DuckDuckGo Lite HTML into { url, title, snippet } sources.
 * The Lite endpoint uses a table layout: `<a class='result-link' href=...>Title</a>`
 * followed by `<td class='result-snippet'>...</td>`.
 */
export function parseDuckDuckGoLiteHtml(html, limit) {
  const sources = []
  const anchors = [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)]
  for (let i = 0; i < anchors.length; i++) {
    const attrs = anchors[i][1]
    if (!/class=['"][^'"]*\bresult-link\b[^'"]*['"]/i.test(attrs)) continue
    const hrefMatch = attrs.match(/href=['"]([^'"]+)['"]/i)
    if (!hrefMatch) continue
    const url = resolveDuckDuckGoHref(hrefMatch[1])
    if (!url) continue
    const title = stripHtml(anchors[i][2])
    let snippet = ''
    const nextStart = i + 1 < anchors.length ? anchors[i + 1].index : html.length
    const segment = html.slice(anchors[i].index + anchors[i][0].length, nextStart)
    const sMatch = segment.match(/<td[^>]*class=['"][^'"]*result-snippet[^'"]*['"][^>]*>([\s\S]*?)<\/td>/i)
    if (sMatch) snippet = stripHtml(sMatch[1])
    sources.push({ url, title, snippet })
    if (sources.length >= limit) break
  }
  return sources
}

/** Parse a SearXNG JSON response into { url, title, snippet } sources. */
export function parseSearXNGJson(json, limit) {
  const sources = []
  const results = Array.isArray(json && json.results) ? json.results : []
  for (const r of results) {
    if (!r || typeof r.url !== 'string' || !/^https?:/i.test(r.url)) continue
    sources.push({
      url: r.url,
      title: (typeof r.title === 'string' ? r.title : '').trim(),
      snippet: (typeof r.content === 'string' ? r.content : '').trim(),
    })
    if (sources.length >= limit) break
  }
  return sources
}

/** Parse Startpage HTML into { url, title, snippet } sources. */
export function parseStartpageHtml(html, limit) {
  const sources = []
  // Split on result containers regardless of the exact class list.
  const blocks = html.split(/<div\b[^>]*\bclass=["'][^"']*\bresult\b[^"']*["'][^>]*>/i).slice(1)
  for (const block of blocks) {
    // Startpage's title anchor carries the `result-link` class; the first
    // anchor in a block may be a display-URL or tracking (ad) link.
    let linkMatch = block.match(/<a\b[^>]*class=["'][^"']*\bresult-link\b[^"']*["'][^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i)
    if (!linkMatch) linkMatch = block.match(/<a\b[^>]*href=["']([^"']+)["'][^>]*class=["'][^"']*\bresult-link\b[^"']*["'][^>]*>([\s\S]*?)<\/a>/i)
    if (!linkMatch) continue
    const url = decodeEntities(linkMatch[1])
    if (!/^https?:/i.test(url)) continue
    const title = stripHtml(linkMatch[2])
    if (!title) continue
    let snippet = ''
    const sMatch = block.match(/<p[^>]*class=["'][^"']*(?:description|snippet)[^"']*["'][^>]*>([\s\S]*?)<\/p>/i)
    if (sMatch) snippet = stripHtml(sMatch[1])
    sources.push({ url, title, snippet })
    if (sources.length >= limit) break
  }
  return sources
}

/** Parse Brave Search HTML into { url, title, snippet } sources. */
export function parseBraveHtml(html, limit) {
  const sources = []
  // Split only on the result container, not on "snippet-description".
  const blocks = html.split(/<div class="snippet(?=[\s">])/).slice(1)
  for (const block of blocks) {
    let linkMatch = block.match(/<a\b[^>]*class="[^"]*(?:heading|title)[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i)
    if (!linkMatch) linkMatch = block.match(/<a\b[^>]*href="([^"]+)"[^>]*class="[^"]*(?:heading|title)[^"]*"[^>]*>([\s\S]*?)<\/a>/i)
    if (!linkMatch) continue
    const url = decodeEntities(linkMatch[1])
    if (!/^https?:/i.test(url)) continue
    const title = stripHtml(linkMatch[2])
    if (!title) continue
    let snippet = ''
    const sMatch = block.match(/<div[^>]*class="[^"]*snippet-description[^"]*"[^>]*>([\s\S]*?)<\/div>/i)
    if (sMatch) snippet = stripHtml(sMatch[1])
    sources.push({ url, title, snippet })
    if (sources.length >= limit) break
  }
  return sources
}

/** Parse Mojeek HTML into { url, title, snippet } sources. */
export function parseMojeekHtml(html, limit) {
  const sources = []
  const blocks = html.split(/<li class="result/).slice(1)
  for (const block of blocks) {
    let linkMatch = block.match(/<a\b[^>]*class="[^"]*title[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i)
    if (!linkMatch) linkMatch = block.match(/<a\b[^>]*href="([^"]+)"[^>]*class="[^"]*title[^"]*"[^>]*>([\s\S]*?)<\/a>/i)
    if (!linkMatch) continue
    const url = decodeEntities(linkMatch[1])
    if (!/^https?:/i.test(url)) continue
    const title = stripHtml(linkMatch[2])
    if (!title) continue
    let snippet = ''
    const sMatch = block.match(/<p[^>]*class="[^"]*\bs\b[^"]*"[^>]*>([\s\S]*?)<\/p>/i)
    if (sMatch) snippet = stripHtml(sMatch[1])
    sources.push({ url, title, snippet })
    if (sources.length >= limit) break
  }
  return sources
}

/** Shared per-request plumbing for the HTML/JSON backends. */
async function runFetch(url, userAgent, timeoutMs, signal, accept = '*/*') {
  let res
  try {
    res = await fetch(url, {
      signal: withTimeout(signal, timeoutMs),
      headers: {
        'User-Agent': userAgent,
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
        'Accept': accept,
      },
    })
  } catch (e) {
    if (e && (e.name === 'AbortError' || e.name === 'TimeoutError')) throw e
    const cause = e && e.cause && (e.cause.code || e.cause.message)
    throw new Error(`web-search-free: request to ${url} failed${cause ? ` (${cause})` : ''}`, { cause: e })
  }
  if (!res.ok) {
    const hint = res.status === 429 ? ' (rate limited or captcha challenge; try again later)' : ''
    throw new Error(`web-search-free: HTTP ${res.status}${hint} from ${url}`)
  }
  return res
}

/** Read a response body as text, aborting if it exceeds `maxBytes`. */
async function readTextLimited(res, maxBytes) {
  const limit = Number.isFinite(maxBytes) && maxBytes > 0 ? maxBytes : DEFAULT_MAX_RESPONSE_BYTES
  if (!res.body) return ''
  const reader = res.body.getReader()
  const chunks = []
  let total = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > limit) {
        try { await reader.cancel() } catch { /* ignore */ }
        throw new Error(`web-search-free: response body exceeded ${limit} bytes`)
      }
      chunks.push(Buffer.from(value))
    }
  } finally {
    try { reader.releaseLock() } catch { /* ignore */ }
  }
  return Buffer.concat(chunks).toString('utf8')
}

function baseConfig(config, id, defaults) {
  const own = config[id] || {}
  const maxResults = Number(config.maxResults)
  const timeoutMs = Number(config.timeoutMs)
  const maxResponseBytes = Number(config.maxResponseBytes)
  return {
    maxResults: Math.max(1, Math.min(Number.isFinite(maxResults) && maxResults > 0 ? Math.floor(maxResults) : 10, 10)),
    timeoutMs: Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 15000,
    maxResponseBytes: Number.isFinite(maxResponseBytes) && maxResponseBytes > 0 ? maxResponseBytes : DEFAULT_MAX_RESPONSE_BYTES,
    userAgent: config.userAgent || DEFAULT_USER_AGENT,
    baseURL: own.baseURL || defaults.baseURL,
  }
}

/* ------------------------------------------------------------------ *
 * Startpage uses Anubis (https://anubis.techaro.lol) proof-of-work.
 * The browser solves sha256(randomData + nonce) until the hex digest
 * starts with `difficulty` zero nibbles, then submits the result to
 * /api/pass-challenge. We do the same here; the site's own JS does
 * exactly this. Captcha-style challenges are NOT solved.
 * ------------------------------------------------------------------ */

function addSetCookie(jar, setCookie) {
  const kv = String(setCookie).split(';')[0].trim()
  const eq = kv.indexOf('=')
  if (eq > 0) jar.set(kv.slice(0, eq), kv)
}

function jarHeader(jar) {
  return [...jar.values()].join('; ')
}

function absorbSetCookies(jar, res) {
  if (typeof res.headers.getSetCookie !== 'function') return
  for (const c of res.headers.getSetCookie()) addSetCookie(jar, c)
}

/** Parse and solve an Anubis proof-of-work challenge embedded in a page. */
export function solveAnubisChallenge(html) {
  const m = html.match(/<script id="anubis_challenge"[^>]*>([\s\S]*?)<\/script>/i)
  if (!m) return null
  let parsed
  try { parsed = JSON.parse(m[1]) } catch { return null }
  const rules = parsed && parsed.rules
  const ch = parsed && parsed.challenge
  if (!rules || !ch || typeof ch.randomData !== 'string' || !ch.id) return null
  const difficulty = Number(rules.difficulty)
  if (!Number.isFinite(difficulty) || difficulty < 0 || difficulty > 12) return null
  const prefix = '0'.repeat(difficulty)
  const started = Date.now()
  let nonce = 0
  let hash = ''
  for (;;) {
    hash = crypto.createHash('sha256').update(ch.randomData + nonce).digest('hex')
    if (hash.startsWith(prefix)) break
    nonce++
    if (Date.now() - started > 10000) return null
  }
  return {
    id: ch.id,
    response: hash,
    nonce,
    elapsedTime: Date.now() - started,
  }
}

function looksLikeAnubis(html) {
  return /anubis_challenge|anubis_version/i.test(html)
}

/** True when the response body looks like an anti-bot / challenge page. */
function looksLikeChallenge(html) {
  return /anubis_challenge|anubis_version|challenge-platform|cf-chl|unusual traffic|verify you are human|are you a robot|security check|\bcaptcha\b/i.test(html)
}

/**
 * Parse an HTML response. If the parser found nothing and the page looks like
 * an anti-bot challenge (Anubis, captcha, "unusual traffic"), throw a clear
 * error instead of silently returning an empty result set.
 */
function parseHtmlResults(parser, html, limit, id) {
  const sources = parser(html, limit)
  if (sources.length === 0 && looksLikeChallenge(html)) {
    throw new Error(`web-search-free: ${id} returned an anti-bot challenge page instead of results`)
  }
  return sources
}

/** The Bing-backed search provider. */
class BingProvider {
  constructor(config) {
    this.id = 'bing'
    this.title = 'Bing (free)'
    this.description = {
      en: 'Free web search by scraping Bing HTML results. No API key required. `bing.market: cn` (default) uses the domestic China site, `global` uses the international site.',
      zh: '免费网页搜索：抓取 Bing 网页结果，无需 API 密钥。`bing.market` 设为 `cn`（默认）用国内版，`global` 用国际版。',
    }
    const own = config.bing || {}
    const market = own.market === 'global' ? 'global' : 'cn'
    const defaultBase = market === 'global' ? 'https://www.bing.com/search' : 'https://cn.bing.com/search'
    const c = baseConfig(config, 'bing', { baseURL: defaultBase })
    this.baseURL = own.baseURL || c.baseURL
    this.setlang = market === 'global' ? 'en-us' : 'zh-hans'
    this.maxResults = c.maxResults
    this.timeoutMs = c.timeoutMs
    this.maxResponseBytes = c.maxResponseBytes
    this.userAgent = c.userAgent
  }

  available() { return true }

  async search(request, signal) {
    const query = (request.query || '').trim()
    if (!query) return { sources: [], truncated: false }
    const limit = Math.min(request.maxResults || this.maxResults, this.maxResults)
    const url = `${this.baseURL}?q=${encodeURIComponent(query)}&count=${limit}&setlang=${this.setlang}`
    const res = await runFetch(url, this.userAgent, this.timeoutMs, signal, 'text/html,application/xhtml+xml')
    const html = await readTextLimited(res, this.maxResponseBytes)
    return { sources: parseHtmlResults(parseBingHtml, html, limit, 'bing'), truncated: false }
  }
}

/** The DuckDuckGo-backed search provider. */
class DuckDuckGoProvider {
  constructor(config) {
    this.id = 'duckduckgo'
    this.title = 'DuckDuckGo (free)'
    this.description = {
      en: 'Free web search by scraping DuckDuckGo Lite HTML results. No API key required.',
      zh: '免费网页搜索：抓取 DuckDuckGo Lite 网页结果，无需 API 密钥。',
    }
    const c = baseConfig(config, 'duckduckgo', { baseURL: 'https://lite.duckduckgo.com/lite/' })
    this.baseURL = c.baseURL
    this.maxResults = c.maxResults
    this.timeoutMs = c.timeoutMs
    this.maxResponseBytes = c.maxResponseBytes
    this.userAgent = c.userAgent
  }

  available() { return true }

  async search(request, signal) {
    const query = (request.query || '').trim()
    if (!query) return { sources: [], truncated: false }
    const limit = Math.min(request.maxResults || this.maxResults, this.maxResults)
    const url = `${this.baseURL}?q=${encodeURIComponent(query)}`
    const res = await runFetch(url, this.userAgent, this.timeoutMs, signal, 'text/html,application/xhtml+xml')
    const html = await readTextLimited(res, this.maxResponseBytes)
    const parser = /html\.duckduckgo\.com/.test(this.baseURL) ? parseDuckDuckGoHtml : parseDuckDuckGoLiteHtml
    return { sources: parseHtmlResults(parser, html, limit, 'duckduckgo'), truncated: false }
  }
}

/** The SearXNG-backed search provider. */
class SearXNGProvider {
  constructor(config) {
    this.id = 'searxng'
    this.title = 'SearXNG (free)'
    this.description = {
      en: 'Free web search against a SearXNG instance JSON API. Set the instance base URL; no API key required.',
      zh: '免费网页搜索：查询 SearXNG 实例的 JSON API。可配置实例地址，无需 API 密钥。',
    }
    const c = baseConfig(config, 'searxng', { baseURL: 'https://searxng.world' })
    this.baseURL = c.baseURL
    this.maxResults = c.maxResults
    this.timeoutMs = c.timeoutMs
    this.maxResponseBytes = c.maxResponseBytes
    this.userAgent = c.userAgent
  }

  available() { return true }

  async search(request, signal) {
    const query = (request.query || '').trim()
    if (!query) return { sources: [], truncated: false }
    const limit = Math.min(request.maxResults || this.maxResults, this.maxResults)
    const base = this.baseURL.replace(/\/+$/, '')
    const url = `${base}/search?q=${encodeURIComponent(query)}&format=json`
    const res = await runFetch(url, this.userAgent, this.timeoutMs, signal, 'application/json')
    const text = await readTextLimited(res, this.maxResponseBytes)
    let json
    try {
      json = JSON.parse(text)
    } catch (e) {
      throw new Error('web-search-free: SearXNG returned non-JSON (is the instance\'s format=json API enabled? the instance may be showing a captcha/challenge page)', { cause: e })
    }
    return { sources: parseSearXNGJson(json, limit), truncated: false }
  }
}

/** Build a simple HTML-scraping provider (Startpage, Brave, Mojeek). */
function createHtmlProvider(opts) {
  return class {
    constructor(config) {
      this.id = opts.id
      this.title = opts.title
      this.description = opts.description
      const c = baseConfig(config, opts.id, { baseURL: opts.baseURL })
      this.baseURL = c.baseURL
      this.maxResults = c.maxResults
      this.timeoutMs = c.timeoutMs
      this.maxResponseBytes = c.maxResponseBytes
      this.userAgent = c.userAgent
    }

    available() { return true }

    async search(request, signal) {
      const query = (request.query || '').trim()
      if (!query) return { sources: [], truncated: false }
      const limit = Math.min(request.maxResults || this.maxResults, this.maxResults)
      const url = opts.urlFor(this.baseURL, query)
      const res = await runFetch(url, this.userAgent, this.timeoutMs, signal, 'text/html,application/xhtml+xml')
      const html = await readTextLimited(res, this.maxResponseBytes)
      return { sources: parseHtmlResults(opts.parser, html, limit, opts.id), truncated: false }
    }
  }
}

/** The Startpage-backed search provider (solves Anubis proof-of-work). */
class StartpageProvider {
  constructor(config) {
    this.id = 'startpage'
    this.title = 'Startpage (free)'
    this.description = {
      en: 'Free web search by scraping Startpage HTML results. Solves Startpage\'s Anubis proof-of-work challenge automatically. No API key required.',
      zh: '免费网页搜索：抓取 Startpage 网页结果，自动完成 Startpage 的 Anubis 工作量证明挑战。无需 API 密钥。',
    }
    const c = baseConfig(config, 'startpage', { baseURL: 'https://www.startpage.com/sp/search' })
    this.baseURL = c.baseURL
    this.maxResults = c.maxResults
    this.timeoutMs = c.timeoutMs
    this.maxResponseBytes = c.maxResponseBytes
    this.userAgent = c.userAgent
  }

  available() { return true }

  async search(request, signal) {
    const query = (request.query || '').trim()
    if (!query) return { sources: [], truncated: false }
    const limit = Math.min(request.maxResults || this.maxResults, this.maxResults)
    const url = `${this.baseURL}?query=${encodeURIComponent(query)}`
    const html = await this.fetchWithChallenge(url, signal)
    return { sources: parseHtmlResults(parseStartpageHtml, html, limit, 'startpage'), truncated: false }
  }

  async fetchWithChallenge(url, signal) {
    const headers = {
      'User-Agent': this.userAgent,
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
    }
    const jar = new Map()
    const cookieHeaders = () => (jar.size ? { Cookie: jarHeader(jar) } : {})
    let currentUrl = url
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await fetch(currentUrl, {
        headers: { ...headers, ...cookieHeaders() },
        signal: withTimeout(signal, this.timeoutMs),
      })
      const html = await readTextLimited(res, this.maxResponseBytes)
      if (!res.ok) throw new Error(`web-search-free: HTTP ${res.status} from ${currentUrl}`)
      if (!looksLikeAnubis(html)) return html

      const solved = solveAnubisChallenge(html)
      if (!solved) throw new Error('web-search-free: startpage returned an anti-bot challenge page that could not be solved')
      absorbSetCookies(jar, res)
      const passUrl = new URL('/.within.website/x/cmd/anubis/api/pass-challenge', new URL(url).origin)
      passUrl.searchParams.set('id', solved.id)
      passUrl.searchParams.set('response', solved.response)
      passUrl.searchParams.set('nonce', String(solved.nonce))
      passUrl.searchParams.set('redir', url)
      passUrl.searchParams.set('elapsedTime', String(solved.elapsedTime))
      const passRes = await fetch(passUrl, {
        headers: { ...headers, ...cookieHeaders() },
        signal: withTimeout(signal, this.timeoutMs),
        redirect: 'manual',
      })
      if (passRes.status !== 200 && passRes.status !== 302) {
        throw new Error(`web-search-free: startpage challenge submission failed with HTTP ${passRes.status}`)
      }
      try { await passRes.text() } catch { /* ignore */ }
      absorbSetCookies(jar, passRes)
      currentUrl = new URL(passRes.headers.get('location') || url, url).href
    }
    throw new Error('web-search-free: startpage kept returning an anti-bot challenge page')
  }
}

const BraveProvider = createHtmlProvider({
  id: 'brave',
  title: 'Brave Search (free)',
  description: {
    en: 'Free web search by scraping Brave Search HTML results. No API key required.',
    zh: '免费网页搜索：抓取 Brave 搜索网页结果，无需 API 密钥。',
  },
  baseURL: 'https://search.brave.com/search',
  urlFor: (base, q) => `${base}?q=${encodeURIComponent(q)}`,
  parser: parseBraveHtml,
})

const MojeekProvider = createHtmlProvider({
  id: 'mojeek',
  title: 'Mojeek (free)',
  description: {
    en: 'Free web search by scraping Mojeek HTML results. No API key required.',
    zh: '免费网页搜索：抓取 Mojeek 网页结果，无需 API 密钥。',
  },
  baseURL: 'https://www.mojeek.com/search',
  urlFor: (base, q) => `${base}?q=${encodeURIComponent(q)}`,
  parser: parseMojeekHtml,
})

const FACTORIES = {
  bing: (config) => new BingProvider(config),
  duckduckgo: (config) => new DuckDuckGoProvider(config),
  searxng: (config) => new SearXNGProvider(config),
  startpage: (config) => new StartpageProvider(config),
  brave: (config) => new BraveProvider(config),
  mojeek: (config) => new MojeekProvider(config),
}

/**
 * Register every enabled backend with ctx.web. The profile then selects one
 * through `web.searchProvider` (e.g. `bing`); `web_search` uses that one.
 */
export function apply(ctx, config) {
  const resolved = config || {}
  const backends = Array.isArray(resolved.backends) && resolved.backends.length
    ? resolved.backends
    : DEFAULT_BACKENDS
  const seen = new Set()
  for (const id of backends) {
    if (seen.has(id)) continue
    seen.add(id)
    const factory = FACTORIES[id]
    if (factory) ctx.web.registerSearchProvider(factory(resolved))
  }
}
