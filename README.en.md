<p align="center"><a href="README.md">简体中文</a> · <strong>English</strong></p>

<h1 align="center">
  <img src="art/Isora.iconset/icon_128x128.png" alt="" width="76" height="76"><br>
  Isora
</h1>

<p align="center">Stay signed in to multiple accounts in one window, each with its own tabs and network settings.</p>

<p align="center">
  <a href="https://github.com/bairizuomeng00-a11y/Isora/releases/download/v1.7.1/Isora-1.7.1-mac-arm64.zip"><strong>Download</strong></a> ·
  <a href="#install">Install</a> ·
  <a href="GUIDE.en.md">User guide</a> ·
  <a href="#build">Build</a><br>
  <sub>macOS · Apple Silicon · <a href="https://github.com/bairizuomeng00-a11y/Isora/releases/tag/v1.7.1">v1.7.1</a> · <a href="LICENSE">MITNC 1.0</a></sub>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/overview-dark.png">
  <img src="docs/images/overview-light.png" width="100%" alt="The Creative Studio space has five container cards. Two are running. Each card shows its cover, network, and start or stop button.">
</picture>

<p align="center"><sub>Isora is available in English and Simplified Chinese. Screenshots show the Chinese interface with sample containers, browsing history, proxy nodes, and latency readings.</sub></p>

<details>
<summary>View full-size screenshots</summary>

| Screen | Full size |
| --- | --- |
| Space overview | [Light](docs/images/overview-light.png "Space overview in light mode") · [Dark](docs/images/overview-dark.png "Space overview in dark mode") |
| Browser | [Light](docs/images/browser-light.png "Browser in light mode") · [Dark](docs/images/browser-dark.png "Browser in dark mode") |
| Dashboard | [Light](docs/images/activity-light.png "Dashboard in light mode") · [Dark](docs/images/activity-dark.png "Dashboard in dark mode") |
| Subscriptions | [Light](docs/images/network-light.png "Proxies and subscriptions in light mode") · [Dark](docs/images/network-dark.png "Proxies and subscriptions in dark mode") |
| Proxy settings | [Light](docs/images/editor-network-light.png "Container proxy settings in light mode") · [Dark](docs/images/editor-network-dark.png "Container proxy settings in dark mode") |

</details>

## Switch accounts in one window

**Spaces organize containers. Each container has its own browser profile.** For example, create two containers called Design and Developer Docs in the Creative Studio space. You can sign in to the same site with a different account in each and keep both sessions open.

- **Open a container** by clicking its card or its name in the sidebar. The built-in Chromium 156 browser shows vertical tabs on the left and the container’s bookmarks on the new tab page.
- **Return to the overview** with <kbd>⌥ S</kbd> or the grid button in the upper left. Pages keep running in the background. Press the shortcut again to return to the last container you used in that space.
- **Start or stop one container** with the button in the lower right of its card. The blue triangle starts it in the background. The red square stops it and keeps its bookmarks, persistent cookies, and extension data.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/browser-dark.png">
  <img src="docs/images/browser-light.png" width="100%" alt="The Developer Docs container shows three website tabs on the left and bookmarks for GitHub, MDN, and Apple on the new tab page.">
</picture>

**App language** · Go to **Settings → General → App language** (设置 → 通用 → 界面语言). Choose **Follow System**, **简体中文**, or **English**. By default, Isora follows the first language in macOS. It uses Simplified Chinese for Chinese languages and English for all others. Changes take effect immediately and persist after you quit. Your tabs stay open and each container keeps its website language and time zone.

