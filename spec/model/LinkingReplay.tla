---------------------------- MODULE LinkingReplay ----------------------------
EXTENDS Linking, Sequences, TLC

VARIABLE trace

Log(step, t, event) == trace' = Append(trace, <<step, t, event>>)
LogEvent(step, t) == Log(step, t, <<view'[t], linked'[t]>>)

ReplayInit == Init /\ trace = <<>>

ReplayNext ==
  /\ steps < MaxSteps
  /\ steps' = steps + 1
  /\ \/ Withdraw /\ Log("Withdraw", 0, <<>>)
     \/ \E t \in Tabs :
          \/ SendView(t) /\ LogEvent("SendView", t)
          \/ SendGoal(t) /\ LogEvent("SendGoal", t)
          \/ Grant(t) /\ LogEvent("Grant", t)

ReplaySpec == ReplayInit /\ [][ReplayNext]_<<vars, trace>>

FollowsModel == Spec
Report == ENABLED ReplayNext \/ PrintT(<<"TRACE", trace>>)
=============================================================================
