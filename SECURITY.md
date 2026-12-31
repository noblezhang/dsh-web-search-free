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
- **Anubis proof-of-work.** For Startpage the plugin performs the same SHA-256
  proof-of-work that Startpage's own page JavaScript performs. It does **not**
  solve captcha-style challenges, and it does not bypass authentication.
- **Third-party reachability.** A backend only works when its search engine is
  reachable from your network. This varies by region and network.
- **Unreviewed content.** Results come from third-party pages; the plugin does
  not vet titles or snippets. Treat returned links as untrusted input.
- **Terms of service.** Scraping a search engine may conflict with that site's
  terms. Use responsibly and at your own risk.

## Dependencies

The plugin has no bundled runtime dependencies beyond the DeepSeek Harness
runtime itself. It uses Node's built-in `fetch` and `node:crypto`, and for its
settings schema the `schemastery` package that DeepSeek Harness provides.
