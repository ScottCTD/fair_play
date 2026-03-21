Here is the final version I would use.

It is the simplest design that still matches your goals:

* event-driven, not round-based
* no batching
* no reservations
* supports multiple open tables at once
* pair fairness is primary
* wait fairness is secondary
* table continuity is last

---

# 1. Core idea

At any scheduling moment, do **one synchronous optimization over the current state**:

* all tables that are open **right now**
* all players that are idle **right now**

Choose the best set of disjoint pairs for those tables.

This is not a round system. It is an **event-driven dispatcher**.

A pair may repeat before every other session pair has appeared, because with multiple tables and asynchronous finishes that is sometimes the fairest feasible outcome. The right rule is:

> among all feasible plans for the current state, choose the one that minimizes pair overuse first.

So fairness is over the **currently feasible plan**, not over the whole abstract round-robin universe.

---

# 2. State model

Assume the scheduler always has access to these facts.

## Players

Each player is in exactly one of:

* `idle`
* `active`
* `paused`
* `left`

For each player, also track:

* `ready_since` - when they most recently became idle
* `completed_games_count`
* `last_table_number` if any

## Pairs

For each unordered session pair ((u,v)), track:

* `completed_count(u,v)`
* `last_completed_at(u,v)` if any

The pair is canonical, so ((u,v)) and ((v,u)) are the same thing.

## Tables

Each table is in exactly one of:

* `open`
* `occupied`
* `closed`

---

# 3. When the scheduler runs

Run the scheduler whenever the current feasible state may have changed, especially after:

* an encounter completes
* a player joins
* a player resumes
* a player pauses
* a player leaves
* a table opens
* a table closes
* an encounter is corrected or voided

Because batching is disabled, the scheduler does **not** wait for future tables.

If two or more tables are already open when the scheduler runs, it schedules them together.

---

# 4. Feasible inputs for one scheduler tick

At scheduler time (t), define:

[
T = { \text{tables that are open right now} }
]

[
I = { \text{players that are idle right now} }
]

Let

[
k = \min\left(|T|,\left\lfloor \frac{|I|}{2} \right\rfloor\right)
]

So (k) is the maximum number of pairs that can be started now.

If (k=0), do nothing.

---

# 5. Feasible pair definition

A pair ((u,v)) is feasible iff:

* (u \neq v)
* both (u) and (v) are currently `idle`
* neither is `paused`
* neither has `left`
* neither is already assigned elsewhere in this scheduler tick

No active player may be used. That is a hard rule.

---

# 6. Candidate plans

A **plan** is a set of exactly (m) disjoint feasible pairs, where (0 \le m \le k).

In practice, only plans with (m=k) matter unless constraints make that impossible.

So the scheduler should search over all disjoint feasible pair-sets of size (k). If no such set exists, it may fall back to size (k-1), then (k-2), etc.

For the normal case where any two idle players can play each other, a size-(k) plan always exists whenever (k>0).

---

# 7. Plan comparison order

This is the heart of the algorithm.

Compare candidate plans lexicographically by the following criteria, in this exact order.

## Priority 1: maximize number of pairs

A plan with more pairs is always better.

So among plans (A) and (B):

* if (|A| > |B|), then (A) wins

This ensures you fill as many currently open tables as possible.

---

## Priority 2: pair fairness

This is the primary fairness rule.

For a plan (M), define its pair-repeat multiset:

[
C(M) = {, completed_count(u,v) \mid (u,v)\in M ,}
]

Sort it descending:

[
F_{\text{pair}}(M) = \text{sort-desc}(C(M))
]

A plan is fairer if this vector is lexicographically smaller.

So:

* ([0,0]) is better than ([1,0])
* ([1,1]) is better than ([2,0])
* ([2,1]) is better than ([2,2])

This directly captures:

> do not use already overused pairs unless that is necessary to achieve the best feasible plan.

This also handles multiple tables correctly, because fairness is evaluated over the whole selected set, not one pair at a time.

---

## Priority 3: wait fairness

Among equally fair pair-repeat profiles, prefer the plan that serves people who have waited longer.

For an idle player (x), define idle duration:

[
W(x) = t - ready_since(x)
]

For a pair ((u,v)), define pair wait value:

[
Q(u,v) = \min(W(u), W(v))
]

For a plan (M), define:

[
F_{\text{wait}}(M) = \text{sort-desc}\big({, Q(u,v) \mid (u,v)\in M ,}\big)
]

A plan is better if this vector is lexicographically larger.

Why use (\min)? Because this favors pairs where **both** players have truly waited, instead of letting one long-waiting player drag in someone who just finished.

---

## Priority 4: player game-count fairness

Among plans still tied, prefer the plan that helps underplayed players catch up.

Let (P) be the set of players currently present in the session, meaning not `left`. Whether paused players count here is your choice; I would include `idle` and `active`, and optionally paused if they are expected to return soon.

Let:

[
G(x) = completed_games_count(x)
]

Let the current average be:

[
\bar G = \frac{1}{|P|} \sum_{x\in P} G(x)
]

Define game deficit:

[
D(x) = \bar G - G(x)
]

For pair ((u,v)), define:

[
U(u,v) = D(u) + D(v)
]

For plan (M), define:

[
F_{\text{games}}(M) = \text{sort-desc}\big({, U(u,v) \mid (u,v)\in M ,}\big)
]

A plan is better if this vector is lexicographically larger.

This is a tertiary fairness rule only. It should never override pair fairness or wait fairness.

---

## Priority 5: rematch recency tie-break

This is optional but good.

