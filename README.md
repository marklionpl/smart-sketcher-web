# Smart Sketcher Web (`smart-sketcher-web`)

A free, zero-install, **100% local Web Bluetooth PWA** for sending your own pictures, coloring pages, and outlines directly to a **smART sketcher Projector 2.0** from your browser.

Built and maintained by [**LEOTIK**](https://leotik.pl/).

## Live App

- **English:** <https://sketcher.leotik.pl/>
- **Polski:** <https://sketcher.leotik.pl/pl/>

## Why Parents Use It

- **100% Local in Your Browser:** Images are resized, rotated, and converted to `160×128` RGB565 locally in browser memory using HTML Canvas. Your photos never leave your phone or computer.
- **Direct Web Bluetooth:** No official app, no account sign-up, and no Windows `.exe` warnings.
- **Works Offline:** Once loaded, the app is cached by a Service Worker and works offline — even in Airplane Mode with Bluetooth enabled.
- **Zero Cookies & Zero Trackers:** No analytics scripts, no third-party CDNs, self-hosted `Inter` and `JetBrains Mono` fonts (`latin` + `latin-ext` with `OFL.txt`).
- **Open Source:** MIT-licensed, zero-build static HTML/CSS/JS you can inspect right here.

## Browser Compatibility

| Platform / Browser | Status | Notes |
| --- | --- | --- |
| Chrome / Edge on Android | Supported | Direct Web Bluetooth connection |
| Chrome / Edge on Windows, macOS, Linux | Supported | Direct Web Bluetooth connection |
| iPhone / iPad (Safari & iOS browsers) | Not supported directly | Apple restricts Web Bluetooth on iOS; use the legacy [Python / Windows `.exe` Wi-Fi bridge](https://github.com/marklionpl/smart-sketcher-gui) |
| Firefox | Not supported directly | Firefox lacks Web Bluetooth; use Chrome/Edge or the legacy bridge |

## Project Structure

Everything in `public/` is served directly by **Cloudflare Workers Static Assets**, with a zero-dependency build step that stamps `public/version.json` and the Service Worker app cache name from `VERSION` and the current Git commit.

```text
VERSION                     Canonical SemVer version (single source of truth)
wrangler.jsonc              Cloudflare Workers Static Assets configuration
scripts/
  write-version.mjs         Zero-dep build-time version & SW cache stamper
public/
  _headers                  Security baseline, CSP, Bluetooth Permissions-Policy, caching
  version.json              Build metadata (dev baseline in git, stamped at deploy)
  index.html                English app & SEO landing page (/)
  pl/index.html             Polish app & SEO landing page (/pl/)
  404.html                  Branded not-found page with EN/PL links
  styles.css                Light parent-friendly workspace + LEOTIK Obsidian chrome
  app.js                    Bilingual UI controller & Service Worker registration
  ble-projector.js          Direct Web Bluetooth GATT client (160×128 RGB565)
  image-processor.js        Local Canvas resizing & Floyd-Steinberg RGB565 dithering
  sw.js                     Offline-first Service Worker (split app + library caches)
  manifest.webmanifest      PWA manifest
  robots.txt                Crawler directives
  sitemap.xml               Bilingual sitemap with hreflang alternates
  fonts/                    Self-hosted Inter & JetBrains Mono .woff2 + OFL.txt
  icons/                    App icons & 1200×630 OpenGraph preview card
```

## Local Development

Preview locally with Wrangler (no `npm install` required):

```powershell
npx wrangler@latest dev
```

Or serve `public/` over `http://localhost` with any static file server (Web Bluetooth is allowed on `localhost` and HTTPS origins).

## Deployment

Production is deployed automatically via **Cloudflare Workers Builds** from branch `main` to `https://sketcher.leotik.pl/` (`root_directory: "/"`, `build_command: "node scripts/write-version.mjs"`, `deploy_command: "npx wrangler@latest deploy"`, `path_includes: ["public/**", "scripts/**", "VERSION", "wrangler.jsonc"]`).

To inspect what the build stamper would generate without modifying tracked files:

```powershell
node scripts/write-version.mjs --dry-run
```

## Credits

Protocol documentation and inspiration come from [`megakode/smart-sketcher-tools`](https://github.com/megakode/smart-sketcher-tools). The original Python / Windows `.exe` companion lives in [`marklionpl/smart-sketcher-gui`](https://github.com/marklionpl/smart-sketcher-gui) (now in legacy/maintenance mode for iOS/Firefox home Wi-Fi users).

## Legal & Non-Affiliation Disclaimer

This is an independent community tool built by LEOTIK. It is **not affiliated with, endorsed by, sponsored by, or connected to** Flycatcher Inc., smART sketcher, or the official smART sketcher app. Names such as "smART sketcher" and "Projector 2.0" are used solely to identify compatible hardware; all trademarks belong to their respective owners.

## License

[MIT](./LICENSE) © 2026 Marek Kruzerowski (LEOTIK)
