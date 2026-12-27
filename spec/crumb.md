# Crumb rules

## Install

**`INSTALL.ATTRIBUTE`** A script tag with `data-tag` starts the library without other code. The default endpoint is `pixel.gif` in the script's folder: `/a/crumb.js?v=2` gives `/a/pixel.gif`. `data-endpoint` replaces the endpoint. The value `false` in `data-spa`, `data-links` or `data-engagement` turns off that tracker.

**`INSTALL.IMAGE`** An image at `/{tag}.gif` imports the library from `/{tag}.js` after it loads. The library takes the tag ID from its own file name and sends to `pixel.gif` in the same folder. The image request is an `image` event, never a `view`. The first view after it carries the source `image`. A blocked library causes no page error.

**`INSTALL.QUEUE`** The page can define a `crumb` stub that queues calls. The library sends the first view, then runs the queued calls in order.

## Tags

**`TAG.ID`** A tag ID is a random version 4 UUID in lowercase, for example `3f2b8c1e-9d47-4a6b-8e21-5c0f7a9b1d34`. Version 7 is not used, because it reveals the creation time. The ID is public and is not a secret. It never changes.

**`TAG.CREATE`** The registry file maps each tag ID to a name and at least one host name. Creating a tag keeps all existing tags. Invalid input changes nothing.

**`TAG.COMMAND`** `npm run tag` creates a tag and prints its script tag and its image.

**`TAG.UNKNOWN`** The collector answers 404 to a tag that is not in the registry, and it stores nothing.

**`TAG.HOSTS`** The collector answers 403 when the page URL has a host that the tag does not list. It ignores the port. It does not include subdomains: `a.test` does not allow `sub.a.test`. It accepts an event without a page URL, because some browsers hide the address.

**`TAG.APPS`** An iOS app uses its bundle ID in lowercase as the host.

## Library

**`LIB.ENDPOINT`** The library resolves a relative endpoint once, against the page address at `init`.

**`LIB.OPTIONS`** The page can turn off each automatic tracker with `spa: false`, `links: false` or `engagement: false`.

**`LIB.SAFE`** The library never throws an error into the page. A bad call writes a console warning. A failed request is silent and is not retried.

**`LIB.BROWSER`** Only `src/browser.js` uses browser APIs. One wrapper protects every accessor and every callback that an accessor receives. A failed or missing API gives an empty value and never throws. An event leaves out a value that the browser cannot give: a page without a readable title still sends its view. An error from the page's own `pushState` or `replaceState` call still reaches the page. The lint rule `no-undef` enforces the boundary.

**`LIB.ONCE`** One page has one counter. The library ignores a second `init` and a second copy of the script.

**`LIB.SIZE`** Each minified script is at most 1,900 bytes after gzip.

**`LIB.TRANSPORT`** The library sends each event as a GET request with `fetch` and `keepalive`. The request omits cookies. The library reads each response to its end, so the browser marks the request as finished. This needs `Access-Control-Allow-Origin: *` from the collector. Without that header, events still arrive, but the browser logs an error.

## Views

**`VIEW.LOAD`** `init` sends one `view` event with the URL, referrer, title, screen size and language.

**`VIEW.REFERRER`** The first view after a page load carries `document.referrer`. Each later view on that page carries the previous view's URL. A view from the back/forward cache carries `document.referrer` again. Most sites share only their origin. Example: a visit from `https://blog.example/post` gives `https://blog.example/`.

**`VIEW.ID`** Each view gets a new random view ID. Later events carry the ID of the latest view, except after a withdrawal: see `CONSENT.UNLINK`. The library never stores the view ID on the device.

**`VIEW.LIMITS`** The library cuts each URL to 1,000 characters and each title to 200 characters.

**`VIEW.MANUAL`** `hit` sends a view for the given URL, or for the current address. The default referrer is the previous view's URL.

**`VIEW.BFCACHE`** A page that the browser restores from the back/forward cache sends a new view.

**`VIEW.PRERENDER`** A prerendered page sends nothing until the visitor opens it.

## Navigation

**`SPA.NAVIGATE`** The library sends a view when `pushState`, `replaceState`, `popstate` or `hashchange` changes the address.

**`SPA.DEDUPE`** The library compares addresses after the current task ends. A push to `/redirect` followed at once by a replace to `/final` sends one view, for `/final`. A manual `hit` for the new address replaces the automatic view.

## Goals and links

**`GOAL.REACH`** `reachGoal` sends a `goal` event with a name and optional JSON params.

**`LINK.CLASSIFY`** A click on a link with a `download` attribute or a known file extension sends `file`. A click on any other HTTP link to a different host sends `link`. Other clicks send nothing.

**`LINK.BUTTONS`** Left and middle clicks count. Right clicks do not count.

**`LINK.UNLOAD`** A link event reaches the collector when the click leaves the page.

**`ENGAGE.VISIBLE`** The library sends one `engage` event per page load after the page is visible for 15 seconds. Hidden time does not count: 10 visible, 60 hidden and 5 visible seconds send the event.

## Consent