It is **not** a weighted penalty and not a main objective. It is only a tie-break after repeat count fairness and wait fairness.

For pair ((u,v)), let:

[
R(u,v) =
\begin{cases}
+\infty, & \text{if pair never completed before} \
t - last_completed_at(u,v), & \text{otherwise}
\end{cases}
]

For plan (M), define:

[
F_{\text{recency}}(M) = \text{sort-desc}\big({, R(u,v) \mid (u,v)\in M ,}\big)
]

A plan is better if this vector is lexicographically larger.

So if two plans are otherwise equally fair, prefer the one whose reused pairs have been apart longer.

This solves the annoying "they literally just played" case without introducing another hyperparameter.

---

## Priority 6: deterministic tie-break

If still tied, use a deterministic canonical ordering on pair ids.

This makes the scheduler stable and debuggable.

---

# 8. Table assignment after pair selection

Once the winning plan (M) is chosen, assign its pairs to the currently open tables.

This is a separate optimization. Do not mix table assignment into pair fairness.

For player (x) and open table (t), define:

[
cost(x,t) =
\begin{cases}
0, & \text{if } last_table_number(x)=t \
1, & \text{if } last_table_number(x)\neq t \text{ and known} \
0, & \text{if no last table is known}
\end{cases}
]

For pair ((u,v)), define:

[
cost((u,v), t) = cost(u,t) + cost(v,t)
]

Choose the one-to-one assignment of selected pairs to open tables minimizing total cost.

So among equally good pair plans, people stay on the same table as much as possible.

If table geometry matters, replace the binary switch cost with a true distance matrix.

---

# 9. Final scheduler algorithm

Here is the final algorithm in compact form.

```text
SchedulerTick(session, now):

1. Read current session state atomically.

2. Build:
   T = all currently open tables
   I = all currently idle players

3. Let k = min(|T|, floor(|I| / 2)).
   If k = 0, stop.

4. Enumerate all feasible disjoint pair-sets of size k.
   If none exist, try size k-1, then k-2, etc.

5. Rank plans lexicographically by:
   a. larger cardinality
   b. smaller pair-repeat profile
   c. larger wait profile
   d. larger underplayed-player profile
   e. larger rematch-separation profile
   f. canonical deterministic order

6. Let M be the winning pair-set.

7. Assign pairs in M to open tables by minimum total table-switch cost.

8. Before starting each encounter, revalidate:
   - both players still idle
   - table still open
   - session still active
   - no conflicting active encounter exists

9. Start all valid encounters.

10. If any planned encounter fails validation, recompute from the new state.
```

That is the whole design.

---

# 10. Edge cases and intended behavior

## Case A: odd number of idle players

If (|I|) is odd, one or more players remain idle after scheduling. This is normal.

The algorithm simply chooses the best (k) disjoint pairs and leaves the rest waiting.

---

## Case B: multiple tables open simultaneously

The algorithm chooses the whole set of pairs jointly, not one table at a time.

This is important. It avoids the classic greedy mistake where the best first pair creates a bad leftover pair.

---

## Case C: a pair repeats while some other session pair has lower count

This can still happen, and that is correct, if the lower-count alternative is not part of the best feasible current plan.

Fairness is over **currently feasible disjoint pair-sets**, not over all theoretical session pairs.

---

## Case D: a pair just finished and another table opens immediately

That pair may be selected again only if:

* they are both idle again
* no fairer feasible plan beats it under the plan comparison rules

Usually the recency tie-break will push such immediate rematches behind otherwise-equal alternatives.

---

## Case E: late joiners

Late joiners simply enter the idle pool once they become idle.

They do not force a hard global reset of pair fairness. This is good. Hard resets create brittle behavior.

Late joiners are naturally helped by wait fairness and game-count fairness, but they do not override the pair fairness frontier.

---

## Case F: paused or temporarily unavailable players

Paused players are excluded completely from feasible planning.

Their absence should not make active players "owe" impossible fairness debt to them.

When they resume, they re-enter normally.

---

## Case G: tables open asynchronously

Because batching is disabled, the scheduler never waits for future tables.

It optimizes over all tables already open at the moment of the tick, and nothing else.

This minimizes idle-table time.

---

## Case H: manual correction or void of a finished encounter

After any correction, recompute the affected player and pair counters from authoritative encounter history, then continue.

Do not try to patch fairness counters incrementally after arbitrary historical edits unless you are certain the logic is correct.

---

## Case I: scheduler race conditions

If another action changes the session between planning and start, revalidation catches it.

On any failed validation, discard the stale plan and recompute from current state.

---

## Case J: small groups

For very small groups, repeats are naturally unavoidable.

The algorithm still works because it always prefers the least-overused feasible plan rather than forbidding repeats outright.

---

# 11. What this algorithm intentionally does not do

It does **not** do these things:

* no round synchronization
* no waiting window
* no reservations
* no weighted score soup
* no hard "must not repeat until everyone caught up" rule
* no time-based rematch penalty window
* no one-table-at-a-time greedy choice

That is intentional. Those features either add complexity or distort fairness more than they help.

---

# 12. Why this is the final version

This version is the cleanest because it separates the problem into two very understandable parts:

## First: choose **which pairs** should play now

Using a lexicographic fairness rule over the entire selected set.

## Second: choose **where** they should play

Using a simple minimum-switch assignment.

That is exactly the right amount of structure for your setting.

---

# 13. One-sentence summary

At every scheduling event, choose the maximum-size set of disjoint idle pairs whose session pair-count profile is lexicographically fairest, break ties by who has waited longer and who is underplayed, then assign those pairs to currently open tables with minimum switching cost.

