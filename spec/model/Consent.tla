------------------------------ MODULE Consent -------------------------------
EXTENDS Naturals

CONSTANTS Tabs, MaxIds, MaxPeriods, TabsTakeTurns, Bug

VARIABLES storage, nextId, step, memory, granted, period, sent

vars == <<storage, nextId, step, memory, granted, period, sent>>

None == 0

VisitorId(t) == IF Bug = "id-in-memory" THEN memory[t] ELSE storage

Send(id) == sent' = sent \cup {[id |-> id, granted |-> granted', period |-> period']}

Init ==
  /\ storage = None
  /\ nextId = 1
  /\ step = [t \in Tabs |-> "idle"]
  /\ memory = [t \in Tabs |-> None]
  /\ granted = FALSE
  /\ period = 1
  /\ sent = {}

MayAct(t) == step[t] = "idle" /\ (TabsTakeTurns => \A other \in Tabs : step[other] = "idle")

LoadPage(t) ==
  /\ MayAct(t)
  /\ memory' = [memory EXCEPT ![t] = storage]
  /\ UNCHANGED <<storage, nextId, step, granted, period, sent>>

SendEvent(t) ==
  /\ MayAct(t)
  /\ UNCHANGED <<storage, nextId, step, memory, granted, period>>
  /\ Send(VisitorId(t))

GrantReads(t) ==
  /\ MayAct(t)
  /\ granted' = TRUE
  /\ step' = [step EXCEPT ![t] = IF VisitorId(t) = None THEN "write" ELSE "idle"]
  /\ UNCHANGED <<storage, nextId, memory, period, sent>>

GrantWrites(t) ==
  /\ step[t] = "write"
  /\ nextId <= MaxIds
  /\ storage' = nextId
  /\ memory' = [memory EXCEPT ![t] = nextId]
  /\ nextId' = nextId + 1
  /\ step' = [step EXCEPT ![t] = "announce"]
  /\ UNCHANGED <<granted, period, sent>>

GrantAnnounces(t) ==
  /\ step[t] = "announce"
  /\ step' = [step EXCEPT ![t] = "idle"]
  /\ UNCHANGED <<storage, nextId, memory, granted, period>>
  /\ IF storage = None THEN UNCHANGED sent ELSE Send(VisitorId(t))

Withdraw(t) ==
  /\ MayAct(t)
  /\ period < MaxPeriods
  /\ storage' = None
  /\ memory' = [memory EXCEPT ![t] = None]
  /\ granted' = FALSE
  /\ period' = period + 1
  /\ UNCHANGED <<nextId, step, sent>>

Next ==
  \E t \in Tabs :
    \/ LoadPage(t)
    \/ SendEvent(t)
    \/ GrantReads(t)
    \/ GrantWrites(t)
    \/ GrantAnnounces(t)
    \/ Withdraw(t)

Spec == Init /\ [][Next]_vars

-----------------------------------------------------------------------------

TypeOK ==
  /\ storage \in 0..MaxIds
  /\ nextId \in 1..(MaxIds + 1)
  /\ step \in [Tabs -> {"idle", "write", "announce"}]
  /\ memory \in [Tabs -> 0..MaxIds]
  /\ granted \in BOOLEAN
  /\ period \in 1..MaxPeriods

NoIdWithoutConsent == \A event \in sent : event.id # None => event.granted

OneIdPerConsent ==
  \A a, b \in sent :
    a.id # None /\ b.id # None => (a.id = b.id <=> a.period = b.period)

NeverUsesTwoIds == \A a, b \in sent : a.id # None /\ b.id # None => a.id = b.id
=============================================================================
