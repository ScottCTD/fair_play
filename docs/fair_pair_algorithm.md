Here is the current scheduling design.

It matches the live implementation:

* event-driven, not round-based
* no batching
* no reservations
* supports multiple open tables at once
* always fills as many open tables as possible
* prioritizes player game balance before pair-repeat fairness
* optionally prefers similar-Elo pairings
* uses the current global Elo snapshot at scheduler time
* keeps table continuity separate from pair selection

---

# 1. Core rule

At each scheduling tick, consider only:

* tables that are open right now
* players that are idle right now

Choose the best set of disjoint pairs for that exact live state.

This is not a round system. It is an event-driven dispatcher.

---

# 2. State model

For each idle player, track:

* `completed_games_count`
* `ready_since`
* `last_table_number`
* current Elo rating

For each session pair, track:

* `completed_count`
* `last_completed_at`

Only completed non-void wins count toward player-game and pair-repeat fairness.

Elo has a different role:

* Elo never overrides fairness priorities above it
* Elo is only a later tie-breaker if `elo_aware_scheduling` is enabled
* the scheduler reads each player's current global rating at the instant of the scheduling tick
* in-progress encounters do not affect that rating snapshot
* for `BO3` and `BO5`, ratings are rebuilt from per-game winners, but only after the encounter is completed or corrected

So:

* fairness counts are encounter-level for scheduling
* Elo movement is game-level for completed best-of encounters

---

# 3. Candidate plans

At scheduler time:

* let `T` be the currently open tables
* let `I` be the currently idle players
* let `k = min(|T|, floor(|I| / 2))`

Enumerate all disjoint feasible pair-sets of size `k`.

If `k = 0`, stop.

---

# 4. Plan ranking order

Compare candidate plans lexicographically in this exact order:

## Priority 1: maximize number of pairs

Never leave a table empty if a legal match can start.

## Priority 2: player game balance

For a plan `M`, collect the completed-game counts of every selected player and sort them ascending.

The better plan has the lexicographically smaller profile.

Natural meaning:

> first serve the players who are currently most behind on total games.

## Priority 3: pair fairness

For a plan `M`, collect the selected pair repeat counts and sort them descending.

The better plan has the lexicographically smaller profile.

Natural meaning:

> after player-level fairness is respected, avoid overusing the same pair.

## Priority 4: wait fairness

For a pair `(u, v)`, define its wait anchor as `max(ready_since(u), ready_since(v))`.

For a plan `M`, sort those anchors ascending.

The better plan has the lexicographically smaller profile.

Natural meaning:

> after game balance and pair fairness tie, prefer pairs whose players have truly waited.

## Priority 5: optional Elo similarity

If `elo_aware_scheduling` is enabled for the session:

* compute `abs(elo(u) - elo(v))` for each selected pair
* sort those gaps ascending
* prefer the lexicographically smaller profile

If the flag is disabled, Elo is ignored completely.

Important detail:

* this uses the already-committed rating snapshot from completed encounter history
* a live `BO3`/`BO5` that is currently 1-0 or 2-1 does not partially update scheduler Elo mid-series
* once that encounter is completed, its game-by-game Elo effect is included in future scheduling ticks

## Priority 6: deterministic order

If plans are still tied, compare canonical pairing ids.

---

# 5. Table assignment

After choosing the winning pair-set, assign those pairs to currently open tables by minimum total switch cost.

This step is separate from pair selection.

For a player:

* cost `0` if the assigned table matches their last table
* cost `1` if they have a known different last table
* cost `0` if no last table is known

Choose the minimum-cost one-to-one assignment.

---

# 6. Final algorithm

```text
SchedulerTick(session):

1. Read the current live session state.
2. Build the currently open tables and idle players.
3. Let k = min(open tables, floor(idle players / 2)).
4. Enumerate all feasible disjoint pair-sets of size k.
5. Rank plans by:
   a. larger cardinality
   b. smaller player-game profile
   c. smaller pair-repeat profile
   d. smaller wait profile
   e. smaller Elo-gap profile if enabled
   f. canonical pairing ids
6. Choose the winning plan.
7. Assign its pairs to open tables by minimum switch cost.
8. Revalidate before starting.
9. Start the encounters.
```

---

# 7. One-sentence summary

At every scheduling event, choose the maximum-size set of disjoint idle pairs that most improves player game balance, then minimizes pair overuse, then serves longer-waiting players, then optionally prefers similar Elo, and finally keeps players on their previous tables when possible.

---

# 8. Elo note for best-of encounters

The live app now records `BO3` and `BO5` encounters game by game.

That affects ratings like this:

* `BO1`: one game winner, one Elo event
* `BO3`: up to three recorded games, Elo rebuilt from each recorded game winner after the series is completed
* `BO5`: up to five recorded games, Elo rebuilt from each recorded game winner after the series is completed
* void encounters do not move Elo

This does **not** change the scheduler priority order.

It only changes:

* the rating snapshot that future Elo-aware scheduling reads
* the final rating delta of a completed best-of encounter
