import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import {
  Config,
  apply,
  solveAnubisChallenge,
  parseBingHtml,
  parseDuckDuckGoHtml,
  parseDuckDuckGoLiteHtml,
  parseSearXNGJson,
  parseStartpageHtml,
  parseBraveHtml,
  parseMojeekHtml,
} from '../lib/index.js'

function register(config) {
  const providers = []
  apply({ web: { registerSearchProvider: (p) => providers.push(p) } }, config)
  return providers
}

test('register 6 backends by default and dedupe/ignore unknown ids', () => {
  assert.deepEqual(register({}).map((p) => p.id), ['bing', 'duckduckgo', 'searxng', 'startpage', 'brave', 'mojeek'])
  assert.deepEqual(register({ backends: ['bing', 'bing', 'brave', 'unknown'] }).map((p) => p.id), ['bing', 'brave'])
})

test('Config schema defaults, global market and invalid enum', () => {
  const c = Config({})
  assert.equal(c.bing.market, 'cn')
  assert.equal(c.maxResults, 10)
  assert.equal(c.timeoutMs, 15000)
  assert.equal(c.maxResponseBytes, 5000000)
  assert.equal(Config({ bing: { market: 'global' } }).bing.market, 'global')
  assert.throws(() => Config({ bing: { market: 'bad' } }))
})

test('baseConfig clamps invalid values', () => {
  const ps = register({ maxResults: 0, timeoutMs: -5, maxResponseBytes: -1 })
  for (const p of ps) {
    assert.equal(p.maxResults, 10)
    assert.equal(p.timeoutMs, 15000)
    assert.equal(p.maxResponseBytes, 5000000)
  }
  const ps2 = register({ maxResults: 99, timeoutMs: 1000, maxResponseBytes: 1234 })
  assert.equal(ps2[0].maxResults, 10)
  assert.equal(ps2[0].timeoutMs, 1000)
  assert.equal(ps2[0].maxResponseBytes, 1234)
})

test('Bing parser handles attribute order, quotes and redirect decoding', () => {
  const html = `<li data-x="1" class='b_algo extra'><h2><a class='t' href="https://www.bing.com/ck/a?u=a1aHR0cHM6Ly9leGFtcGxlLmNvbS9i">Bing <b>Title</b></a></h2><p>bing desc</p></li>`
  const r = parseBingHtml(html, 5)
  assert.equal(r.length, 1)
  assert.equal(r[0].url, 'https://example.com/b')
  assert.equal(r[0].title, 'Bing Title')
  assert.equal(r[0].snippet, 'bing desc')
})

test('DuckDuckGo HTML parser handles both attribute orders for snippet', () => {
  const classFirst = '<div class="result"><a class="result__a" href="https://e.com/a">A</a><a class="result__snippet">Snippet A</a></div>'
  assert.equal(parseDuckDuckGoHtml(classFirst, 5)[0].snippet, 'Snippet A')
  const hrefFirst = '<div class="result"><a href="https://e.com/b" class="result__a">B</a><a href="https://e.com/b" class="result__snippet">Snippet B</a></div>'
  const r = parseDuckDuckGoHtml(hrefFirst, 5)
  assert.equal(r[0].snippet, 'Snippet B')
  assert.equal(r[0].url, 'https://e.com/b')
})

test('DuckDuckGo Lite parser decodes redirect, title and snippet', () => {
  const lite = `<table><tr><td>1.</td><td><a rel="nofollow" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.deepseek.com%2Fen%2Fharness%2F&amp;rut=x" class='result-link'>DeepSeek <b>Harness</b></a></td></tr><tr><td class='result-snippet'>Use <b>DeepSeek</b> Harness.</td></tr></table>`
  const r = parseDuckDuckGoLiteHtml(lite, 5)
  assert.equal(r[0].url, 'https://www.deepseek.com/en/harness/')
  assert.equal(r[0].title, 'DeepSeek Harness')
  assert.equal(r[0].snippet, 'Use DeepSeek Harness.')
})

