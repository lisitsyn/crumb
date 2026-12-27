# Crumb

Crumb counts page views, goals, link clicks and engaged visits. It sends each event as a GIF request to your own endpoint. The script has no runtime dependencies.

## Install

Run `npm install && npm run build`, then host the files on your stats server. Choose one install method per page. Every event carries the tag ID, a random UUID.

| Method | Choose it when | Strict Content Security Policy |
| --- | --- | --- |
| Script tag | You want the default. | Works |
| Image | You want one tag that also counts visitors without JavaScript. | Blocked, because it uses inline code |
| Inline snippet | You need to pass options from JavaScript. | Blocked, because it uses inline code |

If you write your own collector, answer each event with `Access-Control-Allow-Origin: *`. Without it, events still arrive, but the browser console shows an error for each one.

### Create a tag

Create one tag per website, with every host name that serves it:

```sh
STATS_ORIGIN=https://stats.example.com npm run tag -- "Blog" blog.example.com www.blog.example.com
```

The command adds the tag to `tags.json` and prints the script tag and the image, ready to paste. A running collector sees the new tag at once.

```json
{
  "3f2b8c1e-9d47-4a6b-8e21-5c0f7a9b1d34": { "name": "Blog", "hosts": ["blog.example.com", "www.blog.example.com"] }
}
```

- **Rename a tag or change its hosts** by editing `tags.json`. Keep the ID, so reports stay continuous.
- **Events from other hosts** get 403, and unknown tags get 404. Add `localhost` to `hosts` to test on your machine. Subdomains need their own entry.
- **The ID is public.** Anyone can read it in the page source and send false events. The host check catches copied pages, not deliberate fakes.

### Script tag

```html
<script async src="https://stats.example.com/crumb.js" data-tag="3f2b8c1e-9d47-4a6b-8e21-5c0f7a9b1d34"></script>
```

Crumb sends events to `pixel.gif` in the same folder as the script. These attributes are optional:

| Attribute | Effect |
| --- | --- |
| `data-endpoint="https://…/pixel.gif"` | Sends events to another address. |
| `data-spa="false"` | Turns off views on address changes. |
| `data-links="false"` | Turns off link and file clicks. |
| `data-engagement="false"` | Turns off the 15-second event. |

To count visitors without JavaScript, add this to the body:

```html
<noscript><img src="https://stats.example.com/pixel.gif?v=1&amp;tag=3f2b8c1e-9d47-4a6b-8e21-5c0f7a9b1d34&amp;e=view" alt="" referrerpolicy="no-referrer-when-downgrade"></noscript>
```

### Image

```html
<img hidden alt="" src="https://stats.example.com/3f2b8c1e-9d47-4a6b-8e21-5c0f7a9b1d34.gif" referrerpolicy="no-referrer-when-downgrade"
     onload="import(src.replace(/gif$/, 'js')).catch(() => {})">
```

Put the image in the body. It loads, then imports the library from `{tag}.js`. The file name sets the tag, and all trackers are on.

Your server must do three things, and the included collector does them all:

- Record `/{tag}.gif` as an `image` event and answer with a GIF.
- Serve `dist/crumb.image.js` at `/{tag}.js`. The same file works for every tag.
- Send `Access-Control-Allow-Origin: *` with that script.

**Count views from `view` events, not `image` events.** Each page load sends one `image` event. When JavaScript runs, the library also sends a `view` with `source: "image"`. The difference estimates loads without JavaScript: 100 `image` events and 90 such views mean about 10. That difference also includes bots, blocked scripts and prerendered pages that nobody opened.

### Inline snippet

```html
<script>
  window.crumb = window.crumb || function () { (crumb.q = crumb.q || []).push(arguments); };
  crumb('init', '3f2b8c1e-9d47-4a6b-8e21-5c0f7a9b1d34', { endpoint: 'https://stats.example.com/pixel.gif' });
</script>
<script async src="https://stats.example.com/crumb.js"></script>
```

### Calls before the library loads

With the script tag or the image, `crumb` does not exist until the library loads. If your page calls `crumb` earlier, add this line first. Crumb then runs the queued calls after the first view.

```html
<script>window.crumb = window.crumb || function () { (crumb.q = crumb.q || []).push(arguments); };</script>
```

### Content Security Policy

Allow the stats server in `script-src` and `connect-src`. Also allow it in `img-src` if you use an image.

## Commands

