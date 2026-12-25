------------------------------ MODULE Consent -------------------------------
EXTENDS Naturals, TLC

CONSTANTS Tabs, MaxIds, MaxPeriods, TabsTakeTurns, Bug

VARIABLES stored, withdrawal, nextId, step, held, granted, sent

vars == <<stored, withdrawal, nextId, step, held, granted, sent>>

None == 0
Nothing == [id |-> None, withdrawal |-> 1]
Symmetry == Permutations(Tabs)

Init ==
  /\ stored = Nothing
  /\ withdrawal = 1
  /\ nextId = 1
  /\ step = [t \in Tabs |-> "idle"]
  /\ held = [t \in Tabs |-> Nothing]
  /\ granted = FALSE
  /\ sent = {}

IsValid(record) ==
  record.id # None /\ (Bug = "no-withdrawal-check" \/ record.withdrawal = withdrawal)

VisitorId(record) == IF IsValid(record) THEN record.id ELSE None

Go(t, from, to) == step[t] = from /\ step' = [step EXCEPT ![t] = to]

Forget(t) == held' = IF Bug = "id-in-memory" THEN held ELSE [held EXCEPT ![t] = Nothing]

Begin(t, to) ==
  /\ TabsTakeTurns => \A other \in Tabs : step[other] = "idle"
  /\ Go(t, "idle", to)

SendReadsId(t) ==
  /\ Begin(t, "sending")
  /\ held' = [held EXCEPT ![t] = IF Bug = "id-in-memory" /\ @.id # None THEN @ ELSE stored]
  /\ UNCHANGED <<stored, withdrawal, nextId, granted, sent>>

SendChecksWithdrawal(t) ==
  /\ Go(t, "sending", "idle")
  /\ sent' = sent \cup {[id |-> IF Bug = "id-in-memory" THEN held[t].id ELSE VisitorId(held[t]),
                         granted |-> granted, period |-> withdrawal]}
  /\ Forget(t)
  /\ UNCHANGED <<stored, withdrawal, nextId, granted>>

GrantReadsWithdrawal(t) ==
  /\ Begin(t, "granting")
  /\ held' = [held EXCEPT ![t] = [id |-> None, withdrawal |-> withdrawal]]
  /\ granted' = TRUE
  /\ UNCHANGED <<stored, withdrawal, nextId, sent>>

GrantReadsId(t) ==
  /\ Go(t, "granting", IF IsValid(stored) THEN "idle" ELSE "saving")
  /\ IF IsValid(stored) THEN Forget(t) ELSE UNCHANGED held
  /\ UNCHANGED <<stored, withdrawal, nextId, granted, sent>>

GrantSavesId(t) ==
  /\ nextId <= MaxIds
  /\ Go(t, "saving", "announcing")
  /\ stored' = [id |-> nextId, withdrawal |-> held[t].withdrawal]
  /\ nextId' = nextId + 1
  /\ UNCHANGED <<withdrawal, held, granted, sent>>

GrantReadsIdAgain(t) ==
  /\ Go(t, "announcing", IF IsValid(stored) THEN "sending" ELSE "idle")
  /\ held' = [held EXCEPT ![t] = IF IsValid(stored) THEN stored ELSE Nothing]
  /\ UNCHANGED <<stored, withdrawal, nextId, granted, sent>>

WithdrawSavesTime(t) ==
  /\ withdrawal < MaxPeriods
  /\ Begin(t, "withdrawing")
  /\ withdrawal' = withdrawal + 1
  /\ granted' = FALSE
  /\ UNCHANGED <<stored, nextId, held, sent>>

WithdrawDeletesId(t) ==
  /\ Go(t, "withdrawing", "idle")
  /\ stored' = Nothing
  /\ held' = [held EXCEPT ![t] = Nothing]
  /\ UNCHANGED <<withdrawal, nextId, granted, sent>>

Next ==
  \E t \in Tabs :
    \/ SendReadsId(t) \/ SendChecksWithdrawal(t)
    \/ GrantReadsWithdrawal(t) \/ GrantReadsId(t) \/ GrantSavesId(t) \/ GrantReadsIdAgain(t)
    \/ WithdrawSavesTime(t) \/ WithdrawDeletesId(t)

Spec == Init /\ [][Next]_vars

-----------------------------------------------------------------------------

Identified == {event \in sent : event.id # None}

NoIdWithoutConsent == \A event \in Identified : event.granted
NewConsentGetsANewId == \A a, b \in Identified : a.id = b.id => a.period = b.period
OneIdPerConsent == \A a, b \in Identified : a.period = b.period => a.id = b.id

NeverUsesTwoIds == \A a, b \in Identified : a.id = b.id
=============================================================================