**Site preferences in 1.7.1**  Preview date and number formats, set languages for Web Workers, or restore the defaults in one click. See the [language guide](GUIDE.en.md#web-formats-and-worker-languages).

In **Settings → General**, choose Light, Dark, or Follow System for the theme. You can also turn on **Restore previous tabs**. Restoring tabs reloads each page, so you may lose unsaved form entries. If a session has expired, you’ll need to sign in again.

## Find a tab across spaces

Forgot where you opened a document? In **Dashboard** (仪表盘), select **All spaces** (所有空间) and search for the site. For example, search for `github.com`, expand the result, and click **Show tab** (定位标签) to jump back to the page in Developer Docs. If the tab is closed, you can still open its container.

You can also limit the dashboard to the current space. Compare visits over the past 7 or 30 days and see the current tabs, bookmarks, and running containers. These figures come from the built-in browser on this Mac.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/activity-dark.png">
  <img src="docs/images/activity-light.png" width="100%" alt="The dashboard shows seven days of visits for the current space, container status, and a list of sites with their associated containers.">
</picture>

## Choose a connection for each container

Design can use the system network, Japanese Proofreading can use a Tokyo proxy, and Research can use a Vancouver proxy from a different subscription. All three containers can run at once. Each uses one connection at a time.

1. Open **More → Proxies & subscriptions** (更多 → 代理与订阅). Paste several subscription URLs at once, import a list of links, or load a Clash or Mihomo YAML file.
2. In **All subscriptions**, filter by node name or suggested city. To find the Japanese nodes in the screenshot, search for `日本` in the name field, test the filtered nodes, and sort by latency. Running containers keep their selected nodes.
3. On a container card, choose **… → Edit container → Network proxy**. Select a subscription and a node, then save. You can also enter an HTTP, HTTPS, or SOCKS5 proxy manually.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/network-dark.png">
  <img src="docs/images/network-light.png" width="100%" alt="Ten sample proxy nodes from two subscriptions, sorted from lowest to highest latency, with the suggested city and subscription for each.">
</picture>

<details>
<summary><strong>Preview proxy settings and city suggestions</strong></summary>

When you select a node, Isora uses its offline city database to suggest a time zone, language, and coordinates. For the Tokyo node, open **All settings** (全部设置) to preview `Asia/Tokyo` and `ja-JP`. You can apply just the regional settings or choose a device preset as well. The suggested city is an estimate. Verify the actual exit location separately.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/editor-network-dark.png">
  <img src="docs/images/editor-network-light.png" width="100%" alt="A container with the Tokyo proxy selected, showing the suggested time zone and language and the option to select a physical network interface automatically.">
</picture>

</details>

> New containers using a subscription automatically select a physical network interface to reach the proxy. [Latency tests](GUIDE.en.md#testing-proxy-latency) also use a physical interface. The proxy provider can see your public IP address. You can [change how a container connects](GUIDE.en.md#using-isora-with-clash-verge).

## Extensions, scripts, and backups

- **Manage extensions per container.** The shared extension library starts empty. Open **More → Manage extensions** to import a ZIP file or a folder containing `manifest.json` for use across spaces. Each container stores its own extension data and remembers which extensions are enabled. You can set defaults for new containers. Embedded Chromium supports a subset of Chrome extension APIs. For broader support, see [Chrome compatibility mode](GUIDE.en.md#appearance-shortcuts-and-chrome-compatibility).
- **Run scripts on demand.** In **More → Scripts**, choose a running container in the current space. Only run scripts you trust.
- **Export a container** as an `.isora` file. Stop the container first if you want to include browsing data. Keep exports private because they may contain sign-in credentials and subscription URLs. See [Closing, deleting, and backing up containers](GUIDE.en.md#closing-deleting-and-backing-up-containers).

## Install

1. On a Mac with Apple silicon, download [Isora 1.7.1](https://github.com/bairizuomeng00-a11y/Isora/releases/download/v1.7.1/Isora-1.7.1-mac-arm64.zip) and check the archive against [SHA256SUMS.txt](https://github.com/bairizuomeng00-a11y/Isora/releases/download/v1.7.1/SHA256SUMS.txt). This build uses an ad hoc signature and has not been notarized by Apple.
2. Unzip the archive and move `Isora.app` to `~/Applications/`. Press <kbd>⌘ Space</kbd> and search Spotlight for `Isora`, `Yujian`, or **屿间**.
3. On first launch, the default space contains a Personal container and a Work container. Click either card to start browsing, or press <kbd>⌘ N</kbd> to create another container.

Isora stores its data in `~/Library/Application Support/Isora`. It does not automatically import sign-ins from other browsers. Containers keep site data separate but share the same Mac and application processes. Containers using the system network may share a public IP address.

## Build

Use a Mac with Apple silicon, Node.js 22.12 or later, npm, Python 3.9 or later, Xcode Command Line Tools (including `xcrun clang`), and the macOS tools `ditto`, `codesign`, and `curl`. This release was built with Node.js 26.8.1. The dependency and runtime versions are pinned in `package-lock.json` and `tools/fetch.py`.

The first build uses a local HTTP proxy at `127.0.0.1:7897` by default. To use another local HTTP proxy, set `ISORA_BUILD_PROXY` before building.

```sh
npm ci --ignore-scripts
npm run typecheck
npm test
npm run package
```

The build produces `release/Isora.app` with an ad hoc signature and the bundle identifier `local.isora.browser`. The packaging script writes to the project’s `release` directory and leaves installed applications untouched.

<details>
<summary>Download verification, offline builds, and artwork</summary>

The first build downloads Electron and Mihomo from their official GitHub releases through the configured local HTTP proxy. It verifies the SHA-256 checksums of the archives and the Mihomo executable.

For an offline build, set `ELECTRON_ZIP` to the official archive for the pinned Electron version and place the matching, extracted Mihomo binary at `dist/mihomo`. The source includes the UI artwork and icons. Run `node tools/art.mjs` to regenerate them.

</details>

<details>
<summary>Extension storage, proxy connections, latency tests, and offline location data</summary>

### Extension library and container storage

- `src/main/extensions/library.ts` manages the application-wide library. Only imported extensions appear here. If you remove all of them, the library stays empty after a restart.
- `src/main/extensions/package.ts` processes ZIP entries individually and accepts folders with a top-level `manifest.json`. It computes the same content digest for both formats. Isora shows the requested permissions before import, copies the extension into the library after confirmation, and runs it only when you enable it in a container. You can then move the original files.
- `src/main/extensions/manifest.ts` computes an ID for each extension using Chromium’s [manifest handling](https://chromium.googlesource.com/chromium/src/+/main/extensions/common/extension.cc) and [extension ID rules](https://chromium.googlesource.com/chromium/src/+/main/components/crx_file/id_util.cc). It checks that ID against the one Electron returns at load time. Extension icons come from local PNG files subject to a size limit.
- `data/extension-library.json` stores the defaults. When you create containers individually, create them in bulk, or copy a configuration, Isora writes the default extensions to each container’s `profiles/<ID>/extension-list.json`. Containers share the extension files and keep their data in separate Chromium sessions. Disabling or re-enabling an extension, changing its default, or removing it from the library preserves container storage.
- `tests/extensions.cjs` uses two test extensions to check the empty library, ZIP and folder imports, permission prompts, pop-ups, options, separate storage, defaults, disabling, and restarts. The test extensions ship only with the source.

### Per-container proxy connections

For new containers, including bulk creation and copied configurations, the default interface for subscription nodes is `auto`. The same default applies when a container first switches from the system network or a manual proxy to a subscription. Existing subscription containers keep their selection. Changing nodes in the editor preserves the connection method you chose. **Follow system** clears the interface preference.

On macOS, Isora reads the local `proxyInterface` setting when a container using a subscription starts. An empty value keeps the existing configuration. With `auto`, Isora selects the highest-priority default route on a physical interface. An interface name of the form `enN` pins the connection to that interface. Isora applies this setting only to the runtime copy of the selected node. The subscription, system routes, and Clash Verge configuration stay unchanged. Copying or exporting a container leaves this machine-specific preference behind.

- `src/main/proxy-guard/node-interface.ts` detects local interfaces and default routes. A shared monitor checks interfaces about every four seconds, refreshes the routing table on address changes, and rechecks route priorities about every 30 seconds. It does not poll external services for a public IP.
- `src/main/proxy-guard/route-watch.ts` reloads the configuration through the running instance’s authenticated local API and checks the active interface and rules. While offline, it keeps the container’s SOCKS listener open and applies `MATCH,REJECT`. If switching fails, it stops that container’s Mihomo instance. See [Mihomo outbound interfaces](https://wiki.metacubex.one/config/proxies/#interface-name) and the [control API](https://wiki.metacubex.one/api/).
- `tests/route-network.cjs` simulates interface discovery and routing tables inside the test process. It exercises three real Mihomo instances through network changes, complete disconnection, recovery, and restart. The tests in `tests/interfaces.cjs` and the packaged app regression tests need an active physical network connection. They use the Mac’s available interfaces and local proxy fixtures.

### Subscription latency tests

- `src/main/subscription-delay.ts` handles checks for a single node, a filtered list, or all nodes. Each run selects one physical interface, groups nodes by subscription, and checks up to 10 nodes per group concurrently. The temporary process opens only a local control port protected by a random secret. It has no browser proxy port and defaults to `MATCH,REJECT`.
- `src/main/proxy-guard/measurement.ts` verifies each node’s name, interface, and upstream before and after testing. Requests to [Mihomo’s latency API](https://wiki.metacubex.one/api/) specify `expected=204`. Isora also checks `extra[url].alive` for the target URL so a timed error response cannot count as a successful test. Proxy chains with an upstream, direct connections, and nodes that cannot bind to an interface appear as **Skipped**.
- Isora checks the interface and local address before and after each batch and before saving the run. These checks stay in memory. A cancellation, disconnection, network change, or interface mismatch discards the run. Before saving, Isora compares each node with its original configuration and skips edited or deleted nodes. Older results without a verifiable physical interface stay on disk as **Retest** and are excluded from the ranking.
- `tests/subscriptions.cjs` checks temporary Mihomo configurations, HTTP 403 error pages, and independent connections. With two local test subscriptions, `tests/packaged.mjs` checks 124 nodes, restarts the app, and verifies 108 filtered results in the container editor.

### Offline location data

Standard builds include `src/data`, `assets/flags`, and `assets/ip-city.mmdb.gz`. The app uses this bundled database offline. The desktop process reads the local MMDB on demand. A dedicated web worker decompresses and searches the city index, then releases it when idle. A manual city selection stores only the local node ID and the GeoNames ID. Suggestions leave existing configurations unchanged.

To refresh the location data, place the following public files in `.test/region-data`.

- Download `cities1000.zip`, `admin1CodesASCII.txt`, and `countryInfo.txt` from the [GeoNames data directory](https://download.geonames.org/export/dump/).
- Download the [GeoNames alternate name archives](https://download.geonames.org/export/dump/alternatenames/) for the region codes listed at the start of `tools/regions.py`. Place them in the `aliases/` subdirectory and keep the uppercase two-letter filenames.
- Save the npm tarball for [flag-icons 7.10.0](https://www.npmjs.com/package/flag-icons/v/7.10.0) as `flags.tgz`. The script verifies its SHA-512 checksum, parses the SVG files, and maps the icons for this release.

On a Mac with Swift installed, run `python3 -B tools/regions.py .test/region-data`. Separately, download the gzipped MMDB from [DB-IP IP to City Lite](https://db-ip.com/db/download/ip-to-city-lite), verify the publisher’s checksum, and save it as `assets/ip-city.mmdb.gz`. When replacing the snapshot, update the SHA-256 value in `src/main/region-ip.test.ts`, the user guide, and `notices/Regional-Data.txt`. GeoNames and DB-IP Lite use [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

</details>

## Test

```sh
npm run test:desktop
npm run test:packaged
ISORA_WEB=1 npm run test:packaged
QA_LEGACY="/path/to/1.0.0/Isora.app" npm run test:desktop
QA_LEGACY="/path/to/1.0.0/Isora.app" npm run test:packaged
```

<details>
<summary>Desktop and packaged app tests</summary>

Desktop tests use temporary profiles under `.test`, loopback addresses on ports 39471–39473 and dynamically assigned test ports, and test extensions. The suite simulates Mihomo’s release page and API to cover new releases, connection failures, proxy recovery, rate limits, and installations that are already up to date. It also exercises invalid nodes, duplicate space names, and HTTP 503 responses.

Icon tests cover presets, the file picker, drag and drop, zoom, reset, cancellation, invalid formats, persistence across processes, and restoration. Screenshot checks cover narrow and wide windows, both themes, menus, long names, and scrollable lists. The dashboard uses sample history and bookmarks in a temporary profile. These records stay out of your regular profile.

Packaged app tests use temporary profiles and open a random local debugging port only in the test process. The standard tests set temporary name resolution rules for the proxy port. Set `ISORA_WEB=1` to check the Mihomo version and visit <https://example.com/> through the local proxy on port 7897.

Set `QA_LEGACY` to a trusted local copy of version 1.0.0 to test an in-place upgrade. The desktop suite also accepts a 1.4.2 installation to verify existing containers, settings, site data, and extensions in a temporary profile. Normal launches omit all test flags.

</details>

<details>
<summary>Source files and test coverage</summary>

- `src/main.ts` manages the main window, initial containers, menus, and shutdown.
- `src/main/workspaces.ts` and `src/shared/workspaces.ts` maintain `data/workspaces.json`. Browser sessions belong to containers. Moving a container between spaces updates its ID mapping without copying browser files.
- `src/shared/analytics.ts` aggregates daily visit counts, tabs, and bookmarks. The dashboard receives only per-site totals. Isora keeps no additional URL log for the dashboard.
- `src/main/core-updates.ts` and `src/shared/core-update.ts` handle checks at startup and every three days, wake from sleep, and retries after failures.
- `src/ui/workspace-icon.tsx` lets you crop a local image. Space records store a preset, a color, and an optional 128 × 128 PNG thumbnail. Older records without icons remain compatible.
- `src/main/github.ts` creates a temporary Chromium network session for app management requests to GitHub. It uses the local mixed proxy at `127.0.0.1:7897`, switches between HTTP and SOCKS5 only after a connection failure, and keeps the same proxy across download redirects. Routine checks read only the response headers of the official stable release redirect. Installation fetches the asset list and checksums. Pages in each container use that container’s network settings.
- `src/main/spaces.ts` manages tabs, thumbnails, keyboard shortcuts, session switching, and proxy recovery.
- `src/main/sessions.ts` handles separate persistent sessions, extensions, permissions, and downloads.
- `src/main/trust.ts` limits management API calls to the main frame of the local management interface.
- `src/main/chrome-manager.ts` supports the optional external Chrome compatibility mode.
- `src/ui` contains the React and CSS for light, dark, and system themes.
- `src/main/subscription-files.ts` parses lists of links. `subscription-import.ts` handles previews, deduplication, and refreshes. `subscription-delay.ts` groups latency checks by node ID. The subscription manager and container editor share filtering and sorting controls in `src/ui/node-picker.tsx`.
- `tests/regions.cjs` checks regional icons, city search, suggested cities, manual corrections, applying only regional settings, previewing and undoing a full preset, precise coordinates, and the browser’s actual language and time zone in a real window.
- `tests/subscriptions.cjs` runs the bundled Mihomo with local HTTP services that simulate subscriptions, different latencies, and browser exit points. It covers duplicate node names, name filters, separate proxies, recovery, selective tests, and app restarts.
- `tests/power.cjs` checks card controls, list view, the sidebar, previews after quickly returning to the overview, and two containers running and stopping independently. It also checks whether cookies from a local test site, extensions, and bookmarks survive a restart.
- `tests/editor.cjs` checks the container dialog, segmented control, and footer buttons frame by frame in standard and minimum-size windows. It covers tab switching, keyboard navigation, and scroll restoration in forms and lists. `tests/packaged.mjs` also checks Reduce Motion.
- `notices` lists third-party sources and includes the Mihomo GPL license. The app bundles the licenses for Electron, Chromium, the upstream project, and other dependencies.

</details>

[User guide](GUIDE.en.md) · [Release checklist (Chinese)](RELEASING.md) · [Third-party notices (Chinese)](NOTICE.md)

## Credits and licensing

Isora builds on [version 0.0.5 of the original browser project](https://api.github.com/repositories/1245876585) by taills. The upstream code retains its [MIT license](notices/Upstream-MIT.txt).

New contributions that the project has the right to license use [MIT + NO CLAUDE (MITNC-1.0)](LICENSE), identified by `LicenseRef-MITNC-1.0` in SPDX expressions. This is a source-available license. Section 2 restricts who may use the software, so the license does not meet [criterion 5 of the Open Source Definition](https://opensource.org/osd). See [NOTICE.md](NOTICE.md) for third-party software and data licenses.