| Command | Effect |
| --- | --- |
| `crumb('init', tag, options)` | Sends the first view and starts the automatic trackers. The script tag and the image call it for you. `endpoint` is required. `spa`, `links` and `engagement` default to `true`. |
| `crumb('hit', url, { title, referrer, params })` | Sends a view by hand. All arguments are optional. |
| `crumb('reachGoal', name, params)` | Sends a goal, for example `crumb('reachGoal', 'signup', { plan: 'pro' })`. |
| `crumb('consent', true)` | Creates a visitor ID in `localStorage`. Call it only after the visitor agrees. |
| `crumb('consent', false)` | Deletes the visitor ID. Later events cannot be matched to it by ID. |

Crumb sends the full page address, including the query string. Keep secrets such as password reset tokens out of tracked addresses. Keep `params` under about 2,000 characters, because everything travels in one URL.

### Referrers

Each view records where the visitor came from. The first view of a page carries the browser's referrer, and later views carry the previous page. Most sites share only their origin, for example `https://blog.example/` and not the full post address. Some share nothing.

### Consent

Call `crumb('consent', true)` when the visitor clicks yes, not on every page load. Crumb remembers the answer. If your page repeats an old yes after the visitor said no, Crumb creates a new ID.

A visitor ID lasts 390 days, just under 13 months, and visits do not extend it. After that, Crumb deletes it and continues without an ID. Make your banner forget a yes after the same time, so that it asks again.

Call `crumb('consent', false)` when the visitor says no. This saves only the time of the answer on the device, so that an unfinished yes in another tab cannot undo it. Crumb never sends that time.

## iOS apps

Add this repository as a Swift package in Xcode. It needs iOS 17 or later. Create a tag with the app's bundle ID as its host:

```sh
STATS_ORIGIN=https://stats.example.com npm run tag -- "App" com.example.app
```

Start Crumb once, for example in the `init` of your `App`:

```swift
import Crumb

Crumb.start(tag: "3f2b8c1e-9d47-4a6b-8e21-5c0f7a9b1d34", endpoint: URL(string: "https://stats.example.com/pixel.gif")!)
```

| Call | Effect |
| --- | --- |
| `Crumb.view("/settings", title: "Settings")` | Sends a view. Call it when a screen appears, for example in `.onAppear`. The collector records `app://com.example.app/settings`. |
| `Crumb.opened(from: url)` | Sets the referrer of the next view. See below. |
| `Crumb.reachGoal("signup", ["plan": "pro"])` | Sends a goal. |
| `Crumb.consent(true)` | Creates a visitor ID in `UserDefaults` for 390 days. Call it only after the user agrees. |
| `Crumb.consent(false)` | Deletes the visitor ID. |

To record the web page that opened the app through a [universal link](https://developer.apple.com/documentation/xcode/allowing-apps-and-websites-to-link-to-your-content), pass on what iOS reports. Call it before the view for the linked screen:

```swift
.onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
    Crumb.opened(from: activity.referrerURL)
}
```

iOS does not always know the page. The view then carries the previous screen, or no referrer if it is the first. iOS does not report which App Store link led to an install.

The app sends nothing automatically. Events wait up to one hour for a connection, but the app loses them if iOS stops it first.

The package includes a privacy manifest that declares product interaction and a user ID for analytics, without tracking. Check it against your own use, and fill in the App Store privacy answers to match.

## Try it

`npm start` serves the script tag demo on http://127.0.0.1:8080/ and the image demo on http://127.0.0.1:8080/image. It appends events to `events.jsonl`. Set `PORT`, `LOG_FILE` and `TAGS_FILE` to change the port and the files. The collector is a reference for local use: it has no rate limit and no log rotation.

## Test

`npm test` needs Google Chrome. It runs the browser suite against a readable build with a coverage gate, then against the minified build.

`npm run test:model` checks six small TLA+ models, from startup to visitor identity, and replays three of them against `src/crumb.js`. It needs Java and is not part of `npm test`. See [spec/model/README.md](spec/model/README.md).

`npm run test:ios` needs Xcode. It runs the Swift tests and checks that the Swift package reaches the real collector. `npm run test:ios:replay` also needs Java. It checks that the Swift package and the web library handle consent and IDs alike. To run `test:ios` in a simulator, set `IOS_TARGET=simulator` and `IOS_DESTINATION='platform=iOS Simulator,name=iPhone 17e'`.

The rules are in [spec/crumb.md](spec/crumb.md).
