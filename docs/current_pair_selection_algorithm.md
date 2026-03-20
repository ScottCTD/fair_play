# Current Next-Pair Selection And Optimization Algorithm

This document formalizes the current implementation used to:

1. materialize all session pairings,
2. compute the metrics used for scheduling,
3. rank eligible pairings for the "next pair" suggestion, and
4. start a new encounter.

It describes the behavior implemented in:

- `supabase/migrations/0006_live_sessions.sql`
- `supabase/migrations/0010_public_floor_access.sql`

The document is intentionally implementation-faithful. It describes the algorithm that exists today, not an aspirational redesign.

## Scope

The current system does not run a global optimizer across all open tables. Instead, it uses a greedy single-step selection rule:

- generate the set of currently eligible pairings,
- sort them by a lexicographic priority key,
- choose rank 1 when the caller does not specify a pairing explicitly.

Therefore, "optimization" in the current implementation means lexicographic minimization of a local ranking key, not global search, not maximum matching, and not lookahead scheduling.

## Formal Model

Let:

- `V = {v_1, ..., v_n}` be the set of players in a session.
- `P` be the set of unordered pairings:
  `P = { {u, v} | u in V, v in V, u != v }`.
- `E` be the set of encounters already created for the session.
- `A` be the set of players currently active in an unfinished encounter.
- `ACTIVE(e)` mean `e.completed_at = null`.
- `COMPLETED_FOR_PAIRING(e, p)` mean:
  - `e.pairing_id = p.id`, and
  - `e.outcome in {player1_win, player2_win, tie}`.

Important current implementation detail:

- `void` encounters are not counted as completed pair repetitions for scheduling metrics.
- An unfinished encounter contributes to player recency through `started_at`.
- A finished encounter contributes to player recency through `completed_at`, because `completed_at >= started_at`.

## Canonical Pair Representation

Each stored pairing is canonicalized as:

- `player1_id = min_uuid(u, v)`
- `player2_id = max_uuid(u, v)`

This means the session stores each unordered pair exactly once.

## Algorithm 1: Session Pair Materialization

When a session is created, the system precomputes every unordered pair from the roster and inserts all of them into `session_pairings`.

### Preconditions

- At least 3 players.
- No null player ids.
- No duplicate player ids.
- Every player exists and is active.
- `table_count >= 1`.

### Output

- One `session_players` row per rostered player.
- One `session_pairings` row per unordered player pair.

### Formal Pseudocode

```text
ALGORITHM CreateSessionPairings
INPUT:
    player_ids = [p_1, p_2, ..., p_n]
PRECONDITIONS:
    n >= 3
    all p_i are non-null
    all p_i are distinct
    every p_i is an active player
OUTPUT:
    pairings P_session

P_session <- empty set

FOR i <- 1 TO n DO
    FOR j <- i + 1 TO n DO
        a <- min_uuid(player_ids[i], player_ids[j])
        b <- max_uuid(player_ids[i], player_ids[j])
        P_session <- P_session union {(a, b)}
    END FOR
END FOR

RETURN P_session
```

### Result Size

For `n` players, the session contains exactly:

`|P| = n(n - 1) / 2`

pairings.

## Algorithm 2: Pairing Metric Rebuild

The scheduler depends on two persisted pairing metrics:

- `completed_count(p)`
- `last_completed_at(p)`

These are rebuilt from encounter history after encounter completion and after encounter correction.

### Definitions

For each pairing `p`:

- `completed_count(p) = | { e in E : COMPLETED_FOR_PAIRING(e, p) } |`
- `last_completed_at(p) = max { e.completed_at : COMPLETED_FOR_PAIRING(e, p) }`

If the set is empty, then:

- `completed_count(p) = 0`
- `last_completed_at(p) = null`

### Formal Pseudocode

```text
ALGORITHM RebuildPairingMetrics
INPUT:
    session_id
STATE:
    pairings P_session
    encounters E_session

FOR EACH pairing p IN P_session DO
    S <- { e IN E_session :
           e.pairing_id = p.id AND
           e.outcome IN {player1_win, player2_win, tie} }

    p.completed_count <- |S|

    IF S is empty THEN
        p.last_completed_at <- null
    ELSE
        p.last_completed_at <- max_{e in S}(e.completed_at)
    END IF
END FOR
```

