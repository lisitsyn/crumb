------------------------------ MODULE Identity -------------------------------
EXTENDS Naturals

CONSTANTS Browsers, MaxSteps, Bug

VARIABLES blocked, storage, granted, period, nextId, steps, sent

vars == <<blocked, storage, granted, period, nextId, steps, sent>>

None == 0
NewId == IF Bug = "same-id-for-everyone" THEN 1 ELSE nextId

Init ==
  /\ blocked \in [Browsers -> BOOLEAN]
  /\ storage = [b \in Browsers |-> None]
  /\ granted = [b \in Browsers |-> FALSE]
  /\ period = [b \in Browsers |-> 1]
  /\ nextId = 1
  /\ steps = 0
  /\ sent = {}

Store(b, isNeeded) ==
  IF isNeeded /\ ~blocked[b]
  THEN storage' = [storage EXCEPT ![b] = NewId] /\ nextId' = nextId + 1
  ELSE UNCHANGED <<storage, nextId>>

Send(b) ==
  sent' = sent \cup {[browser |-> b, id |-> storage'[b],
                      granted |-> granted'[b], period |-> period[b]]}

Visit(b) ==
  /\ Store(b, \/ Bug = "id-before-consent" /\ storage[b] = None
              \/ Bug = "id-per-page" /\ storage[b] # None)
  /\ UNCHANGED <<granted, period>>
  /\ Send(b)

Grant(b) ==
  /\ granted' = [granted EXCEPT ![b] = TRUE]
  /\ Store(b, storage[b] = None)
  /\ UNCHANGED period
  /\ Send(b)

Withdraw(b) ==
  /\ granted[b]
  /\ granted' = [granted EXCEPT ![b] = FALSE]
  /\ storage' = [storage EXCEPT ![b] = None]
  /\ period' = [period EXCEPT ![b] = @ + 1]
  /\ UNCHANGED <<nextId, sent>>

Next ==
  /\ steps < MaxSteps
  /\ steps' = steps + 1
  /\ UNCHANGED blocked
  /\ \E b \in Browsers : Visit(b) \/ Grant(b) \/ Withdraw(b)

Spec == Init /\ [][Next]_vars

-----------------------------------------------------------------------------

Identified == {event \in sent : event.id # None}

NoIdWithoutConsent == \A event \in Identified : event.granted
BlockedStorageStaysAnonymous == \A event \in Identified : ~blocked[event.browser]
VisitorsNeverShareAnId == \A a, b \in Identified : a.id = b.id => a.browser = b.browser
NewConsentGetsANewId == \A a, b \in Identified : a.id = b.id => a.period = b.period
ReturningVisitorIsRecognized ==
  \A a, b \in sent :
    (/\ a.browser = b.browser
     /\ a.period = b.period
     /\ a.granted /\ b.granted
     /\ ~blocked[a.browser]) => a.id # None /\ a.id = b.id

NeverConsentsAgain == \A a, b \in Identified : a.browser = b.browser => a.id = b.id
=============================================================================
