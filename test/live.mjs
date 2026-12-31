// Live smoke test for the free web search backends.
// Network-dependent: which backends succeed depends on your network / VPN.
//
//   node test/live.mjs            # report only (exit 0)
//   node test/live.mjs --strict   # exit 1 if any backend fails

import { apply } from '../lib/index.js'

const ids = ['bing', 'duckduckgo', 'searxng', 'startpage', 'brave', 'mojeek']
const strict = process.argv.includes('--strict')
let failed = 0

for (const id of ids) {
  const providers = []
  apply({ web: { registerSearchProvider: (p) => providers.push(p) } }, { backends: [id], maxResults: 5, timeoutMs: 20000 })
  const p = providers[0]
  const started = Date.now()
  try {
    const r = await p.search({ query: 'DeepSeek Harness', maxResults: 5 })
    console.log(`PASS ${id.padEnd(11)} ${String(r.sources.length).padStart(2)} results  ${Date.now() - started}ms` + (r.sources[0] ? `  first: ${r.sources[0].title}` : ''))
  } catch (e) {
    failed++
    console.log(`FAIL ${id.padEnd(11)} ${Date.now() - started}ms  ${e.message}`)
  }
}

console.log(`\n${ids.length - failed}/${ids.length} backends returned results on this network`)
if (strict && failed) process.exitCode = 1
