------------------------------- MODULE Linking -------------------------------
EXTENDS Naturals

CONSTANTS Tabs, MaxSteps, Bug

VARIABLES storage, period, view, linked, nextId, nextView, steps, sent

vars == <<storage, period, view, linked, nextId, nextView, steps, sent>>

None == 0

Init ==
  /\ storage = None
  /\ period = 1
  /\ view = [t \in Tabs |-> None]
  /\ linked = [t \in Tabs |-> None]
  /\ nextId = 1
  /\ nextView = 1
  /\ steps = 0
  /\ sent = {}

Send(t, isNewView) ==
  LET visitorChanged == linked[t] # None /\ storage' # linked[t]
      rotates == isNewView \/ (visitorChanged /\ Bug # "view-survives-withdrawal")
      eventView == IF rotates THEN nextView ELSE view[t]
  IN /\ view' = [view EXCEPT ![t] = eventView]
     /\ nextView' = IF rotates THEN nextView + 1 ELSE nextView
     /\ linked' = [linked EXCEPT ![t] = storage']
     /\ sent' = sent \cup {[tab |-> t, view |-> eventView, id |-> storage', period |-> period]}

SendView(t) == UNCHANGED <<storage, period, nextId>> /\ Send(t, TRUE)

SendGoal(t) == view[t] # None /\ UNCHANGED <<storage, period, nextId>> /\ Send(t, FALSE)

Grant(t) ==
  /\ view[t] # None
  /\ storage = None
  /\ storage' = nextId
  /\ nextId' = nextId + 1
  /\ UNCHANGED period
  /\ Send(t, FALSE)

Withdraw ==
  /\ storage # None
  /\ storage' = None
  /\ period' = period + 1
  /\ UNCHANGED <<view, linked, nextId, nextView, sent>>

Next ==
  /\ steps < MaxSteps
  /\ steps' = steps + 1
  /\ \/ Withdraw
     \/ \E t \in Tabs : SendView(t) \/ SendGoal(t) \/ Grant(t)

Spec == Init /\ [][Next]_vars

-----------------------------------------------------------------------------

Identified == {event \in sent : event.id # None}

ViewsBelongToOneTab == \A a, b \in sent : a.view = b.view => a.tab = b.tab
ViewsNameOneVisitor == \A a, b \in Identified : a.view = b.view => a.id = b.id
WithdrawalBreaksTheLink ==
  \A a \in Identified, b \in sent : a.view = b.view => b.period <= a.period

NeverLinksAViewFromBeforeConsent ==
  \A a \in Identified, b \in sent : a.view = b.view => b.id # None
NeverIdentifiesTwoTabs == \A a, b \in Identified : a.tab = b.tab
=============================================================================
