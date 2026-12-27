# TLA+ models

Each model checks one aspect of Crumb. TLC, the TLA+ checker, explores every possible order of events within the limits in the `.cfg` file.

Run `npm run test:model`. It needs Java 11 or later: set `JAVA` to its path if `java` is not on your `PATH`. The command downloads TLC 1.7.4 to `.tools/` and verifies its checksum.

| Model | Question | Rules |
| --- | --- | --- |
| [Startup](Startup.tla) | Does the first view go out once, before queued calls, and not during prerendering? | `LIB.ONCE`, `INSTALL.QUEUE`, `VIEW.PRERENDER`, `VIEW.LOAD` |
| [Navigation](Navigation.tla) | Does every address change count once, with the right referrer? | `SPA.NAVIGATE`, `SPA.DEDUPE`, `VIEW.MANUAL`, `VIEW.BFCACHE`, `VIEW.REFERRER` |
| [Image](Image.tla) | Do the image and the view add up without double counting? | `INSTALL.IMAGE` |
| [Consent](Consent.tla) | Do all tabs respect consent? | `CONSENT.GRANT`, `CONSENT.WITHDRAW`, `CONSENT.ORDER` |
| [Identity](Identity.tla) | Does an ID name one visitor, on every visit? | `CONSENT.IDENTITY`, `CONSENT.BLOCKED-STORAGE` |
| [Linking](Linking.tla) | Can view IDs reveal a visitor after a withdrawal? | `CONSENT.UNLINK`, `VIEW.ID` |

`ImageFaults.cfg` checks the image model again and lets any request fail. `Consent.cfg` lets three tabs interrupt each other between storage calls. `ConsentTurns.cfg` lets them act one at a time and also checks `OneIdPerConsent`.

## Replay against the code

`test/translator.js` turns each model step into a call. `test/replay.test.js` compares the real `src/crumb.js` with `Startup`, `Navigation` and `Linking`:

1. TLC runs `StartupReplay`, `NavigationReplay` and `LinkingReplay`. Each one adds a `trace` variable to its model and prints every complete sequence of steps within small limits.
2. The test performs each step on `src/crumb.js` with the fake browser in `test/fake-browser.js`.
3. After each step, the test compares the events that `src/crumb.js` sent with the events in the model. It compares which IDs are equal, because real IDs are random.

Each link of this chain has its own check:

| Link | Check |
| --- | --- |
| Model to replay model | `FollowsModel` rejects a forbidden step. Equal numbers of states and moves reveal a missing step. The test removes each step in turn to confirm this. |
| Replay model to test | The test reads as many sequences as TLC printed, and every step of the translator occurs. |
| Comparison | The replay must fail for wrong expected answers, and for eleven broken copies of `src/crumb.js`. |
| Fake browser to Chrome | `test/replay-chrome.test.js` plays sequences that cover every pair of neighbouring steps in Chrome. The eleven broken copies must fail there too. |

No test can confirm the meaning of a step, for example that `Grant` is `crumb('consent', true)`. Review the `perform` tables in `test/translator.js` when you change them.

`test/replay-ios.test.js` plays the same `Linking` sequences on `ios/Sources/Crumb/Tracker.swift`. Each tab becomes one `Tracker`, and all trackers share one storage. The Swift player must reject the same wrong answers, and three broken copies of `Tracker.swift` must fail. Because the web library and the Swift package both match the model on these sequences, they match each other. Run it with `npm run test:ios:replay`, which needs Java and Xcode.

`Navigation` and `Startup` do not apply to apps. `IOS.REFERRER` has no model: it is one value that the next view uses, and `TrackerTests.swift` covers it. `Consent`, `Identity` and `Image` have no replay.

## What the models found

- **Linking:** a page kept its view ID after a withdrawal, so later events still matched the deleted visitor ID. This is fixed. The variant `view-survives-withdrawal` keeps the mistake as a test.
- **Consent:** a withdrawal was lost when another tab was granting consent at the same moment. This is fixed. The variant `no-withdrawal-check` keeps the mistake as a test, and `test/consent-race.test.js` replays it on `src/crumb.js`.
- **Consent:** two tabs that grant at the same moment can create two IDs. This is open: see `spec/caveats/two-ids-for-one-consent.md`.

## Broken variants

`Bug` turns on one known mistake. `test/model.test.js` confirms that each mistake breaks its property. The `Never…` properties are false on purpose. They confirm that the models reach the interesting states.

## Limits

- The replay covers short sequences: six steps for `Linking`, three moves and two other views for `Navigation`, and two scripts and three calls for `Startup`.
- The Chrome replay holds timers back and imitates prerendering and cache restores, because a test cannot trigger them on demand.
- Each model checks its aspect alone. The browser tests cover how the aspects work together.
- They leave out link clicks, the engagement timer, tag checks and URL limits. The normal tests cover those.
- `Identity` and `Linking` let tabs act one at a time. They stop after nine and eight steps.
- They have no clock. An expired ID follows the same path as a withdrawn one: see `CONSENT.LIFETIME`.
- They treat random IDs and withdrawal times as unique. They do not cover links through the user agent, the page URL or the time of an event.
- They assume that a request arrives at most once. The collector does not detect a request that a browser or proxy repeats.
- They assume that a page defines the `crumb` stub before it calls `crumb`.
