# Security Policy

## Supported versions

This is a small, single-maintainer plugin. The latest commit on `main` is the
supported version; there are no long-lived release branches.

## Reporting a vulnerability or privacy issue

Open an issue in the [GitHub repository](https://github.com/noblezhang/dsh-web-search-free/issues).
If the matter is sensitive, describe it as such in the issue and avoid pasting
live credentials or personal data. The maintainer will respond and coordinate a
fix.

## What this project is (and is not)

This plugin adds **web search providers** to DeepSeek Harness by scraping search
engine result pages. It is not a server, it does not store data, and it does not
run remote code.

## Security properties

- **No API keys.** None of the bundled backends needs a credential. There is no
  secret in the repository.
- **No personal data collected or stored.** The plugin only sends your search
  query to the selected search engine and returns its results.
- **No telemetry.** Nothing is sent anywhere except the search request itself.
- **No local gateway or background process.** It runs inside the host process.

## Known limitations and risks

- **Scraping, not an official API.** Result parsing depends on each site's
  current HTML layout; markup changes can break a backend.
- **Rate limiting / blocking.** Search engines may throttle or block automated
  requests. Heavy use can get an address or the endpoint limited.
- **Third-party reachability.** A backend only works when its search engine is
  reachable from your network. This varies by region and network.
- **Unreviewed content.** Results come from third-party pages; the plugin does
  not vet titles or snippets. Treat returned links as untrusted input.

## Dependencies

The plugin has zero runtime dependencies beyond the DeepSeek Harness runtime
itself. It uses Node's built-in `fetch` and, for its settings schema, the
`schemastery` package that DeepSeek Harness already provides.
