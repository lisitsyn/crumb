--------------------------- MODULE NavigationReplay ---------------------------
EXTENDS Navigation, TLC

VARIABLE trace

Log(step, argument) ==
  trace' = Append(trace, <<step, argument, Len(views'), views'[Len(views')].address, timers', views'[Len(views')].from>>)

ReplayInit == Init /\ trace = <<<<"Open", address, 1, address, 0, "outside">>>>

ReplayNext ==
  \/ \E target \in Addresses : Move(target) /\ Log("Move", target)
  \/ TimerFires /\ Log("TimerFires", "")
  \/ \E why \in {"hit", "restore"} : OtherView(why) /\ Log("OtherView", why)

ReplaySpec == ReplayInit /\ [][ReplayNext]_<<vars, trace>>

FollowsModel == Init /\ [][Next]_vars
Report == ENABLED ReplayNext \/ PrintT(<<"TRACE", trace>>)
=============================================================================
