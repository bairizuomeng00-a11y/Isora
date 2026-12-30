<p align="center"><a href="GUIDE.md">简体中文</a> · <strong>English</strong></p>

# Isora 1.7.1 User Guide

macOS · Apple silicon · Built-in Chromium 156.0.8078.159 · Bundled Mihomo v1.19.36

[Containers](#spaces-and-containers) · [Subscriptions](#using-multiple-subscriptions) · [Shortcuts](#appearance-shortcuts-and-chrome-compatibility) · [Backups](#closing-deleting-and-backing-up-containers)

## Change the language

Go to **Settings → General → App language** (设置 → 通用 → 界面语言). Choose **Follow System**, **简体中文**, or **English**. By default, Isora follows the first language in macOS. It uses Simplified Chinese for Chinese languages and English for all others. Changes take effect immediately and persist after you quit.

Menus, the dashboard, container toolbars and editors update together. Saved names, subscription contents and open tabs stay as they are.

**Website language** is a separate preference for each container. To request English pages, open **Edit container → Browser fingerprint → Region and language → Language** (编辑容器 → 浏览器指纹 → 地区与语言 → 语言). Choose US English (`en-US`) or UK English (`en-GB`), save, and restart the container if it’s running. Each site decides whether to honor the preference. Changing this preference leaves the app language unchanged.

### Web formats and worker languages

In **New container** or **Edit container**, open **Browser fingerprint → Region and language**. All four fields follow the page language by default, including in containers created before this version. For example, a container set to American English requests English pages even when the app menus are in Chinese.

| Preference | Default and customization |
| --- | --- |
| JavaScript date format | Follows the page language. Enter `en-GB` to preview British date formatting. The **Time zone** control stays independent. |
| JavaScript number format | Follows the page language. Enter `de-DE` to preview `12.345,67`. |
| Web Worker language | Sets the first language used by background scripts. |
| Web Worker language list | Choose up to seven fallbacks with the plus button or enter comma-separated language codes. The preview shows the final order with duplicates removed. |

Use the button beside a field to search. Changing cities keeps your explicit choices. The region preview shows the resulting values. Clear a field to restore its default, or select **Use recommended** to reset all four. After saving, stop and reopen the container. Returning to Overview keeps web pages running.

Sites can explicitly choose a language, format, or time zone. These preferences do not change the network exit, account details, or service availability. Worker requests can send fallback languages in the `Accept-Language` header, so add only the ones you need.

Pages in a container can share a SharedWorker. When you open the packaged macOS app normally, Isora applies the container’s language, formats, and platform before the first shared worker script runs. If a startup warning appears, quit and open the packaged app from Applications. Restart the container after saving changes.

Built-in user agents follow the selected platform. Isora reconciles mismatched presets in older profiles at launch. Custom strings stay as entered, so check their operating system details yourself. Fonts, graphics capabilities, and the browser version may still reflect the actual device.

## Installation and local data

Move the extracted `Isora.app` to `~/Applications/`. Press <kbd>⌘ Space</kbd> and search Spotlight for `Isora`, `Yujian`, or **屿间**. On first launch, Isora creates two sample containers. It stores settings, extensions, and browsing data in `~/Library/Application Support/Isora/`. Before upgrading in place, save your work, quit with <kbd>⌘ Q</kbd>, and back up that directory.

To move a container between installations, stop it in the original app, export it as an `.isora` file, and import the file into the new installation. The export includes browsing data only if you select that option. Keep exports out of public repositories.

## Extension library

The library starts empty. Open **More → Manage extensions** (更多 → 扩展管理), import an extension, and choose which containers can use it. While browsing, click the puzzle piece next to the address bar to see enabled extensions in a drop-down. Choose **Manage Extensions…** (管理扩展…) to open the full panel.

- **Container extensions** (容器扩展) lists the extensions installed in the selected container. Click **Open** (打开) for extensions with a user interface. Each switch affects only that container. Under **Available extensions** (可用扩展), click **Enable** (启用) to add one. If the container is stopped, the extension loads the next time you start it.
- **Extension library** (扩展库) is shared across spaces. Turn on **Enable in new containers** (新容器默认启用) for any extension you want to include when creating containers individually, creating a batch, or copying a configuration. Existing containers keep their own settings and data. Removing an extension from the library clears its default and preserves existing installations and their files.
- **Import extension** (导入扩展) accepts a ZIP file or a folder with `manifest.json` at the top level. Review the name and permissions before confirming. Isora saves a local copy, so you can move the original download. Only import extensions you trust. The built-in browser supports a subset of Chrome extension APIs.
- **Load unpacked extension** (载入已解压的扩展) loads a local folder directly into the current container. Keep that folder in place.
- **ZIP layout.** Place the manifest at the archive root or inside a single top-level extension folder. The limit is 8,192 entries, 32 MB per file, and 128 MB each for the archive and the total extracted contents. Encrypted archives, symbolic links, and CRX files are unsupported. If an extension stops working or its manifest changes, check its version and permissions.

## Using Isora with Clash Verge

When you choose a subscription proxy for a new container, Isora selects a physical network interface automatically. This also applies to bulk creation, copied configurations, and the first switch from the system network or a manual proxy to a subscription. It can prevent Clash Verge’s TUN mode from routing the connection to the proxy server through another proxy. Upgrades preserve the setting for existing subscription containers.

### Check or change the connection

1. In **Overview** (空间总览), click the edit button at the top right of a container card. Open **Network proxy → Subscription** (网络代理 → 订阅代理) and keep the current node selected. While browsing, you can also click the node name in the lower left.
2. Click **Node connection** (节点连接) at the lower left of the editor. Choose **Automatic interface** (自动选择物理网卡), then **Confirm → Save changes** (确认选择 → 保存更改). A running node reconnects immediately. The window and tabs stay open, but active transfers may be interrupted.
3. Reopen **Node connection** to see the active interface. Click **Test current node** (检测当前节点) to request `https://www.gstatic.com/generate_204` through the running container’s node. A successful test confirms that this address is reachable. Reload a previously failed page with <kbd>⌘ R</kbd>.

| Option | How it connects |
| --- | --- |
| Follow System (跟随系统) | Uses the subscription settings and macOS routes. Select this option and save to undo an interface preference. |
| Automatic interface (自动选择物理网卡) | The default. Picks a physical interface with a default route at startup and adapts when you switch between Ethernet and Wi-Fi. |
| Fixed interface (固定网卡) | Uses only the interface you select. The proxy pauses if the interface disconnects and reconnects when it returns. |

**Privacy.** When you use a physical interface, the proxy provider can see your public IP address. Web traffic still goes through the selected proxy. Isora changes only the [Mihomo outbound interface](https://wiki.metacubex.one/config/proxies/#interface-name) for this container. It leaves system interfaces, Clash Verge rules, and other containers unchanged. Keep **Follow system** for nodes that already use an upstream proxy chain.

- If the required interface is unavailable, running containers pause new requests. You can retry pages when the connection returns. Isora never resubmits forms automatically. A container that needs an unavailable interface cannot start. Network changes usually take a few seconds to detect. A change to interface priority alone may take about 30 seconds. If the node fails, Isora keeps the selected route and will neither switch nodes nor connect directly to the site.
- Choosing a different node in the editor keeps the connection method selected for that edit. Copied configurations use the new-container default. Imported backups omit the other Mac’s interface preference. A running container can apply connection changes immediately only while using the same subscription and node. Restart it to apply a different node or browser fingerprint.
- **Test current node** uses the running container’s own connection method. Subscription latency tests select a physical interface independently. App management, subscription updates, and GitHub proxy settings keep their existing behavior.

## Testing proxy latency

Open **More → Proxies & subscriptions** (更多 → 代理与订阅). To test the whole library, select **All subscriptions** (全部订阅), clear the search field, and click **Test all** (全部测速). To check a subset, filter by keyword and click **Test filtered** (筛选测速). Click the pulse icon on a row to test a single node. In the container editor, **Test** (测速) checks only the current list.

- Tests start when you request them. Each run selects the highest-priority available physical interface independently of a container’s pinned interface or system routing preference. **Providers of the tested nodes can see your public IP address.** Each request goes through its node to `http://www.gstatic.com/generate_204` with an 8.5-second timeout.
- Hover over a latency value to see the interface and test time. The value in milliseconds measures how long the request took through that node. A lower result usually means a faster response to that test URL. Download bandwidth and access to other sites can differ.
- **Failed** (未通过) means the request timed out, failed to connect, or received a response other than HTTP 204. **Skipped** (已跳过) covers extra upstream proxies, unsupported interface binding, and invalid configurations. Hover for details. **Retest** (待重测) marks older results with an unverified interface. These results do not count toward the ranking.
- A test needs an available physical interface. If you stop a test, the network changes, or Isora cannot verify the interface binding, it keeps the previous results. Run the test again once the connection is stable.

## Choosing a city and browser settings

1. In **More → Proxies & subscriptions**, look for **Suggested city** (推荐城市). Click a city to choose another location. Click it again and select **Restore automatic suggestions** (恢复自动推荐) to undo the override. Isora stores manual choices locally for each node, even when two nodes have the same name. Existing containers keep their settings.
2. Change the filter from **Name** (名称) to **Suggested city** to search by city, country or region, time zone, or language. Try `东京`, `Seattle`, or `Asia/Tokyo`. **All fields** (所有字段) also searches protocols and server addresses.
3. Create or edit a container and select a node under **Network proxy → Subscription** (网络代理 → 订阅代理). The suggestion card shows a location and the reason for the match. Click **All settings** (全部设置) to preview the coordinates, time zone, language, and device parameters.
4. **Apply region only** (仅应用地区) updates the time zone, language, latitude, and longitude while preserving device settings. **Apply all settings** (应用整套设置) also applies a device preset. The preview for a new container defaults to MacBook Pro. When editing an existing container, the preview keeps the current device until you choose a preset. The button to apply all settings then appears. A location alone cannot identify a device model.
5. Before saving, you can undo the last change or adjust individual fields. Click **Create container** (创建容器) or **Save changes** (保存更改). Restart a running container for the new settings to take effect.

### How to check a suggestion

- Isora gives priority to a city name in the node label. For cities with the same name, it uses the country, state, and local IP-to-city database to rank matches. When only a region is available, Isora marks a **Representative city** (代表城市). For example, it may suggest Los Angeles for the western United States.
- **Review** (待确认) means several cities share a name or the label conflicts with the entry server’s location. Click **Confirm location** (确认地点) to review alternatives. The entry server may be a relay. Verify the exit city separately and treat the city coordinates as reference points.
- Location matching runs locally. Isora looks up public numeric IP addresses in its offline database. It skips DNS resolution and exit probing and does not send subscriptions, nodes, or IP addresses to a location service. If there are no clues, click **Choose location** (选择地点). For manual proxies, enter an IP address or pick a location.
- Under **Browser fingerprint → Region preset** (浏览器指纹 → 地区预设), search in Simplified or Traditional Chinese, English, or pinyin. You can also use region codes and common city codes. Try 東京, 洛杉矶, Frankfurt, or SJC. Use ↑ and ↓ to navigate, Return to confirm, and Esc to go back. **My proxies** (我的代理) counts each node once. **Node candidates** (节点候选) keeps alternatives for duplicate names and conflicting locations.
- A **Region preset** (地区预设) updates the time zone, language, and coordinates together. **Location** (地点) changes only the coordinates. You can also use existing coordinate presets, enter coordinates manually, paste a map link, or add a rule under **Settings → Regions & time zones** (设置 → 地区与时区).
- For a Tokyo node, open **All settings** and check `Asia/Tokyo`, `ja-JP`, and the city coordinates. Applying a recommendation leaves the subscription text and node address unchanged.

This release includes 172,632 locations across 246 countries and regions. The December 2026 data ships with the app. Place names come from [GeoNames](https://download.geonames.org/export/dump/), offline IP location data from [DB-IP Lite](https://db-ip.com/db/download/ip-to-city-lite), and icons from [flag-icons](https://flagicons.lipis.dev/). To see sources and licenses, open **Settings → About → Licenses and notices** (设置 → 关于 → 查看许可与声明).

## Spaces and containers

**A space groups containers. Each container is a separate browser profile.** Switching spaces changes the list in the sidebar. Pages you already opened keep running in the background.

- **First launch.** The default space (默认空间) includes a Personal container (个人容器) and a Work container (工作容器). Both start with the system network. Upgrades that keep the same data directory preserve your spaces, colors, and groups. A container keeps its ID when you move it.
- **Switch spaces.** Click the space name in the upper left to select or create a space. Click the pencil beside a space to rename it, change its icon, or delete it. Isora remembers the selected space the next time you launch it.
- **Create a container.** In **Overview** (空间总览), click **New container** (新建容器) or press <kbd>⌘ N</kbd>. Choose a name, quantity, cover, start page, proxy, and browser fingerprint. New, copied, and imported containers go into the current space.
- **Edit settings.** When creating, editing, or copying a container, switch between **General** (常规), **Network proxy** (网络代理), and **Browser fingerprint** (浏览器指纹). The dialog and footer buttons stay in place while the middle section scrolls. Each tab remembers your entries and scroll position during the edit. When the tab control has focus, use ← and → to switch. With Reduce Motion enabled in macOS, the selection moves immediately.
- **Move or select several containers.** Choose **… → Move to space** (移至空间) on a card or sidebar entry. Pick an existing space or create one. The selection button next to the search field lets you move, start, stop, or export multiple containers at once.
- **Read the sidebar.** Below the divider, a gray dot means stopped, green means running, and orange indicates a proxy issue. Click a name or card to enter a container. Click the grid button in the upper left of the browser or press <kbd>⌥ S</kbd> to return to the overview. Press it again to return to the last container you used in the current space.

### Start, enter, or stop a container

- Click the blue triangle in the lower right of a card to start a container in the background. It turns into a red square that stops the container. The lower left shows the status. A double-click triggers only one change. List view labels the controls **Start** (开启) and **Close** (关闭).
- Click the cover, name, or sidebar entry to enter a container. If it’s stopped, Isora starts it first. Press <kbd>⌥ S</kbd> to return to the overview while keeping the pages, proxy, and partially filled forms in the current session.
- Click the red square or **Close** to close that container’s pages and stop its dedicated proxy. Other containers keep running. Bookmarks, extensions, and persistent sign-in data stay on disk. Save any unsubmitted work first.
- Enable **Restore previous tabs** under **Settings → General** (设置 → 通用 → 重新打开上次的标签页) to reload the previous URLs at the next start. Sites may ask you to sign in again when a session expires or they require verification.

## Custom space icons

1. Click the space name in the upper left, then click the pencil next to the space you want to edit. You can also pick an icon while creating a space.
2. Combine one of 16 designs with one of six colors, or click **Upload image** (上传图片). You can also click the icon next to the name or drag a local image into the editor. Isora accepts PNG, JPG, and WebP files up to 10 MB.
3. Drag the preview to reposition the image and use the slider to zoom. With the image selected, the arrow keys move it. Hold Shift for larger steps. Click the curved arrow to reset the crop.
4. Click **Save** (保存) or **Create space** (创建空间). The icon updates in the upper left, the space menu, and **Move to space**. Cancel to keep the previous icon.
5. Isora saves only a 128 × 128 PNG thumbnail locally. You can move or delete the original without affecting the icon. To crop it again, click **Change image** (更换图片) and select the original. **Reset icon** (还原图标) brings back the previous design and color.

## Dashboard

Switch between **Current space** (当前空间) and **All spaces** (所有空间). In the upper right, choose the last 7 or 30 days. The date range includes today and uses the Mac’s local calendar.

| Metric | What it counts |
| --- | --- |
| Sites (网站) | Sites visited in the selected period plus sites in current tabs and bookmarks. Identical hostnames are combined. Different subdomains count separately. |
| Visits and trends (访问次数与趋势) | Each completed top-level page load recorded in the built-in browser’s history, including refreshes and reloads when restoring tabs. |
| Web tabs (网页标签) | Open HTTP and HTTPS tabs within the selected scope. Start pages, error pages, and extension pages are excluded. |
| Bookmarks (书签) | Web bookmarks currently saved in the selected containers. |
| Containers (容器概况) | Total containers, running containers, and containers with a separate proxy configured. A configured proxy may still be offline. |

Under **Sites** (网站明细), search by site or container name. Filter for open or bookmarked sites and sort by visit count or most recent visit. Expand a row to see the associated spaces and containers. Click **Show tab** (定位标签) to jump to an open page, or **Open container** (进入容器) if it’s closed. Isora switches spaces for you when necessary.

The dashboard uses local data from the built-in browser. External Chrome history stays separate. Each container retains the 400 most recent distinct URLs. Version 1.0.0 saved only the most recent visit to each URL, so earlier repeat visits cannot be reconstructed. Each old record counts once on its recorded date.

Clearing a container’s history removes its visit counts. Existing bookmarks and open tabs can still appear in Site details. To pause new history entries, turn off **Save browsing history** under **Settings → General** (设置 → 通用 → 保存访问记录).

## More

Click **More** (更多) in the sidebar to open these tools.

- **Proxies & subscriptions** (代理与订阅) lets you paste multiple links, import multiple files, filter and test nodes across sources, edit nodes, manage Mihomo, and set the User-Agent for subscription requests.
- **Manage extensions** (扩展管理) lets you open extensions in a container, import them into the library, turn them on or off individually, and set defaults for new containers.
- **Scripts** (脚本) manages local scripts. Choose a running container in the current space to run one. Only run code you trust.

Spaces share subscription sources, scripts, and the extension library. Each container has its own proxy selection and enabled extensions.

## Using multiple subscriptions

To import several subscriptions, replace the two sample addresses below with your own links and save the file as UTF-8 text. Use one HTTP or HTTPS URL per line. An optional name can precede the URL, separated by a space.

```text
NorthCoast https://a.example/sub?token=YOUR_TOKEN_A
CloudSea https://b.example/sub?token=YOUR_TOKEN_B
```

1. **Import the file.** Open **More → Proxies & subscriptions → Import files** (更多 → 代理与订阅 → 导入文件). In the preview, check the domains, select trusted sources, and click **Import selected** (导入所选). Isora skips duplicate URLs, links you already added, and invalid lines. Use **Refresh** (刷新) for an existing source. You can also paste several lines into **Add subscription** (添加订阅).
2. **Browse all sources.** The **All subscriptions** view (全部订阅) lists nodes together while storing each subscription separately. Click a source name in the table or use the top drop-down to manage one subscription. Nodes with identical names from different sources can be tested and assigned separately. If a source fails to download, Isora preserves the existing configuration and the other sources.
3. **Filter the list.** The default field is **Name** (名称). Enter `美国` to match names containing those characters, or `美国，纽约，US` to match any of the three terms. English matching is case-insensitive. **All fields** (所有字段) also searches types, addresses, and ports. Pin a filter to reuse it in the manager and container editor. Click × to clear and unpin it.
4. **Sort by latency.** Click **Test all** (全部测速) or **Test filtered** (筛选测速). By default, successful results appear first in ascending order of milliseconds. Refreshing a subscription keeps results for nodes whose configuration is unchanged. You can also sort **Name** (按名称) or return to **Original order** (原始排序).
5. **Run different subscriptions at once.** Edit container A and select a node under **Network proxy → Subscription** (网络代理 → 订阅代理). For container B, choose a node from another source. Save both and start them. Repeat for more containers. Each container uses one fixed route at a time. Filtering, sorting, and testing leave active connections unchanged. A green dot marks each active node, and the top of the page shows the number of subscriptions in use.
6. **Refresh sources.** Clicking **Refresh all** (全部刷新) updates remote subscriptions and local YAML files that are still accessible. After a TXT import, Isora saves each subscription independently. You can reimport an edited file to add links or delete the TXT file without removing saved subscriptions.

You can select multiple local files. Supported formats include TXT, LIST, CONF, and simple CSV files with one name and URL per line separated by a comma. You can also import YAML or JSON arrays of URLs, `subscriptions` or `urls` lists, and Clash HTTP `proxy-providers`. A local configuration containing `proxies` becomes a separate source. Each file can be up to 16 MB, with up to 256 items per batch. Remote URLs must return Clash or Mihomo YAML containing a `proxies` list. Keep subscription files and local data private.

## Proxy settings and Mihomo updates

1. On a container card, choose **… → Edit container → Network proxy** (编辑容器 → 网络代理). Select **Subscription** (订阅代理) and pick a node. You can also enter the host and port of an HTTP, HTTPS, or SOCKS5 proxy manually.
2. If you change only how the current node connects, saving reconnects it automatically. After changing other network options or the browser fingerprint, choose **Close and keep data** (关闭并保留数据) and reopen the container. A missing selected node prevents the container from starting.
3. Open **More → Proxies & subscriptions** and click **Mihomo** in the upper right. The panel shows the installed version and the latest check. You can check manually, update, or uninstall Mihomo. Stop the containers that use subscription proxies before uninstalling it.
4. At startup and every three days while running, Isora checks the response headers for the latest stable MetaCubeX/mihomo release on GitHub. If the connection fails, it keeps the last result and retries once after a minute. If the network is still offline or the server returns an error, it waits six hours.
5. When an update is available, click the notice above **Settings** in the lower left. Downloads and installation require your confirmation. Isora obtains the asset list from the official release API and verifies the SHA-256 checksum before installation. If the API rate limit is reached, Isora keeps the current version and asks you to try later. Restart affected containers after updating.

**GitHub access for app management** uses the local proxy at `127.0.0.1:7897`. This covers version checks, Mihomo downloads, subscriptions hosted on GitHub, and related download redirects. If the connection fails, Isora tries HTTP and SOCKS5 on that same port. If neither works, it reports the failure, keeps the installed version, and does not fall back to a direct connection. Once the proxy is available, click **Check for updates** (检查更新). Other subscriptions retain their usual download method.

When you browse GitHub inside a container, that container’s network settings apply. Isora leaves the macOS system proxy unchanged. Containers without a dedicated proxy may share a public IP address. Containers store website data separately while sharing the Mac and application processes.

## Appearance, shortcuts, and Chrome compatibility

Open **Settings → General** (设置 → 通用) in the lower left. Under **Theme**, choose Light, Follow System, or Dark. You can also review keyboard shortcuts, control previews, restore tabs, configure browsing history, and set the default start page. Overview previews stay in memory only for the current app session.

| Shortcut | Action |
| --- | --- |
| ⌥S | Switch between the current space’s overview and its most recently used container. |
| ⌘K | Search containers or focus the address bar, depending on the current view. |
| ⌘N | Create a container. |
| ⌘L | Focus the address bar. |
| ⌘T | Open a new tab. |
| ⌘W | Close the current tab. |
| ⇧⌘T | Reopen a closed tab. |
| ⌃Tab | Switch tabs. |
| ⌘1 to ⌘9 | Select a tab by number. |
| ⌘B | Show or hide the browser sidebar. |
| ⌘F | Find text on the page. |
| ⌘D | Add or remove a bookmark. |
| ⌘Y | Open browsing history. |
| ⌘J | Open downloads. |
| ⌘, | Open Settings. |

The built-in browser uses Chromium through Electron 45.8.2. It opens pages in the same window and supports a subset of Chrome extension APIs.

To use an external Chrome installation, set its executable in **Settings → Browser** (设置 → 浏览器). Stop the container, then choose **… → Chrome compatibility** (Chrome 兼容模式) on its card. The two modes keep separate browsing data, sign-ins, and extension storage. The upstream update check on the About page checks only the original upstream application.

## Closing, deleting, and backing up containers

| Action | Result |
| --- | --- |
| Return to the overview or switch spaces | Open containers keep running. |
| Click the red macOS window button | The main window hides. Containers keep running. Click the Dock icon to bring the window back. |
| Click the red square on a card or choose **Close and keep data** (关闭并保留数据) | That container’s pages and proxy stop. Its local data stays on disk. |
| Press ⌘Q | Isora saves and quits all containers. On the next launch, open them from the overview. |
| Delete a space | If it contains containers, choose a destination space first. Containers move with their data. At least one space must remain. |
| Delete a container and confirm | Isora permanently removes that container’s local browsing data. |

Each container stores persistent cookies, website local storage, and extension data in its own profile directory. Restoring tabs reloads pages. Save pending work before stopping a container. Unsubmitted forms and session-only cookies may be lost. Expired credentials or site verification requirements can prompt you to sign in again.

- **Export one container.** Choose **Export container…** (导出容器…) to create an `.isora` file. To include browsing data, stop the container first and select the corresponding option. **Exports may contain account credentials and subscription URLs.** Store them securely. A container export omits the full application extension library, so back up the original extension packages separately.
- **Import a container.** Choose **Overview → Import** (空间总览 → 导入). Isora creates a new container and preserves existing ones. Use Chrome compatibility mode to check existing Chrome data. Switching browser engines, devices, or keychains may require a fresh sign-in.
- **Back up everything.** Quit with <kbd>⌘ Q</kbd> and copy the entire `~/Library/Application Support/Isora/` directory. Space assignments, custom icons, and thumbnails are stored in `data/workspaces.json`. Other browsers use their own directories.
- **Roll back.** Quit the app completely and back up the current data directory. Use the previous installer with the data backup that matches that version.
