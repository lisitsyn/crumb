# Two tabs can race on consent

`CONSENT.GRANT` reads storage, then writes a new visitor ID. Browsers do not lock `localStorage` between tabs. The model in `spec/model/Consent.tla` shows two results when another tab acts between the read and the write:

- **Withdrawal is lost.** Tab 1 finds no ID. Tab 2 withdraws consent. Tab 1 writes a new ID, and later events carry it. This breaks `CONSENT.WITHDRAW`.
- **One visitor gets two IDs.** Both tabs find no ID, and each writes its own.

The gap is a few instructions in one synchronous call, so both tabs must act at almost the same moment. No test has reproduced it in a browser. A page that calls `crumb('consent', true)` on every load makes it more likely than a page that calls it on a click.

A fix needs a lock between tabs, for example the Web Locks API. That API is asynchronous and needs HTTPS.
