---------------------------- MODULE StartupReplay ----------------------------
EXTENDS Startup, TLC

VARIABLE trace

Log(step, argument) == trace' = Append(trace, <<step, argument, sent'>>)

ReplayInit == Init /\ trace = <<<<"Load", visible, <<>>>>>>

ReplayNext ==
  \/ \E c \in Copies : ScriptRuns(c) /\ Log("ScriptRuns", c)
  \/ VisitorOpensPage /\ Log("VisitorOpensPage", 0)
  \/ \E command \in {"goal", "hit"} : PageCalls(command) /\ Log("PageCalls", command)

ReplaySpec == ReplayInit /\ [][ReplayNext]_<<vars, trace>>

FollowsModel == Init /\ [][Next]_vars
Report == ENABLED ReplayNext \/ PrintT(<<"TRACE", trace>>)
=============================================================================
