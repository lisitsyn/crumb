-------------------------------- MODULE Image --------------------------------
EXTENDS Integers, FiniteSets

CONSTANTS Loads, Faulty, Bug

VARIABLES js, opened, image, view

vars == <<js, opened, image, view>>

Init ==
  /\ js \in [Loads -> BOOLEAN]
  /\ opened \in [Loads -> BOOLEAN]
  /\ image = [l \in Loads |-> "flying"]
  /\ view = [l \in Loads |-> "none"]

ImageArrives(l) ==
  /\ image[l] = "flying"
  /\ image' = [image EXCEPT ![l] = "recorded"]
  /\ UNCHANGED <<js, opened, view>>

LibraryStarts(l) ==
  /\ js[l]
  /\ opened[l]
  /\ image[l] = "recorded" \/ Bug = "library-does-not-wait"
  /\ view[l] = "none"
  /\ view' = [view EXCEPT ![l] = "flying"]
  /\ UNCHANGED <<js, opened, image>>

ViewArrives(l) ==
  /\ view[l] = "flying"
  /\ view' = [view EXCEPT ![l] = "recorded"]
  /\ UNCHANGED <<js, opened, image>>

RequestFails(l) ==
  /\ Faulty
  /\ UNCHANGED <<js, opened>>
  /\ \/ image[l] = "flying" /\ image' = [image EXCEPT ![l] = "lost"] /\ UNCHANGED view
     \/ view[l] \in {"none", "flying"} /\ view' = [view EXCEPT ![l] = "lost"] /\ UNCHANGED image

Next == \E l \in Loads : ImageArrives(l) \/ LibraryStarts(l) \/ ViewArrives(l) \/ RequestFails(l)

Spec ==
  /\ Init
  /\ [][Next]_vars
  /\ \A l \in Loads : WF_vars(ImageArrives(l)) /\ WF_vars(LibraryStarts(l)) /\ WF_vars(ViewArrives(l))

-----------------------------------------------------------------------------

Images == {l \in Loads : image[l] = "recorded"}
Views == {l \in Loads : view[l] = "recorded"}
WithoutView == {l \in Loads : ~js[l] \/ ~opened[l]}
CountedViews(l) ==
  (IF l \in Views THEN 1 ELSE 0) + (IF Bug = "image-is-view" /\ l \in Images THEN 1 ELSE 0)
Estimate == Cardinality(Images) - Cardinality(Views)

EachLoadCountsOnce == \A l \in Loads : CountedViews(l) <= 1
ViewsFollowTheirImage == Views \subseteq Images
EstimateIsNeverNegative == Estimate >= 0
EstimateBecomesExact == <>[](Estimate = Cardinality(WithoutView))
EveryImageArrives == <>[](Images = Loads)

NeverMissesAView == ~(\E l \in Loads : js[l] /\ opened[l] /\ image[l] = "recorded" /\ view[l] = "lost")
=============================================================================
