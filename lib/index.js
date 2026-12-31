/**
 * @local/dsh-web-search-bing
 *
 * A free web search provider for the DeepSeek Harness web seam (ctx.web).
 * It scrapes Bing's HTML results directly — no API key, no local gateway,
 * and it works from networks where DuckDuckGo / SearXNG public instances
 * are unreachable (for example mainland China).
 *
 * @module @local/dsh-web-search-bing
 */

/** Cordis plugin name used by loader diagnostics. */
export const name = 'web-search-bing'

/** The web seam this provider registers into. */
export const inject = ['web']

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
  return decodeEntities(s.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim()
}

/**
 * Resolve a Bing result link to its real URL. Bing may wrap results in a
 * `/ck/a?...&u=a1<base64>` redirect; otherwise the href is already direct.
 */
function resolveBingHref(href) {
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
function parseBing(html, limit) {
  const sources = []
  // Each organic result is a <li class="b_algo ..."> block; split on the tag
  // start because the <li> may carry further attributes.
  const blocks = html.split('<li class="b_algo').slice(1)
  for (const block of blocks) {
    const linkMatch = block.match(/<h2[^>]*>\s*<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i)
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

/** The Bing-backed search provider registered into ctx.web. */
class BingSearchProvider {
  constructor(config) {
    this.id = 'bing'
    this.title = 'Bing 网页搜索（免费）'
    this.description = {
      en: 'Free Bing HTML web search. No API key and no local gateway; works where DuckDuckGo and public SearXNG instances are unreachable.',
      zh: '免费 Bing 网页搜索。无需 API 密钥，也无需本地网关；在 DuckDuckGo 与公共 SearXNG 实例不可达的网络（如国内）同样可用。',
    }
    this.baseURL = config.baseURL || 'https://cn.bing.com/search'
    this.maxResults = Math.max(1, Math.min(Number(config.maxResults) || 10, 10))
    this.timeoutMs = Number(config.timeoutMs) || 15000
    this.userAgent = config.userAgent ||
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'
  }

  /** Cheap local usability check; this provider never needs a credential. */
  available() {
    return true
  }

  /** Run one search, honoring the caller's AbortSignal. */
  async search(request, signal) {
    const query = (request.query || '').trim()
    if (!query) return { sources: [], truncated: false }
    const limit = Math.min(request.maxResults || this.maxResults, this.maxResults)
    const url = `${this.baseURL}?q=${encodeURIComponent(query)}&count=${limit}&setlang=zh-hans`
    const res = await fetch(url, {
      signal,
      headers: {
        'User-Agent': this.userAgent,
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
        'Accept': 'text/html,application/xhtml+xml',
      },
    })
    const html = await res.text()
    const sources = parseBing(html, limit)
    // The seam re-truncates to the request bound and sets `truncated`.
    return { sources, truncated: false }
  }
}

/** Register the provider with ctx.web. */
export function apply(ctx, config) {
  const resolved = config || {}
  ctx.web.registerSearchProvider(new BingSearchProvider(resolved))
}
