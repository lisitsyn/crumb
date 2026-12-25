# Two tabs can create two IDs for one consent

When two tabs grant consent at almost the same moment, both can find no visitor ID, and each saves its own. The last one stays. An event sent in between can carry the other ID, so one visitor counts as two. The model shows this when `TabsTakeTurns` is `FALSE`.

In the same narrow gap, a tab that deletes an outdated ID can delete a new one. The visitor then stays anonymous until the next consent.

This does not affect consent: a withdrawal invalidates both IDs. A fix needs a lock between tabs, which makes consent calls asynchronous.
