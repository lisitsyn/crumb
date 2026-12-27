------------------------------ MODULE Navigation -----------------------------
EXTENDS Naturals, Sequences

CONSTANTS Addresses, MaxMoves, MaxOthers, Bug

VARIABLES address, seen, timers, moves, others, views

vars == <<address, seen, timers, moves, others, views>>

Referrer(why) ==
  CASE why = "restore" /\ Bug # "restore-names-itself" -> "outside"
    [] why # "restore" /\ Bug = "outside-repeats" -> "outside"
    [] OTHER -> seen

View(why) == Append(views, [why |-> why, address |-> address, from |-> Referrer(why)])

Init ==
  /\ address \in Addresses
  /\ seen = address
  /\ timers = 0
  /\ moves = 0
  /\ others = 0
  /\ views = <<[why |-> "first", address |-> address, from |-> "outside"]>>

Move(target) ==
  /\ moves < MaxMoves
  /\ moves' = moves + 1
  /\ address' = target
  /\ timers' = timers + 1
  /\ UNCHANGED <<seen, others, views>>

TimerFires ==
  /\ timers > 0
  /\ timers' = timers - 1
  /\ UNCHANGED <<address, moves, others>>
  /\ IF address # seen \/ Bug = "no-address-check"
     THEN views' = View("move") /\ seen' = address
     ELSE UNCHANGED <<views, seen>>

OtherView(why) ==
  /\ others < MaxOthers
  /\ others' = others + 1
  /\ views' = View(why)
  /\ seen' = IF Bug = "hit-not-seen" THEN seen ELSE address
  /\ UNCHANGED <<address, timers, moves>>

Next ==
  \/ \E target \in Addresses : Move(target)
  \/ TimerFires
  \/ \E why \in {"hit", "restore"} : OtherView(why)

Spec == Init /\ [][Next]_vars /\ WF_vars(TimerFires)

-----------------------------------------------------------------------------

MovesCountOnce ==
  \A i \in 2..Len(views) :
    views[i].why = "move" => views[i].address # views[i - 1].address
ViewsNameThePreviousView ==
  \A i \in 1..Len(views) :
    views[i].why \in {"move", "hit"} => views[i].from = views[i - 1].address
LoadsNameTheOutsidePage ==
  \A i \in 1..Len(views) :
    views[i].why \in {"first", "restore"} => views[i].from = "outside"
AddressIsCounted == timers = 0 => views[Len(views)].address = address
LastAddressIsCounted == <>[](views[Len(views)].address = address)

NeverMergesMoves == ~(moves = 2 /\ timers = 0 /\ others = 0 /\ Len(views) = 2)
=============================================================================
