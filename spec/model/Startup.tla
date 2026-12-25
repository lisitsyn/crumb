------------------------------- MODULE Startup -------------------------------
EXTENDS Naturals, Sequences

CONSTANTS Copies, MaxCalls, Bug

VARIABLES visible, copies, ready, queue, made, sent

vars == <<visible, copies, ready, queue, made, sent>>

Init ==
  /\ visible \in BOOLEAN
  /\ copies = [c \in Copies |-> "loading"]
  /\ ready = FALSE
  /\ queue = <<>>
  /\ made = <<>>
  /\ sent = <<>>

Start ==
  IF ready /\ Bug # "no-ready-guard"
  THEN UNCHANGED <<ready, queue, sent>>
  ELSE /\ ready' = TRUE
       /\ queue' = <<>>
       /\ sent' = IF Bug = "queue-first"
                  THEN sent \o queue \o <<"first view">>
                  ELSE sent \o <<"first view">> \o queue

ScriptRuns(c) ==
  /\ copies[c] = "loading"
  /\ UNCHANGED <<visible, made>>
  /\ IF visible \/ Bug = "prerender-starts"
     THEN copies' = [copies EXCEPT ![c] = "done"] /\ Start
     ELSE copies' = [copies EXCEPT ![c] = "waiting"] /\ UNCHANGED <<ready, queue, sent>>

VisitorOpensPage ==
  /\ ~visible
  /\ visible' = TRUE
  /\ copies' = [c \in Copies |-> IF copies[c] = "waiting" THEN "done" ELSE copies[c]]
  /\ UNCHANGED made
  /\ IF \E c \in Copies : copies[c] = "waiting"
     THEN Start
     ELSE UNCHANGED <<ready, queue, sent>>

PageCalls(command) ==
  /\ Len(made) < MaxCalls
  /\ made' = Append(made, command)
  /\ UNCHANGED <<visible, copies, ready>>
  /\ IF ready
     THEN sent' = Append(sent, command) /\ UNCHANGED queue
     ELSE queue' = Append(queue, command) /\ UNCHANGED sent

Next ==
  \/ \E c \in Copies : ScriptRuns(c)
  \/ VisitorOpensPage
  \/ \E command \in {"goal", "hit"} : PageCalls(command)

Spec == Init /\ [][Next]_vars /\ \A c \in Copies : WF_vars(ScriptRuns(c))

-----------------------------------------------------------------------------

IsCall(event) == event # "first view"
IsFirstView(event) == event = "first view"

OneFirstView == Len(SelectSeq(sent, IsFirstView)) <= 1
FirstViewLeads == sent # <<>> => IsFirstView(sent[1])
CallsKeepTheirOrder == SelectSeq(sent, IsCall) \o queue = made
PrerenderIsSilent == ~visible => sent = <<>>
OpenPageIsCounted == visible ~> (sent # <<>>)

NeverStartsWithQueuedCalls == ~(ready /\ Len(made) = MaxCalls /\ Len(sent) > MaxCalls
                                /\ \E c \in Copies : copies[c] = "loading")
=============================================================================