test('Startpage parser uses result-link anchor and filters ad/tracking blocks', () => {
  const html = `<div class="result h css-x"><a href="/clev?event=Sp_x9">Ad</a></div>
  <div class="result css-1lr2kir-WGl"><a href="https://www.deepseek.com/en/harness/" class="wgl-display-url">https://www.deepseek.com</a><style data-emotion="css">.css-x{color:red}</style><a class="result-title result-link css-11za2kn" href="https://www.deepseek.com/en/harness/"><h2>DeepSeek Harness</h2></a><p class="description css-2pmifb">Use <b>DeepSeek</b> Harness.</p></div>`
  const r = parseStartpageHtml(html, 5)
  assert.equal(r.length, 1)
  assert.equal(r[0].url, 'https://www.deepseek.com/en/harness/')
  assert.equal(r[0].title, 'DeepSeek Harness')
  assert.equal(r[0].snippet, 'Use DeepSeek Harness.')
})

test('Brave, Mojeek and SearXNG parsers', () => {
  const brave = '<div class="snippet" data-type="web"><a class="heading" href="https://e.com/br">Br</a><div class="snippet-description">br desc</div></div>'
  assert.equal(parseBraveHtml(brave, 5)[0].snippet, 'br desc')
  const mojeek = '<li class="result"><a class="title" href="https://e.com/mj">Mj</a><p class="s">mj desc</p></li>'
  assert.equal(parseMojeekHtml(mojeek, 5)[0].snippet, 'mj desc')
  const json = parseSearXNGJson({ results: [{ url: 'https://x.com', title: 't', content: 'c' }, { url: 'ftp://bad' }] }, 5)
  assert.equal(json.length, 1)
  assert.equal(json[0].url, 'https://x.com')
})

test('solveAnubisChallenge solves sha256 PoW', () => {
  const randomData = 'ab'.repeat(32)
  const difficulty = 2
  const html = `<script id="anubis_challenge" type="application/json">${JSON.stringify({ rules: { algorithm: 'fast', difficulty }, challenge: { id: 'cid', method: 'fast', randomData } })}</script>`
  const s = solveAnubisChallenge(html)
  assert.ok(s)
  assert.equal(s.id, 'cid')
  assert.ok(s.response.startsWith('00'))
  assert.equal(crypto.createHash('sha256').update(randomData + s.nonce).digest('hex'), s.response)
})

test('unsolvable Anubis challenge throws for Startpage', async () => {
  const orig = globalThis.fetch
  globalThis.fetch = async () => new Response('<html><script id="anubis_challenge"></script></html>', { status: 200, headers: { 'content-type': 'text/html' } })
  try {
    const p = register({ backends: ['startpage'] })[0]
    await assert.rejects(() => p.search({ query: 'x' }), /could not be solved/)
  } finally {
    globalThis.fetch = orig
  }
})

test('anti-bot challenge page throws for HTML backends', async () => {
  const orig = globalThis.fetch
  globalThis.fetch = async () => new Response('<html>verify you are human</html>', { status: 200, headers: { 'content-type': 'text/html' } })
  try {
    const p = register({ backends: ['brave'] })[0]
    await assert.rejects(() => p.search({ query: 'x' }), /anti-bot challenge/)
  } finally {
    globalThis.fetch = orig
  }
})

test('HTTP errors surface as descriptive errors', async () => {
  const orig = globalThis.fetch
  globalThis.fetch = async () => new Response('err', { status: 500 })
  try {
    const p = register({ backends: ['bing'] })[0]
    await assert.rejects(() => p.search({ query: 'x' }), /HTTP 500/)
  } finally {
    globalThis.fetch = orig
  }
})

test('response body limit throws', async () => {
  const orig = globalThis.fetch
  globalThis.fetch = async () => new Response('x'.repeat(1000), { status: 200, headers: { 'content-type': 'text/html' } })
  try {
    const p = register({ backends: ['bing'], maxResponseBytes: 100 })[0]
    await assert.rejects(() => p.search({ query: 'x' }), /exceeded 100 bytes/)
  } finally {
    globalThis.fetch = orig
  }
})

test('SearXNG normalizes trailing slash and parses JSON', async () => {
  const orig = globalThis.fetch
  let calledUrl = ''
  globalThis.fetch = async (url) => {
    calledUrl = String(url)
    return new Response(JSON.stringify({ results: [{ url: 'https://ok.com', title: 'OK', content: 'fine' }] }), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  try {
    const p = register({ backends: ['searxng'], searxng: { baseURL: 'https://instance.test/' } })[0]
    const r = await p.search({ query: 'hi' })
    assert.equal(calledUrl, 'https://instance.test/search?q=hi&format=json')
    assert.equal(r.sources.length, 1)
    assert.equal(r.sources[0].url, 'https://ok.com')
  } finally {
    globalThis.fetch = orig
  }
})