**`CONSENT.GRANT`** The library stores nothing on the device before the page calls `crumb('consent', true)`. That call stores a random visitor ID in `localStorage` and sends a `consent` event. Later events carry the visitor ID.

**`CONSENT.WITHDRAW`** `crumb('consent', false)` saves the time of the withdrawal in `localStorage` and deletes the visitor ID. Every open tab stops sending it. The library never sends the time.

**`CONSENT.LIFETIME`** A visitor ID lives for 390 days after the consent that created it. Later visits do not extend it. 390 days is 13 × 30 days, which is never longer than 13 calendar months. Example: a consent on 1 January 2026 ends on 26 January 2027. After that, the library deletes the ID and sends events without one, as after a withdrawal. It also deletes an ID that has no creation time.

**`CONSENT.ORDER`** Each visitor ID is saved with the withdrawal time that the grant read first. The library ignores an ID whose time differs from the latest withdrawal time. Example: tab 1 starts a grant, tab 2 withdraws, and tab 1 then saves its ID. The ID has no time, the withdrawal has one, so no tab uses the ID, and the next event deletes it.

**`CONSENT.UNLINK`** When the visitor ID that a page last sent is gone or different, the page takes a new view ID before its next event. The collector therefore cannot link events after a withdrawal to the old visitor ID. Those events have a view ID without a `view` event until the next view. Consent does link the current view to the visitor, including its events from before the consent.

**`CONSENT.IDENTITY`** Every event with consent carries the same visitor ID, across tabs and visits, until the visitor withdraws or the ID expires. Two browsers never share a visitor ID. A new consent after a withdrawal gets a new ID.

**`CONSENT.BLOCKED-STORAGE`** When the browser blocks storage, the library sends events without a visitor ID.

## Shared contract

`spec/contract.json` holds the values that the web library and the Swift package must agree on. Tests on both sides read it.

**`CONTRACT.FIELDS`** Both libraries send the fields under `both` for each event. Only the web library sends the fields under `webOnly`. The list assumes an event with every value present. It leaves out `o`, which only the image install sends, and `h`, because an app has no link events.

**`CONTRACT.LIMITS`** Both libraries use the same protocol version, URL length, title length and visitor ID lifetime.

**`CONTRACT.LINKING`** Both libraries give the same pattern of view IDs and visitor IDs for every sequence of the `Linking` replay.

## iOS

The Swift package follows `CONSENT.GRANT`, `CONSENT.UNLINK`, `CONSENT.LIFETIME` and `VIEW.LIMITS`. It stores the visitor ID in `UserDefaults`. An app runs in one process, so `CONSENT.ORDER` does not apply.

**`IOS.VIEW`** `Crumb.view` sends a `view` event with the URL `app://{bundle ID}{path}`, the title, the language and the previous view as referrer. Example: `/settings` in `com.example.app` gives `app://com.example.app/settings`. The package sends no view by itself.

**`IOS.REFERRER`** `Crumb.opened(from:)` sets the referrer of the next view only. Later views carry the previous screen again. A call with `nil` removes a referrer that no view has used.

**`IOS.GOAL`** `Crumb.reachGoal` sends a `goal` event with a name and optional JSON params.

**`IOS.LIMITS`** The package cuts each URL, including the referrer, to 1,000 characters and each title to 200 characters.

**`IOS.ENDPOINT`** The package keeps the query of the endpoint.

**`IOS.SAFE`** A bad call logs a warning and sends nothing. A failed request is silent and is not retried.

**`IOS.LIVE`** A test sends events from the public Swift API to the real collector.

## Collector

**`COLLECT.FORMAT`** A hit is `GET /pixel.gif` with these query keys. The library omits empty values.

| Key | Meaning |
| --- | --- |
| `v` | Protocol version, always `1` |
| `tag` | Tag ID |
| `e` | `view`, `goal`, `link`, `file`, `engage`, `consent` or `image` |
| `k` | View ID |
| `i` | Visitor ID |
| `u` | Page URL |
| `r` | Referrer |
| `t` | Title |
| `w` | Screen size, for example `1440x900` |
| `l` | Language |
| `n` | Goal name |
| `h` | Link target |
| `p` | Params as JSON |
| `o` | Source, `image` on the first view of an image install |

**`COLLECT.RECORD`** The collector adds the server time and the user agent. It never stores the IP address. It answers with a GIF that browsers do not cache and that any origin can read.

**`COLLECT.IMAGE`** The collector records `GET /{tag}.gif` as an `image` event for that tag.

**`COLLECT.QUERY`** The query starts at the first `?`. A later `?` is part of a value, because Swift does not escape it. Example: `r=https://blog.example/post?a=1` keeps `?a=1`.

**`COLLECT.NOSCRIPT`** When a hit has no URL, the collector uses the `Referer` header.

**`COLLECT.VALIDATE`** The collector answers 400 to a wrong version, a missing tag, an unknown event or invalid params. It answers 405 to a method other than GET.

**`COLLECT.STORE-FAILURE`** The collector answers 500 when it cannot store a hit.

**`COLLECT.LOG`** The reference server appends one JSON line per hit.