### Trigger Points

This rebuild is called after:

- `record_session_encounter`
- `correct_session_encounter`

It is not called when an encounter merely starts, because starting an encounter does not change `completed_count` or `last_completed_at`.

## Algorithm 3: Player Activity Derivation

The suggestion query derives player recency dynamically from encounter history.

For each player `x`, define:

`last_active_at(x) = max { activity_time(e, x) : e involves x }`

where:

- `activity_time(e, x) = max(e.started_at, coalesce(e.completed_at, e.started_at))`

Because `completed_at >= started_at` for finished encounters, this simplifies operationally to:

- unfinished encounter contribution: `started_at`
- finished encounter contribution: `completed_at`

If player `x` has no encounter history in the session, the query uses:

- `last_active_at(x) = session.created_at`

This fallback makes never-played players appear maximally idle within the session.

### Formal Pseudocode

```text
FUNCTION LastActiveAt(player x, session s, encounters E_session):
    T <- empty set

    FOR EACH encounter e IN E_session DO
        IF x is not a participant in e THEN
            CONTINUE
        END IF

        t <- max(e.started_at, coalesce(e.completed_at, e.started_at))
        T <- T union {t}
    END FOR

    IF T is empty THEN
        RETURN s.created_at
    END IF

    RETURN max(T)
```

## Algorithm 4: Eligible Pair Set

A pairing is eligible for suggestion if and only if:

1. neither player is currently active in any unfinished encounter, and
2. the pairing itself is not already active in an unfinished encounter.

Formally, for pairing `p = (u, v)`:

`Eligible(p) iff (u not in A) and (v not in A) and (there does not exist e in E such that ACTIVE(e) and e.pairing_id = p.id)`

In the current schema, condition 2 is partly implied by condition 1, but the implementation checks both.

### Formal Pseudocode

```text
FUNCTION IsEligible(pairing p = (u, v), active_players A, encounters E_session):
    IF u IN A OR v IN A THEN
        RETURN false
    END IF

    IF EXISTS e IN E_session SUCH THAT
       e.pairing_id = p.id AND
       e.completed_at = null THEN
        RETURN false
    END IF

    RETURN true
```

## Algorithm 5: Suggestion Ranking

For every eligible pairing `p = (u, v)`, the system computes the lexicographic ranking key:

`K(p) = (`

- `completed_count(p),`
- `max(last_active_at(u), last_active_at(v)),`
- `min(last_active_at(u), last_active_at(v)),`
- `coalesce(last_completed_at(p), -infinity),`
- `u,`
- `v`

`)`

The query sorts all eligible pairings by ascending `K(p)`.

The `suggestion_rank` is then the 1-based row number in this sorted order.

### Formal Meaning Of Each Term

The ordering is:

1. minimize repeat count for the same pairing,
2. among those, minimize the more-recently-active player in the pair,
3. among those, minimize the less-recently-active player in the pair,
4. among those, prefer the pairing whose last completed meeting was furthest in the past,
5. break any remaining ties deterministically by canonical player ids.

### Formal Pseudocode

```text
ALGORITHM RankEligiblePairings
INPUT:
    session s
    pairings P_session
    encounters E_session
OUTPUT:
    ordered list L

A <- { players participating in unfinished encounters in E_session }
C <- empty list

FOR EACH pairing p = (u, v) IN P_session DO
    IF NOT IsEligible(p, A, E_session) THEN
        CONTINUE
    END IF

    c <- completed_count(p)
    lu <- LastActiveAt(u, s, E_session)
    lv <- LastActiveAt(v, s, E_session)
    lp <- last_completed_at(p)

    key(p) <- (
        c,
        max(lu, lv),
        min(lu, lv),
        coalesce(lp, -infinity),
        u,
        v
    )

    append p to C
END FOR

L <- C sorted by ascending key(p)

FOR i <- 1 TO |L| DO
    suggestion_rank(L[i]) <- i
END FOR

RETURN L
```

## Algorithm 6: Next-Pair Selection In `start_session_encounter`

When `start_session_encounter` is called without an explicit `pairing_id`, it selects:

`arg min over eligible p of K(p)`

That is exactly the first row returned by `list_session_suggestions`.

When `pairing_id` is supplied explicitly, the function does not optimize. It validates the requested pairing and starts it if all runtime constraints still hold.

### Runtime Constraints Enforced Before Start

The function rejects the start if any of the following are true:

- the session does not exist,
- the session is not active,
- the requested table number is invalid,
- the requested table already has an active encounter,
- there is no eligible pairing,
- either player in the chosen pairing is already active,
- the chosen pairing is already active.

### Formal Pseudocode

```text
ALGORITHM StartSessionEncounter
INPUT:
    session_id
    table_number
    optional pairing_id

LOCK session row
VALIDATE session exists and is active
VALIDATE 1 <= table_number <= table_count
VALIDATE table_number is not already occupied by an unfinished encounter

IF pairing_id is null THEN
    L <- RankEligiblePairings(session)
    IF L is empty THEN
        RAISE "no eligible pairing available"
    END IF
    p <- L[1]
ELSE
    p <- the specified pairing within the session
    IF p does not exist THEN
        RAISE "no eligible pairing available"
    END IF
END IF

VALIDATE neither player of p is currently active
VALIDATE no unfinished encounter already exists for p

encounter_number <- 1 + max prior encounter_number in the session

INSERT new unfinished encounter for pairing p at table_number

RETURN created encounter metadata
```

## What The Current "Optimization" Actually Optimizes

The current selection rule is best understood as a greedy fairness heuristic with a strict lexicographic priority order.

### Primary Objective

Minimize how many times the exact same pairing has already produced a counted completed encounter.

Consequence:

- the system strongly prefers fresh pairings,
- only after all currently eligible fresh pairings are exhausted does it prefer repeats.

This is the same scheduling pressure reflected in the session summary metric:

- `covered_pair_count = number of pairings with completed_count > 0`

So the scheduler implicitly pushes the session toward broader pair coverage before repeated meetings.

### Secondary Objective

Among equally repeated pairings, prefer the pair whose most recently active player has been idle the longest.

This acts like a fairness rule on player rest:

- if one candidate includes a player who just came off a table, that candidate is penalized,
- a pair of two longer-idle players ranks higher.

### Tertiary Objective

If the worst-case player recency is tied, compare the better-rested side as well by taking the smaller of the two player recency timestamps.

This refines fairness across both players in the pair, not just the bottleneck player.

### Quaternary Objective

If player-rest terms are still tied, prefer the pairing whose last counted completed meeting happened longer ago.

This delays immediate rematches when the earlier terms do not separate candidates.

### Final Tie-Break

Canonical player ids provide deterministic ordering.

This ensures the function is total and stable: every eligible candidate gets exactly one rank.

## What The Current System Does Not Do

The current implementation is not:

- a maximum-cardinality matching algorithm,
- a minimum-cost matching algorithm,
- a round generator,
- a global optimizer across all simultaneously open tables,
- a predictive or lookahead scheduler.

If two or more tables are open, assignments happen one request at a time. After each start, the active-player set changes, so later selections are conditioned on earlier ones. Therefore the overall multi-table schedule depends on request order.

## Complexity

Let:

- `n = |V|` players,
- `m = |P| = n(n - 1) / 2` pairings,
- `r = |E|` encounters in the session.

Then:

- pair materialization at session creation is `O(n^2)`,
- pairing-metric rebuild is `O(m + r)` up to SQL aggregation and join costs,
- player activity derivation is `O(r)`,
- eligibility scan is `O(m)` before SQL execution details,
- ranking is `O(c log c)` for `c` eligible candidates due to sorting.

Since `m = Theta(n^2)`, the dominant growth in session size is quadratic in player count.

## Behavioral Summary

The implemented rule for the next pair is:

1. precompute all unordered pairs once per session,
2. exclude any pair touching an active player,
3. rank the remaining pairs by lexicographically minimizing:
   - pair repeat count,
   - worst player recency,
   - best player recency,
   - pair recency,
   - canonical player ids,
4. choose rank 1 greedily when no explicit pairing is requested.

That is the complete current algorithm.
