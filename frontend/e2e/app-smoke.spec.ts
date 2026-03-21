import { expect, test, type Page, type Route } from "@playwright/test";
import { deriveEncounterSeriesState } from "../features/sessions/encounter-games";
import { buildExpectedNextByTable } from "../features/sessions/session-expected-later";

const SUPABASE_URL_PATTERN = /^https:\/\/[^/]+\.supabase\.co\/.*$/;

type Profile = {
  created_at: string;
  display_name: string;
  email: string;
  id: string;
  role: "admin" | "member";
};

type Player = {
  created_at: string;
  current_rating: number;
  display_name: string;
  id: string;
  initial_rating: number;
  losses_count: number;
  played_count: number;
  status: "active" | "reserved";
  wins_count: number;
};

type Session = {
  active_table_count: number;
  completed_at: string | null;
  completed_encounter_count: number;
  created_at: string;
  default_max_games: number;
  default_target_wins: number;
  elo_aware_scheduling: boolean;
  id: string;
  open_table_count: number;
  player_count: number;
  status: "active" | "completed";
  table_count: number;
  title: string;
};

type SessionPlayer = {
  display_name: string;
  player_id: string;
  rating: number;
  seed_order: number;
  status: "present" | "paused";
  wait_started_at: string;
};

type SessionPairing = {
  completed_count: number;
  id: string;
  last_completed_at: string | null;
  player1_id: string;
  player2_id: string;
  session_id: string;
};

type EncounterOutcome = "player1_win" | "player2_win" | "void";

type SessionEncounterGame = {
  completed_at: string | null;
  game_number: number;
  winner_player_id: string | null;
};

type SessionEncounter = {
  completed_at: string | null;
  encounter_number: number;
  games: SessionEncounterGame[];
  id: string;
  max_games: number;
  outcome: EncounterOutcome | null;
  pairing_id: string;
  player1_id: string;
  player1_name: string;
  player1_rating_after: number | null;
  player1_rating_before: number | null;
  player2_id: string;
  player2_name: string;
  player2_rating_after: number | null;
  player2_rating_before: number | null;
  recorded_by_user_id: string | null;
  session_id: string;
  started_at: string;
  started_by_user_id: string | null;
  table_number: number;
  target_wins: number;
  player1_game_wins: number;
  player2_game_wins: number;
  winner_player_id: string | null;
};

type SessionTable = {
  encounter_id: string | null;
  encounter_number: number | null;
  is_active: boolean;
  max_games: number | null;
  pairing_id: string | null;
  player1_id: string | null;
  player1_game_wins: number;
  player1_name: string | null;
  player2_id: string | null;
  player2_game_wins: number;
  player2_name: string | null;
  session_id: string;
  started_at: string | null;
  started_by_user_id: string | null;
  table_name: string;
  table_number: number;
  target_wins: number | null;
  games: SessionEncounterGame[];
};

type SessionSuggestion = {
  completed_count: number;
  last_completed_at: string | null;
  pairing_id: string;
  player1_id: string;
  player1_last_active_at: string | null;
  player1_name: string;
  player2_id: string;
  player2_last_active_at: string | null;
  player2_name: string;
  suggestion_rank: number;
};

type SchedulerPairCandidate = Omit<SessionSuggestion, "suggestion_rank"> & {
  elo_gap: number;
  player1_last_table_number: number | null;
  player2_last_table_number: number | null;
  player_game_counts: [number, number];
  wait_anchor_ms: number;
};

type SessionAssignment = SessionSuggestion & {
  table_number: number;
};

type SessionTableSuggestion = SessionSuggestion & {
  option_rank: number;
  table_number: number;
};

type AppState = {
  adminProfile: Profile;
  nextEncounterNumber: number;
  nextSessionNumber: number;
  nextTimelineStep: number;
  pairingsBySession: Map<string, SessionPairing[]>;
  players: Player[];
  sessions: Session[];
  sessionEncountersBySession: Map<string, SessionEncounter[]>;
  sessionPlayersBySession: Map<string, SessionPlayer[]>;
};

type CompletedEncounter = SessionEncounter & {
  completed_at: string;
  outcome: EncounterOutcome;
};

function makeAdminProfile(overrides: Partial<Profile> = {}): Profile {
  return {
    created_at: "2026-03-01T12:00:00Z",
    display_name: "Admin",
    email: "admin@club.com",
    id: "user-admin",
    role: "admin",
    ...overrides,
  };
}

function makePlayer(
  id: string,
  displayName: string,
  currentRating: number,
  status: "active" | "reserved" = "active"
): Player {
  return {
    created_at: "2026-03-01T12:00:00Z",
    current_rating: currentRating,
    display_name: displayName,
    id,
    initial_rating: currentRating,
    losses_count: 0,
    played_count: 0,
    status,
    wins_count: 0,
  };
}

function makeSession(
  id: string,
  title: string,
  playerCount: number,
  tableCount: number,
  defaultTargetWins: number,
  defaultMaxGames: number,
  createdAt: string,
  status: "active" | "completed" = "active",
  eloAwareScheduling = false
): Session {
  return {
    active_table_count: 0,
    completed_at: status === "completed" ? "2026-03-19T21:00:00Z" : null,
    completed_encounter_count: 0,
    created_at: createdAt,
    default_max_games: defaultMaxGames,
    default_target_wins: defaultTargetWins,
    elo_aware_scheduling: eloAwareScheduling,
    id,
    open_table_count: tableCount,
    player_count: playerCount,
    status,
    table_count: tableCount,
    title,
  };
}

function makeSessionPlayer(
  playerId: string,
  displayName: string,
  rating: number,
  seedOrder: number,
  waitStartedAt: string,
  status: "present" | "paused" = "present"
): SessionPlayer {
  return {
    display_name: displayName,
    player_id: playerId,
    rating,
    seed_order: seedOrder,
    status,
    wait_started_at: waitStartedAt,
  };
}

function defaultTableLabel(tableNumber: number) {
  if (tableNumber === 1) return "AC1";
  if (tableNumber === 2) return "AC3";
  return `Table ${tableNumber}`;
}

function canonicalPairKey(leftPlayerId: string, rightPlayerId: string) {
  return [leftPlayerId, rightPlayerId].sort().join("::");
}

function nextMockTimestamp(state: AppState) {
  const baseTime = Date.parse("2026-03-20T20:00:00Z");
  const timestamp = new Date(baseTime + state.nextTimelineStep * 60_000).toISOString();
  state.nextTimelineStep += 1;
  return timestamp;
}

function sessionRosterPlayers(state: AppState, sessionId: string) {
  return state.sessionPlayersBySession.get(sessionId) ?? [];
}

function sessionHasActiveEncounterForPlayer(state: AppState, sessionId: string, playerId: string) {
  return activeEncounters(state, sessionId).some(
    (encounter) => encounter.player1_id === playerId || encounter.player2_id === playerId
  );
}

function addPairingsForSessionPlayer(state: AppState, sessionId: string, playerId: string) {
  const sessionPlayers = sessionRosterPlayers(state, sessionId);
  const pairings = state.pairingsBySession.get(sessionId) ?? [];
  const nextPairings = [...pairings];

  for (const otherPlayer of sessionPlayers) {
    if (otherPlayer.player_id === playerId) {
      continue;
    }
    const pairKey = canonicalPairKey(playerId, otherPlayer.player_id);
    if (nextPairings.some((pairing) => canonicalPairKey(pairing.player1_id, pairing.player2_id) === pairKey)) {
      continue;
    }
    const [player1Id, player2Id] = [playerId, otherPlayer.player_id].sort();
    nextPairings.push({
      completed_count: 0,
      id: `pair-${sessionId}-${nextPairings.length + 1}`,
      last_completed_at: null,
      player1_id: player1Id,
      player2_id: player2Id,
      session_id: sessionId,
    });
  }

  state.pairingsBySession.set(sessionId, nextPairings);
}

function addSessionPlayerToState(state: AppState, sessionId: string, playerId: string) {
  const session = state.sessions.find((entry) => entry.id === sessionId);
  if (!session) {
    return { error: "session not found" as const, player: null };
  }
  if (session.status === "completed") {
    return { error: "session is completed" as const, player: null };
  }

  const player = state.players.find((entry) => entry.id === playerId);
  if (!player) {
    return { error: "player not found" as const, player: null };
  }

  const roster = sessionRosterPlayers(state, sessionId);
  if (roster.some((entry) => entry.player_id === playerId)) {
    return { error: "player already in session", player: null };
  }

  const sessionPlayer = makeSessionPlayer(
    player.id,
    player.display_name,
    player.current_rating,
    roster.length + 1,
    nextMockTimestamp(state)
  );

  state.sessionPlayersBySession.set(sessionId, [...roster, sessionPlayer]);
  addPairingsForSessionPlayer(state, sessionId, playerId);
  rebuildAllDerivedState(state);

  return { error: null, player: sessionPlayer };
}

function setSessionPlayerStatusInState(
  state: AppState,
  sessionId: string,
  playerId: string,
  status: "present" | "paused"
) {
  const session = state.sessions.find((entry) => entry.id === sessionId);
  if (!session) {
    return { error: "session not found", player: null };
  }
  if (session.status === "completed") {
    return { error: "session is completed", player: null };
  }

  const roster = sessionRosterPlayers(state, sessionId);
  const player = roster.find((entry) => entry.player_id === playerId);
  if (!player) {
    return { error: "player not found", player: null };
  }

  if (player.status === status) {
    return { error: null, player };
  }

  if (sessionHasActiveEncounterForPlayer(state, sessionId, playerId)) {
    return { error: "player has active encounter", player: null };
  }

  player.status = status;
  if (status === "present") {
    player.wait_started_at = nextMockTimestamp(state);
  }
  rebuildAllDerivedState(state);

  return { error: null, player };
}

function makePairings(sessionId: string, playerIds: string[]) {
  const pairings: SessionPairing[] = [];
  for (let i = 0; i < playerIds.length; i += 1) {
    for (let j = i + 1; j < playerIds.length; j += 1) {
      pairings.push({
        completed_count: 0,
        id: `pair-${sessionId}-${pairings.length + 1}`,
        last_completed_at: null,
        player1_id: playerIds[i],
        player2_id: playerIds[j],
        session_id: sessionId,
      });
    }
  }
  return pairings;
}

function eloAfter(left: number, right: number, scoreLeft: number) {
  const expectedLeft = 1 / (1 + 10 ** ((right - left) / 400));
  const expectedRight = 1 - expectedLeft;
  const k = 32;
  const nextLeft = Math.round((left + k * (scoreLeft - expectedLeft)) * 100) / 100;
  const nextRight = Math.round((right + k * ((1 - scoreLeft) - expectedRight)) * 100) / 100;
  return [nextLeft, nextRight] as const;
}

function activeEncounters(state: AppState, sessionId: string) {
  return (state.sessionEncountersBySession.get(sessionId) ?? []).filter((encounter) => !encounter.completed_at);
}

function completedEncounters(state: AppState, sessionId: string) {
  return (state.sessionEncountersBySession.get(sessionId) ?? []).filter((encounter) => encounter.completed_at);
}

function rebuildPlayerStats(state: AppState) {
  for (const player of state.players) {
    player.current_rating = player.initial_rating;
    player.played_count = 0;
    player.wins_count = 0;
    player.losses_count = 0;
  }

  const history = [...state.sessionEncountersBySession.values()]
    .flat()
    .filter(
      (encounter): encounter is CompletedEncounter =>
        encounter.completed_at !== null && encounter.outcome !== null
    )
    .sort((left, right) =>
      left.completed_at === right.completed_at
        ? left.encounter_number - right.encounter_number
        : left.completed_at.localeCompare(right.completed_at)
    );

  for (const encounter of history) {
    const left = state.players.find((player) => player.id === encounter.player1_id);
    const right = state.players.find((player) => player.id === encounter.player2_id);
    if (!left || !right) {
      continue;
    }

    encounter.player1_rating_before = left.current_rating;
    encounter.player2_rating_before = right.current_rating;

    if (encounter.outcome === "void") {
      encounter.player1_rating_after = left.current_rating;
      encounter.player2_rating_after = right.current_rating;
      encounter.player1_game_wins = 0;
      encounter.player2_game_wins = 0;
      continue;
    }

    let nextLeft = left.current_rating;
    let nextRight = right.current_rating;
    let player1GameWins = 0;
    let player2GameWins = 0;

    for (const game of encounter.games) {
      if (game.winner_player_id === encounter.player1_id) {
        player1GameWins += 1;
      } else if (game.winner_player_id === encounter.player2_id) {
        player2GameWins += 1;
      } else {
        continue;
      }

      [nextLeft, nextRight] = eloAfter(nextLeft, nextRight, game.winner_player_id === encounter.player1_id ? 1 : 0);
    }

    left.current_rating = nextLeft;
    right.current_rating = nextRight;
    left.played_count += 1;
    right.played_count += 1;
    encounter.player1_game_wins = player1GameWins;
    encounter.player2_game_wins = player2GameWins;

    if (encounter.outcome === "player1_win") {
      left.wins_count += 1;
      right.losses_count += 1;
      encounter.winner_player_id = left.id;
    } else if (encounter.outcome === "player2_win") {
      left.losses_count += 1;
      right.wins_count += 1;
      encounter.winner_player_id = right.id;
    }

    encounter.player1_rating_after = nextLeft;
    encounter.player2_rating_after = nextRight;
  }
}

function refreshSessionSummary(state: AppState, sessionId: string) {
  const session = state.sessions.find((entry) => entry.id === sessionId);
  if (!session) {
    return;
  }

  const encounters = state.sessionEncountersBySession.get(sessionId) ?? [];
  const activeCount = encounters.filter((entry) => !entry.completed_at).length;

  session.player_count = state.sessionPlayersBySession.get(sessionId)?.length ?? 0;
  session.active_table_count = activeCount;
  session.open_table_count = Math.max(session.table_count - activeCount, 0);
  session.completed_encounter_count = encounters.filter((entry) => entry.completed_at).length;
}

function rebuildAllDerivedState(state: AppState) {
  rebuildPlayerStats(state);

  for (const [sessionId, pairings] of state.pairingsBySession) {
    const encounters = state.sessionEncountersBySession.get(sessionId) ?? [];
    for (const pairing of pairings) {
      const pairingEncounters = encounters.filter(
        (entry) => entry.pairing_id === pairing.id && entry.completed_at && entry.outcome && entry.outcome !== "void"
      );
      pairing.completed_count = pairingEncounters.length;
      pairing.last_completed_at =
        pairingEncounters.length > 0
          ? pairingEncounters[pairingEncounters.length - 1]?.completed_at ?? null
          : null;
    }
    refreshSessionSummary(state, sessionId);
  }
}

function currentPlayerActivity(state: AppState, sessionId: string) {
  const activity = new Map<string, string>();
  for (const encounter of state.sessionEncountersBySession.get(sessionId) ?? []) {
    if (!encounter.started_at) {
      continue;
    }
    activity.set(encounter.player1_id, encounter.started_at);
    activity.set(encounter.player2_id, encounter.started_at);
  }
  return activity;
}

function sessionOpenTableNumbers(state: AppState, sessionId: string) {
  const session = state.sessions.find((entry) => entry.id === sessionId);
  if (!session || session.status !== "active") {
    return [];
  }

  const busyTables = new Set(activeEncounters(state, sessionId).map((encounter) => encounter.table_number));
  return Array.from({ length: session.table_count }, (_, index) => index + 1).filter((tableNumber) => !busyTables.has(tableNumber));
}

function playerReadySinceById(state: AppState, sessionId: string) {
  const readySince = new Map<string, string>();

  for (const player of state.sessionPlayersBySession.get(sessionId) ?? []) {
    if (player.status !== "present") {
      continue;
    }
    readySince.set(player.player_id, player.wait_started_at);
  }

  for (const encounter of state.sessionEncountersBySession.get(sessionId) ?? []) {
    if (!encounter.completed_at) {
      continue;
    }
    for (const playerId of [encounter.player1_id, encounter.player2_id]) {
      const current = readySince.get(playerId);
      if (!current || encounter.completed_at > current) {
        readySince.set(playerId, encounter.completed_at);
      }
    }
  }

  return readySince;
}

function playerCompletedGamesById(state: AppState, sessionId: string) {
  const completedGames = new Map<string, number>();

  for (const player of state.sessionPlayersBySession.get(sessionId) ?? []) {
    completedGames.set(player.player_id, 0);
  }

  for (const encounter of state.sessionEncountersBySession.get(sessionId) ?? []) {
    if (!encounter.completed_at || !encounter.outcome || encounter.outcome === "void") {
      continue;
    }
    completedGames.set(encounter.player1_id, (completedGames.get(encounter.player1_id) ?? 0) + 1);
    completedGames.set(encounter.player2_id, (completedGames.get(encounter.player2_id) ?? 0) + 1);
  }

  return completedGames;
}

function playerLastTableById(state: AppState, sessionId: string) {
  const lastTable = new Map<string, { activityAt: string; tableNumber: number }>();

  for (const encounter of state.sessionEncountersBySession.get(sessionId) ?? []) {
    const activityAt = encounter.completed_at ?? encounter.started_at;
    for (const playerId of [encounter.player1_id, encounter.player2_id]) {
      const current = lastTable.get(playerId);
      if (!current || activityAt > current.activityAt) {
        lastTable.set(playerId, { activityAt, tableNumber: encounter.table_number });
      }
    }
  }

  return new Map(Array.from(lastTable.entries(), ([playerId, value]) => [playerId, value.tableNumber]));
}

function compareLexValues<T extends number | string>(left: T[], right: T[]) {
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    const leftValue = left[index];
    const rightValue = right[index];
    if (leftValue === rightValue) {
      continue;
    }
    if (leftValue === undefined) {
      return -1;
    }
    if (rightValue === undefined) {
      return 1;
    }
    return leftValue < rightValue ? -1 : 1;
  }
  return 0;
}

function buildSchedulerPairCandidates(state: AppState, sessionId: string): SchedulerPairCandidate[] {
  const session = state.sessions.find((entry) => entry.id === sessionId);
  if (!session || session.status !== "active") {
    return [];
  }

  const pairings = state.pairingsBySession.get(sessionId) ?? [];
  const presentPlayers = new Set(
    (state.sessionPlayersBySession.get(sessionId) ?? [])
      .filter((player) => player.status === "present")
      .map((player) => player.player_id)
  );
  const activePlayers = new Set(activeEncounters(state, sessionId).flatMap((encounter) => [encounter.player1_id, encounter.player2_id]));
  const playerActivity = currentPlayerActivity(state, sessionId);
  const playerReadySince = playerReadySinceById(state, sessionId);
  const playerCompletedGames = playerCompletedGamesById(state, sessionId);
  const playerLastTable = playerLastTableById(state, sessionId);

  return pairings
    .filter((pairing) => presentPlayers.has(pairing.player1_id) && presentPlayers.has(pairing.player2_id))
    .filter((pairing) => !activePlayers.has(pairing.player1_id) && !activePlayers.has(pairing.player2_id))
    .map((pairing) => {
      const left = state.players.find((player) => player.id === pairing.player1_id);
      const right = state.players.find((player) => player.id === pairing.player2_id);
      const player1ReadySince = playerReadySince.get(pairing.player1_id) ?? session.created_at;
      const player2ReadySince = playerReadySince.get(pairing.player2_id) ?? session.created_at;

      return {
        completed_count: pairing.completed_count,
        elo_gap: Math.abs((left?.current_rating ?? 1000) - (right?.current_rating ?? 1000)),
        last_completed_at: pairing.last_completed_at,
        pairing_id: pairing.id,
        player1_id: pairing.player1_id,
        player1_last_active_at: playerActivity.get(pairing.player1_id) ?? session.created_at,
        player1_last_table_number: playerLastTable.get(pairing.player1_id) ?? null,
        player1_name: left?.display_name ?? pairing.player1_id,
        player2_id: pairing.player2_id,
        player2_last_active_at: playerActivity.get(pairing.player2_id) ?? session.created_at,
        player2_last_table_number: playerLastTable.get(pairing.player2_id) ?? null,
        player2_name: right?.display_name ?? pairing.player2_id,
        player_game_counts: [
          Math.min(
            playerCompletedGames.get(pairing.player1_id) ?? 0,
            playerCompletedGames.get(pairing.player2_id) ?? 0
          ),
          Math.max(
            playerCompletedGames.get(pairing.player1_id) ?? 0,
            playerCompletedGames.get(pairing.player2_id) ?? 0
          ),
        ],
        wait_anchor_ms: Math.max(Date.parse(player1ReadySince), Date.parse(player2ReadySince)),
      };
    });
}

function enumeratePlans(
  candidates: SchedulerPairCandidate[],
  maxPairs: number,
  startIndex = 0,
  usedPlayers = new Set<string>(),
  current: SchedulerPairCandidate[] = [],
  plans: SchedulerPairCandidate[][] = []
) {
  if (current.length > 0) {
    plans.push([...current]);
  }
  if (current.length === maxPairs) {
    return plans;
  }

  for (let index = startIndex; index < candidates.length; index += 1) {
    const candidate = candidates[index];
    if (!candidate) {
      continue;
    }
    if (usedPlayers.has(candidate.player1_id) || usedPlayers.has(candidate.player2_id)) {
      continue;
    }

    usedPlayers.add(candidate.player1_id);
    usedPlayers.add(candidate.player2_id);
    current.push(candidate);
    enumeratePlans(candidates, maxPairs, index + 1, usedPlayers, current, plans);
    current.pop();
    usedPlayers.delete(candidate.player1_id);
    usedPlayers.delete(candidate.player2_id);
  }

  return plans;
}

function comparePlans(left: SchedulerPairCandidate[], right: SchedulerPairCandidate[], eloAwareScheduling: boolean) {
  if (left.length !== right.length) {
    return right.length - left.length;
  }

  const gameProfile = compareLexValues(
    left.flatMap((pair) => pair.player_game_counts).sort((a, b) => a - b),
    right.flatMap((pair) => pair.player_game_counts).sort((a, b) => a - b)
  );
  if (gameProfile !== 0) {
    return gameProfile;
  }

  const pairProfile = compareLexValues(
    left.map((pair) => pair.completed_count).sort((a, b) => b - a),
    right.map((pair) => pair.completed_count).sort((a, b) => b - a)
  );
  if (pairProfile !== 0) {
    return pairProfile;
  }

  const waitProfile = compareLexValues(
    left.map((pair) => pair.wait_anchor_ms).sort((a, b) => a - b),
    right.map((pair) => pair.wait_anchor_ms).sort((a, b) => a - b)
  );
  if (waitProfile !== 0) {
    return waitProfile;
  }

  if (eloAwareScheduling) {
    const eloProfile = compareLexValues(
      left.map((pair) => pair.elo_gap).sort((a, b) => a - b),
      right.map((pair) => pair.elo_gap).sort((a, b) => a - b)
    );
    if (eloProfile !== 0) {
      return eloProfile;
    }
  }

  return compareLexValues(
    left.map((pair) => pair.pairing_id).sort((a, b) => a.localeCompare(b)),
    right.map((pair) => pair.pairing_id).sort((a, b) => a.localeCompare(b))
  );
}

function chooseBestPlan(candidates: SchedulerPairCandidate[], maxPairs: number, eloAwareScheduling: boolean) {
  const plans = enumeratePlans(candidates, maxPairs);
  if (plans.length === 0) {
    return [];
  }

  return plans.reduce((best, plan) => (comparePlans(plan, best, eloAwareScheduling) < 0 ? plan : best));
}

function pairTableSwitchCost(pair: SchedulerPairCandidate, tableNumber: number) {
  const player1Cost =
    pair.player1_last_table_number === null || pair.player1_last_table_number === tableNumber ? 0 : 1;
  const player2Cost =
    pair.player2_last_table_number === null || pair.player2_last_table_number === tableNumber ? 0 : 1;
  return player1Cost + player2Cost;
}

function chooseBestAssignment(pairs: SchedulerPairCandidate[], openTables: number[]) {
  const orderedPairs = [...pairs].sort((left, right) => left.pairing_id.localeCompare(right.pairing_id));
  let best: { cost: number; tables: number[] } | null = null;

  function assign(index: number, usedTables: Set<number>, tables: number[], cost: number) {
    if (index === orderedPairs.length) {
      if (
        !best ||
        cost < best.cost ||
        (cost === best.cost && compareLexValues(tables, best.tables) < 0)
      ) {
        best = { cost, tables: [...tables] };
      }
      return;
    }

    const pair = orderedPairs[index];
    if (!pair) {
      return;
    }

    for (const tableNumber of openTables) {
      if (usedTables.has(tableNumber)) {
        continue;
      }
      usedTables.add(tableNumber);
      tables.push(tableNumber);
      assign(index + 1, usedTables, tables, cost + pairTableSwitchCost(pair, tableNumber));
      tables.pop();
      usedTables.delete(tableNumber);
    }
  }

  assign(0, new Set<number>(), [], 0);
  const bestAssignment = best as { cost: number; tables: number[] } | null;
  if (!bestAssignment) {
    return [];
  }

  const bestTables = bestAssignment.tables;
  return orderedPairs.map((pair, index) => ({
        ...pair,
        table_number: bestTables[index] ?? openTables[index] ?? index + 1,
      }));
}

function listSessionAssignments(state: AppState, sessionId: string): SessionAssignment[] {
  const openTables = sessionOpenTableNumbers(state, sessionId);
  const candidates = buildSchedulerPairCandidates(state, sessionId);
  const eloAwareScheduling = state.sessions.find((entry) => entry.id === sessionId)?.elo_aware_scheduling ?? false;
  const maxPairs = Math.min(openTables.length, Math.floor(new Set(candidates.flatMap((pair) => [pair.player1_id, pair.player2_id])).size / 2));

  if (maxPairs === 0) {
    return [];
  }

  const bestPlan = chooseBestPlan(candidates, maxPairs, eloAwareScheduling);
  if (bestPlan.length === 0) {
    return [];
  }

  return chooseBestAssignment(bestPlan, openTables)
    .sort((left, right) =>
      left.table_number !== right.table_number
        ? left.table_number - right.table_number
        : left.pairing_id.localeCompare(right.pairing_id)
    )
    .map((assignment, index) => ({
      completed_count: assignment.completed_count,
      last_completed_at: assignment.last_completed_at,
      pairing_id: assignment.pairing_id,
      player1_id: assignment.player1_id,
      player1_last_active_at: assignment.player1_last_active_at,
      player1_name: assignment.player1_name,
      player2_id: assignment.player2_id,
      player2_last_active_at: assignment.player2_last_active_at,
      player2_name: assignment.player2_name,
      suggestion_rank: index + 1,
      table_number: assignment.table_number,
    }));
}

function listPlanAssignments(state: AppState, sessionId: string): SessionAssignment[][] {
  const openTables = sessionOpenTableNumbers(state, sessionId);
  const candidates = buildSchedulerPairCandidates(state, sessionId);
  const eloAwareScheduling = state.sessions.find((entry) => entry.id === sessionId)?.elo_aware_scheduling ?? false;
  const maxPairs = Math.min(openTables.length, Math.floor(new Set(candidates.flatMap((pair) => [pair.player1_id, pair.player2_id])).size / 2));

  if (maxPairs === 0) {
    return [];
  }

  return enumeratePlans(candidates, maxPairs)
    .sort((left, right) => comparePlans(left, right, eloAwareScheduling))
    .map((plan) =>
      chooseBestAssignment(plan, openTables)
        .sort((left, right) =>
          left.table_number !== right.table_number
            ? left.table_number - right.table_number
            : left.pairing_id.localeCompare(right.pairing_id)
        )
        .map((assignment, index) => ({
          completed_count: assignment.completed_count,
          last_completed_at: assignment.last_completed_at,
          pairing_id: assignment.pairing_id,
          player1_id: assignment.player1_id,
          player1_last_active_at: assignment.player1_last_active_at,
          player1_name: assignment.player1_name,
          player2_id: assignment.player2_id,
          player2_last_active_at: assignment.player2_last_active_at,
          player2_name: assignment.player2_name,
          suggestion_rank: index + 1,
          table_number: assignment.table_number,
        }))
    );
}

function listSessionSuggestions(state: AppState, sessionId: string): SessionSuggestion[] {
  return listSessionAssignments(state, sessionId).map(({ table_number: _tableNumber, ...suggestion }) => suggestion);
}

function listSessionTableSuggestions(state: AppState, sessionId: string): SessionTableSuggestion[] {
  const planAssignments = listPlanAssignments(state, sessionId);
  const earliestRankByTablePairing = new Map<string, { option: SessionAssignment; planRank: number }>();

  for (const [planIndex, assignments] of planAssignments.entries()) {
    const planRank = planIndex + 1;
    for (const assignment of assignments) {
      const key = `${assignment.table_number}:${assignment.pairing_id}`;
      if (!earliestRankByTablePairing.has(key)) {
        earliestRankByTablePairing.set(key, { option: assignment, planRank });
      }
    }
  }

  return Array.from(earliestRankByTablePairing.values())
    .sort((left, right) =>
      left.option.table_number !== right.option.table_number
        ? left.option.table_number - right.option.table_number
        : left.planRank !== right.planRank
          ? left.planRank - right.planRank
          : left.option.pairing_id.localeCompare(right.option.pairing_id)
    )
    .reduce<SessionTableSuggestion[]>((options, entry) => {
      const optionRank =
        options.filter((option) => option.table_number === entry.option.table_number).length + 1;
      options.push({
        ...entry.option,
        option_rank: optionRank,
      });
      return options;
    }, []);
}

function sessionTables(state: AppState, sessionId: string): SessionTable[] {
  const session = state.sessions.find((entry) => entry.id === sessionId);
  if (!session) {
    return [];
  }
  const active = activeEncounters(state, sessionId);
  return Array.from({ length: session.table_count }, (_, index) => {
    const tableNumber = index + 1;
    const encounter = active.find((entry) => entry.table_number === tableNumber);
    return {
      encounter_id: encounter?.id ?? null,
      encounter_number: encounter?.encounter_number ?? null,
      games: encounter?.games ?? [],
      is_active: Boolean(encounter),
      max_games: encounter?.max_games ?? null,
      pairing_id: encounter?.pairing_id ?? null,
      player1_id: encounter?.player1_id ?? null,
      player1_game_wins: encounter?.player1_game_wins ?? 0,
      player1_name: encounter?.player1_name ?? null,
      player2_id: encounter?.player2_id ?? null,
      player2_game_wins: encounter?.player2_game_wins ?? 0,
      player2_name: encounter?.player2_name ?? null,
      session_id: sessionId,
      started_at: encounter?.started_at ?? null,
      started_by_user_id: encounter?.started_by_user_id ?? null,
      table_name: defaultTableLabel(tableNumber),
      table_number: tableNumber,
      target_wins: encounter?.target_wins ?? null,
    };
  });
}

function playerHistory(state: AppState, playerId: string) {
  return [...state.sessionEncountersBySession.values()]
    .flat()
    .filter((encounter) => encounter.completed_at && encounter.outcome && (encounter.player1_id === playerId || encounter.player2_id === playerId))
    .map((encounter) => {
      const isPlayer1 = encounter.player1_id === playerId;
      const opponentId = isPlayer1 ? encounter.player2_id : encounter.player1_id;
      const opponentName = isPlayer1 ? encounter.player2_name : encounter.player1_name;
      const resultLabel =
        encounter.outcome === "void"
          ? "void"
          : encounter.winner_player_id === playerId
              ? "win"
              : "loss";
      const ratingAfter = isPlayer1 ? encounter.player1_rating_after : encounter.player2_rating_after;
      const ratingBefore = isPlayer1 ? encounter.player1_rating_before : encounter.player2_rating_before;
      return {
        encounter_id: encounter.id,
        completed_at: encounter.completed_at,
        max_games: encounter.max_games,
        opponent_id: opponentId,
        opponent_name: opponentName,
        outcome: encounter.outcome,
        rating_after: ratingAfter,
        rating_before: ratingBefore,
        rating_delta: ratingAfter !== null && ratingBefore !== null ? ratingAfter - ratingBefore : null,
        result_label: resultLabel,
        session_id: encounter.session_id,
        session_title:
          state.sessions.find((session) => session.id === encounter.session_id)?.title ?? encounter.session_id,
        target_wins: encounter.target_wins,
      };
    });
}

function makeInitialState(adminProfile: Profile = makeAdminProfile()): AppState {
  const players = [
    makePlayer("player-leo", "Leo", 1288),
    makePlayer("player-mia", "Mia", 1241),
    makePlayer("player-noah", "Noah", 1180),
    makePlayer("player-zoe", "Zoe", 1124, "reserved"),
  ];

  const liveSession = makeSession(
    "session-live",
    "Friday Night Ladder",
    3,
    1,
    2,
    3,
    "2026-03-19T19:00:00Z",
    "active"
  );
  const archivedSession = makeSession(
    "session-archive",
    "March Warmup",
    4,
    2,
    1,
    1,
    "2026-03-12T19:00:00Z",
    "completed"
  );

  const livePairings = makePairings(liveSession.id, ["player-leo", "player-mia", "player-noah"]);
  const archivedPairings = makePairings(archivedSession.id, ["player-leo", "player-mia", "player-noah", "player-zoe"]);

  const liveEncounter: SessionEncounter = {
    completed_at: "2026-03-19T19:15:00Z",
    encounter_number: 1,
    games: [
      { completed_at: "2026-03-19T19:11:00Z", game_number: 1, winner_player_id: "player-leo" },
      { completed_at: "2026-03-19T19:13:00Z", game_number: 2, winner_player_id: "player-mia" },
      { completed_at: "2026-03-19T19:15:00Z", game_number: 3, winner_player_id: "player-leo" },
    ],
    id: "enc-live-1",
    max_games: 3,
    outcome: "player1_win",
    pairing_id: livePairings[0]?.id ?? "pair-session-live-1",
    player1_id: "player-leo",
    player1_name: "Leo",
    player1_rating_after: 1302,
    player1_rating_before: 1288,
    player2_id: "player-mia",
    player2_name: "Mia",
    player2_rating_after: 1227,
    player2_rating_before: 1241,
    recorded_by_user_id: adminProfile.id,
    session_id: liveSession.id,
    started_at: "2026-03-19T19:10:00Z",
    started_by_user_id: adminProfile.id,
    table_number: 1,
    target_wins: 2,
    player1_game_wins: 2,
    player2_game_wins: 1,
    winner_player_id: "player-leo",
  };

  const archivedEncounter: SessionEncounter = {
    completed_at: "2026-03-12T19:30:00Z",
    encounter_number: 1,
    games: [],
    id: "enc-archive-1",
    max_games: 1,
    outcome: "void",
    pairing_id: archivedPairings[0]?.id ?? "pair-session-archive-1",
    player1_id: "player-leo",
    player1_name: "Leo",
    player1_rating_after: 1288,
    player1_rating_before: 1288,
    player2_id: "player-mia",
    player2_name: "Mia",
    player2_rating_after: 1241,
    player2_rating_before: 1241,
    recorded_by_user_id: adminProfile.id,
    session_id: archivedSession.id,
    started_at: "2026-03-12T19:20:00Z",
    started_by_user_id: adminProfile.id,
    table_number: 1,
    target_wins: 1,
    player1_game_wins: 0,
    player2_game_wins: 0,
    winner_player_id: null,
  };

  const state: AppState = {
    adminProfile,
    nextEncounterNumber: 2,
    nextSessionNumber: 2,
    nextTimelineStep: 0,
    pairingsBySession: new Map([
      [liveSession.id, livePairings],
      [archivedSession.id, archivedPairings],
    ]),
    players,
    sessions: [liveSession, archivedSession],
    sessionEncountersBySession: new Map([
      [liveSession.id, [liveEncounter]],
      [archivedSession.id, [archivedEncounter]],
    ]),
    sessionPlayersBySession: new Map([
      [
        liveSession.id,
        [
          makeSessionPlayer("player-leo", "Leo", 1288, 1, "2026-03-19T19:00:00Z"),
          makeSessionPlayer("player-mia", "Mia", 1241, 2, "2026-03-19T19:00:00Z"),
          makeSessionPlayer("player-noah", "Noah", 1180, 3, "2026-03-19T19:00:00Z"),
        ],
      ],
      [
        archivedSession.id,
        [
          makeSessionPlayer("player-leo", "Leo", 1288, 1, "2026-03-12T19:00:00Z"),
          makeSessionPlayer("player-mia", "Mia", 1241, 2, "2026-03-12T19:00:00Z"),
          makeSessionPlayer("player-noah", "Noah", 1180, 3, "2026-03-12T19:00:00Z"),
          makeSessionPlayer("player-zoe", "Zoe", 1124, 4, "2026-03-12T19:00:00Z"),
        ],
      ],
    ]),
  };

  rebuildAllDerivedState(state);
  return state;
}

function makeSchedulerState({
  createdAt = "2026-03-19T19:00:00Z",
  eloAwareScheduling = false,
  playerNames,
  sessionId,
  tableCount,
}: {
  createdAt?: string;
  eloAwareScheduling?: boolean;
  playerNames: string[];
  sessionId: string;
  tableCount: number;
}): AppState {
  const adminProfile = makeAdminProfile();
  const players = playerNames.map((name, index) =>
    makePlayer(`player-${sessionId}-${index + 1}`, name, 1200 - index * 10)
  );
  const session = makeSession(
    sessionId,
    `Session ${sessionId}`,
    players.length,
    tableCount,
    2,
    3,
    createdAt,
    "active",
    eloAwareScheduling
  );

  return {
    adminProfile,
    nextEncounterNumber: 1,
    nextSessionNumber: 1,
    nextTimelineStep: 0,
    pairingsBySession: new Map([[session.id, makePairings(session.id, players.map((player) => player.id))]]),
    players,
    sessions: [session],
    sessionEncountersBySession: new Map([[session.id, []]]),
    sessionPlayersBySession: new Map([
      [
        session.id,
        players.map((player, index) => ({
          display_name: player.display_name,
          player_id: player.id,
          rating: player.current_rating,
          seed_order: index + 1,
          status: "present",
          wait_started_at: createdAt,
        })),
      ],
    ]),
  };
}

function findPairing(pairings: SessionPairing[], playerAId: string, playerBId: string) {
  const [leftId, rightId] = [playerAId, playerBId].sort();
  const pairing = pairings.find((entry) => entry.player1_id === leftId && entry.player2_id === rightId);
  if (!pairing) {
    throw new Error(`Missing pairing for ${leftId} vs ${rightId}`);
  }
  return pairing;
}

async function fulfillJson(route: Route, payload: unknown) {
  await route.fulfill({
    status: 200,
    contentType: "application/json",
    headers: {
      "access-control-allow-origin": "*",
    },
    body: JSON.stringify(payload),
  });
}

async function signInAsAdmin(page: Page, adminProfile: Profile) {
  await page.goto("/sign-in");
  await page.getByPlaceholder("you@club.com").fill(adminProfile.email);
  await page.getByPlaceholder("Admin password").fill("password");
  await page.getByText("Admin sign in", { exact: true }).click();
  await page.waitForURL("**/sessions");
}

async function callMockRpc(page: Page, rpcName: string, body: Record<string, unknown>) {
  return page.evaluate(
    async ({ rpcName, body }) => {
      const response = await fetch(`https://mock.supabase.co/rest/v1/rpc/${rpcName}`, {
        body: JSON.stringify(body),
        method: "POST",
      });
      return response.json();
    },
    { body, rpcName }
  );
}

async function mockClubApi(page: Page, adminProfile: Profile = makeAdminProfile()) {
  const state = makeInitialState(adminProfile);

  await page.route(SUPABASE_URL_PATTERN, async (route) => {
    const request = route.request();
    const url = new URL(request.url());

    if (request.method() === "OPTIONS") {
      await fulfillJson(route, {});
      return;
    }

    if (url.pathname === "/auth/v1/user") {
      await fulfillJson(route, {
        email: state.adminProfile.email,
        id: state.adminProfile.id,
      });
      return;
    }

    if (url.pathname === "/auth/v1/token") {
      await fulfillJson(route, {
        access_token: "token-admin",
        expires_at: 4_102_444_800,
        expires_in: 3600,
        refresh_token: "refresh-token",
        token_type: "bearer",
        user: { email: state.adminProfile.email, id: state.adminProfile.id },
      });
      return;
    }

    if (url.pathname === "/rest/v1/profiles") {
      const id = url.searchParams.get("id")?.slice(3);
      await fulfillJson(route, id === state.adminProfile.id ? state.adminProfile : null);
      return;
    }

    if (url.pathname === "/rest/v1/rankings") {
      await fulfillJson(
        route,
        [...state.players]
          .filter((player) => player.status === "active")
          .sort((left, right) => right.current_rating - left.current_rating)
          .map((player, index) => ({
            current_rating: player.current_rating,
            display_name: player.display_name,
            losses_count: index,
            played_count: Math.max(1, player.played_count),
            player_id: player.id,
            wins_count: Math.max(0, 3 - index),
          }))
      );
      return;
    }

    if (url.pathname === "/rest/v1/players") {
      const id = url.searchParams.get("id")?.slice(3);
      if (id) {
        await fulfillJson(route, state.players.find((player) => player.id === id) ?? null);
        return;
      }
      await fulfillJson(route, state.players);
      return;
    }

    if (url.pathname === "/rest/v1/player_history") {
      const playerId = url.searchParams.get("player_id")?.slice(3) ?? "";
      await fulfillJson(route, playerHistory(state, playerId));
      return;
    }

    if (url.pathname === "/rest/v1/session_summaries_view") {
      const id = url.searchParams.get("id")?.slice(3);
      const rows = id ? state.sessions.find((entry) => entry.id === id) ?? null : state.sessions;
      await fulfillJson(route, rows);
      return;
    }

    if (url.pathname === "/rest/v1/session_players_view") {
      const sessionId = url.searchParams.get("session_id")?.slice(3) ?? "";
      await fulfillJson(route, state.sessionPlayersBySession.get(sessionId) ?? []);
      return;
    }

    if (url.pathname === "/rest/v1/session_tables_view") {
      const sessionId = url.searchParams.get("session_id")?.slice(3) ?? "";
      await fulfillJson(route, sessionTables(state, sessionId));
      return;
    }

    if (url.pathname === "/rest/v1/session_completed_encounters_view") {
      const sessionId = url.searchParams.get("session_id")?.slice(3) ?? "";
      await fulfillJson(route, completedEncounters(state, sessionId));
      return;
    }

    if (url.pathname === "/rest/v1/rpc/list_session_suggestions") {
      const body = request.postDataJSON() as { p_session_id: string };
      await fulfillJson(route, listSessionSuggestions(state, body.p_session_id));
      return;
    }

    if (url.pathname === "/rest/v1/rpc/list_session_table_suggestions") {
      const body = request.postDataJSON() as { p_session_id: string };
      await fulfillJson(route, listSessionTableSuggestions(state, body.p_session_id));
      return;
    }

    if (url.pathname === "/rest/v1/rpc/create_player") {
      const body = request.postDataJSON() as { p_display_name: string };
      const playerId = `player-new-${state.players.length + 1}`;
      const player = makePlayer(playerId, body.p_display_name, 1000);
      state.players.push(player);
      await fulfillJson(route, {
        current_rating: player.current_rating,
        display_name: player.display_name,
        player_id: player.id,
        status: player.status,
      });
      return;
    }

    if (url.pathname === "/rest/v1/rpc/create_session") {
      const body = request.postDataJSON() as {
        p_default_max_games: number;
        p_default_target_wins: number;
        p_elo_aware_scheduling?: boolean;
        p_player_ids: string[];
        p_session_title: string;
        p_table_count: number;
      };
      const nextId = `session-${state.nextSessionNumber += 1}`;
      const selectedPlayers = state.players.filter((player) => body.p_player_ids.includes(player.id));
      const session = makeSession(
        nextId,
        body.p_session_title,
        selectedPlayers.length,
        body.p_table_count,
        body.p_default_target_wins,
        body.p_default_max_games,
        "2026-03-20T20:00:00Z",
        "active",
        Boolean(body.p_elo_aware_scheduling)
      );
      state.sessions.unshift(session);
      state.sessionPlayersBySession.set(
        nextId,
        selectedPlayers.map((player, index) => ({
          display_name: player.display_name,
          player_id: player.id,
          rating: player.current_rating,
          seed_order: index + 1,
          status: "present",
          wait_started_at: "2026-03-20T20:00:00Z",
        }))
      );
      state.pairingsBySession.set(nextId, makePairings(nextId, selectedPlayers.map((player) => player.id)));
      state.sessionEncountersBySession.set(nextId, []);
      rebuildAllDerivedState(state);
      await fulfillJson(route, { session_id: nextId, status: "active", title: session.title });
      return;
    }

    if (url.pathname === "/rest/v1/rpc/set_session_elo_aware_scheduling") {
      const body = request.postDataJSON() as {
        p_enabled: boolean;
        p_session_id: string;
      };
      const session = state.sessions.find((entry) => entry.id === body.p_session_id);
      if (!session) {
        await fulfillJson(route, { error: "session not found" });
        return;
      }
      session.elo_aware_scheduling = Boolean(body.p_enabled);
      await fulfillJson(route, {
        elo_aware_scheduling: session.elo_aware_scheduling,
        session_id: session.id,
      });
      return;
    }

    if (url.pathname === "/rest/v1/rpc/add_session_player") {
      const body = request.postDataJSON() as {
        p_player_id?: string;
        p_session_id: string;
      };
      const result = addSessionPlayerToState(state, body.p_session_id, body.p_player_id ?? "");
      if (result.error) {
        await fulfillJson(route, { error: result.error });
        return;
      }
      await fulfillJson(route, {
        display_name: result.player?.display_name,
        player_id: result.player?.player_id,
        rating: result.player?.rating,
        seed_order: result.player?.seed_order,
        session_id: body.p_session_id,
        status: result.player?.status,
        wait_started_at: result.player?.wait_started_at,
      });
      return;
    }

    if (url.pathname === "/rest/v1/rpc/set_session_player_status") {
      const body = request.postDataJSON() as {
        p_player_id?: string;
        p_session_id: string;
        p_status: "present" | "paused";
      };
      const result = setSessionPlayerStatusInState(
        state,
        body.p_session_id,
        body.p_player_id ?? "",
        body.p_status
      );
      if (result.error) {
        await fulfillJson(route, { error: result.error });
        return;
      }
      await fulfillJson(route, {
        display_name: result.player?.display_name,
        player_id: result.player?.player_id,
        rating: result.player?.rating,
        seed_order: result.player?.seed_order,
        session_id: body.p_session_id,
        status: result.player?.status,
        wait_started_at: result.player?.wait_started_at,
      });
      return;
    }

    if (url.pathname === "/rest/v1/rpc/start_session_encounter") {
      const body = request.postDataJSON() as {
        p_max_games: number | null;
        p_pairing_id: string | null;
        p_session_id: string;
        p_table_number: number;
        p_target_wins: number | null;
      };
      const session = state.sessions.find((entry) => entry.id === body.p_session_id);
      if (!session) {
        await fulfillJson(route, { error: "session not found" });
        return;
      }

      const assignments = listSessionAssignments(state, body.p_session_id);
      const pairing =
        body.p_pairing_id
          ? (state.pairingsBySession.get(body.p_session_id) ?? []).find((entry) => entry.id === body.p_pairing_id)
          : (state.pairingsBySession.get(body.p_session_id) ?? []).find(
              (entry) => entry.id === assignments.find((assignment) => assignment.table_number === body.p_table_number)?.pairing_id
            );

      if (!pairing) {
        await fulfillJson(route, { error: "no eligible pairing available" });
        return;
      }

      const encounterNumber = state.nextEncounterNumber;
      state.nextEncounterNumber += 1;
      const encounter: SessionEncounter = {
        completed_at: null,
        encounter_number: encounterNumber,
        games: [],
        id: `enc-${encounterNumber}`,
        max_games: body.p_max_games ?? session.default_max_games,
        outcome: null,
        pairing_id: pairing.id,
        player1_id: pairing.player1_id,
        player1_name: state.players.find((player) => player.id === pairing.player1_id)?.display_name ?? pairing.player1_id,
        player1_rating_after: null,
        player1_rating_before: null,
        player2_id: pairing.player2_id,
        player2_name: state.players.find((player) => player.id === pairing.player2_id)?.display_name ?? pairing.player2_id,
        player2_rating_after: null,
        player2_rating_before: null,
        recorded_by_user_id: null,
        session_id: body.p_session_id,
        started_at: "2026-03-20T20:02:00Z",
        started_by_user_id: null,
        table_number: body.p_table_number,
        target_wins: body.p_target_wins ?? session.default_target_wins,
        player1_game_wins: 0,
        player2_game_wins: 0,
        winner_player_id: null,
      };
      state.sessionEncountersBySession.set(body.p_session_id, [
        ...(state.sessionEncountersBySession.get(body.p_session_id) ?? []),
        encounter,
      ]);
      rebuildAllDerivedState(state);
      await fulfillJson(route, {
        encounter_id: encounter.id,
        encounter_number: encounter.encounter_number,
        max_games: encounter.max_games,
        pairing_id: encounter.pairing_id,
        player1_id: encounter.player1_id,
        player2_id: encounter.player2_id,
        session_id: encounter.session_id,
        table_number: encounter.table_number,
        target_wins: encounter.target_wins,
      });
      return;
    }

    if (url.pathname === "/rest/v1/rpc/record_session_encounter" || url.pathname === "/rest/v1/rpc/correct_session_encounter") {
      const body = request.postDataJSON() as {
        p_encounter_id: string;
        p_games: Array<string | null>;
        p_is_void?: boolean;
        p_max_games: number | null;
        p_reason?: string | null;
        p_target_wins: number | null;
      };
      const encounter = [...state.sessionEncountersBySession.values()].flat().find((entry) => entry.id === body.p_encounter_id);
      if (!encounter) {
        await fulfillJson(route, { error: "encounter not found" });
        return;
      }
      encounter.max_games = body.p_max_games ?? encounter.max_games;
      encounter.target_wins = body.p_target_wins ?? encounter.target_wins;
      encounter.recorded_by_user_id = null;

      if (!body.p_is_void) {
        const invalidWinner = (body.p_games ?? []).find(
          (winnerPlayerId) =>
            winnerPlayerId !== null && winnerPlayerId !== encounter.player1_id && winnerPlayerId !== encounter.player2_id
        );
        if (invalidWinner) {
          await fulfillJson(route, { error: "game winner must match one of the encounter players" });
          return;
        }
      }

      if (body.p_is_void) {
        encounter.games = [];
        encounter.player1_game_wins = 0;
        encounter.player2_game_wins = 0;
        encounter.outcome = "void";
        encounter.winner_player_id = null;
        if (url.pathname === "/rest/v1/rpc/record_session_encounter") {
          encounter.completed_at = "2026-03-20T20:05:00Z";
        }
      } else {
        encounter.games = (body.p_games ?? []).map((winnerPlayerId, index) => ({
          completed_at: winnerPlayerId ? `2026-03-20T20:0${Math.min(index + 3, 9)}:00Z` : null,
          game_number: index + 1,
          winner_player_id: winnerPlayerId,
        })).filter((game) => game.winner_player_id !== null);

        const seriesState = deriveEncounterSeriesState({
          games: (body.p_games ?? []).map((winnerPlayerId, index) => ({
            completed_at: winnerPlayerId ? `2026-03-20T20:0${Math.min(index + 3, 9)}:00Z` : null,
            game_number: index + 1,
            winner_player_id: winnerPlayerId,
          })),
          player1Id: encounter.player1_id,
          player2Id: encounter.player2_id,
          targetWins: encounter.target_wins,
        });
        encounter.player1_game_wins = seriesState.player1Wins;
        encounter.player2_game_wins = seriesState.player2Wins;
        encounter.outcome = seriesState.winnerPlayerId === encounter.player1_id
          ? "player1_win"
          : seriesState.winnerPlayerId === encounter.player2_id
            ? "player2_win"
            : null;
        encounter.winner_player_id = seriesState.winnerPlayerId;
        if (url.pathname === "/rest/v1/rpc/record_session_encounter") {
          encounter.completed_at = encounter.outcome ? "2026-03-20T20:05:00Z" : null;
        }
      }
      rebuildAllDerivedState(state);
      await fulfillJson(route, {
        encounter_id: encounter.id,
        outcome: encounter.outcome,
        session_id: encounter.session_id,
      });
      return;
    }

    if (url.pathname === "/rest/v1/rpc/complete_session") {
      const body = request.postDataJSON() as { p_session_id: string };
      const session = state.sessions.find((entry) => entry.id === body.p_session_id);
      if (session) {
        session.status = "completed";
        session.completed_at = "2026-03-20T22:00:00Z";
      }
      await fulfillJson(route, { session_id: body.p_session_id, status: "completed" });
      return;
    }

    if (url.pathname === "/rest/v1/rpc/reset_session_history") {
      state.sessions = [];
      state.pairingsBySession = new Map();
      state.sessionEncountersBySession = new Map();
      state.sessionPlayersBySession = new Map();
      state.nextTimelineStep = 0;
      rebuildAllDerivedState(state);
      await fulfillJson(route, { deleted_session_count: 2, status: "reset" });
      return;
    }

    await route.abort();
  });
}

test("public visitor lands on sessions and can run the floor", async ({ page }) => {
  await mockClubApi(page);

  await page.goto("/sessions");
  await expect(page.getByText("Friday Night Ladder", { exact: true })).toBeVisible();
  await expect(page.getByText("New session", { exact: true })).toHaveCount(0);

  await page.goto("/sessions/session-live");
  await expect(page.getByText(/Use AC1/i).first()).toBeVisible();
  await page.getByText(/Use AC1/i).first().click();
  await expect(page.getByText("AC1", { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/Expected Next/i)).toBeVisible();
  await page.getByText("Void series", { exact: true }).click();
  await expect(page.getByText("Void", { exact: true }).first()).toBeVisible();

  await page.getByText("Correct result", { exact: true }).first().click();
  await page.getByPlaceholder("Mistyped winner, table replayed, etc.").fill("Recorded as void by mistake");
  await page.getByText("Win", { exact: true }).first().click();
  await page.getByText("Win", { exact: true }).nth(1).click();
  await page.getByText("Save correction", { exact: true }).click();

  await expect(page.getByText("Leo won", { exact: true }).first()).toBeVisible();
});

test("record and correct encounter RPCs reject invalid game winners", async ({ page }) => {
  await mockClubApi(page);

  const recordResult = await page.evaluate(async () => {
    const response = await fetch("https://mock.supabase.co/rest/v1/rpc/record_session_encounter", {
      body: JSON.stringify({
        p_encounter_id: "enc-live-1",
        p_games: ["tie", null, null],
        p_max_games: 3,
        p_target_wins: 2,
      }),
      method: "POST",
    });
    return response.json();
  });
  expect(recordResult).toEqual(expect.objectContaining({ error: "game winner must match one of the encounter players" }));

  const correctResult = await page.evaluate(async () => {
    const response = await fetch("https://mock.supabase.co/rest/v1/rpc/correct_session_encounter", {
      body: JSON.stringify({
        p_encounter_id: "enc-live-1",
        p_games: ["tie", null, null],
        p_max_games: 3,
        p_reason: "legacy tie",
        p_target_wins: 2,
      }),
      method: "POST",
    });
    return response.json();
  });
  expect(correctResult).toEqual(expect.objectContaining({ error: "game winner must match one of the encounter players" }));
});

test("scheduler chooses the fairest joint plan across open tables", async () => {
  const state = makeSchedulerState({
    playerNames: ["Ava", "Ben", "Cora", "Drew"],
    sessionId: "joint-plan",
    tableCount: 2,
  });
  const sessionId = "joint-plan";
  const pairings = state.pairingsBySession.get(sessionId) ?? [];
  const [ava, ben, cora, drew] = state.players.map((player) => player.id);

  findPairing(pairings, ava, ben).completed_count = 0;
  findPairing(pairings, ava, cora).completed_count = 1;
  findPairing(pairings, ava, drew).completed_count = 1;
  findPairing(pairings, ben, cora).completed_count = 1;
  findPairing(pairings, ben, drew).completed_count = 1;
  findPairing(pairings, cora, drew).completed_count = 5;

  const assignments = listSessionAssignments(state, sessionId);

  expect(assignments.map((assignment) => assignment.pairing_id)).toEqual([
    findPairing(pairings, ava, cora).id,
    findPairing(pairings, ben, drew).id,
  ]);
  expect(assignments.map((assignment) => assignment.table_number)).toEqual([1, 2]);
});

test("scheduler keeps underplayed players ahead of lower-repeat pairs", async () => {
  const state = makeSchedulerState({
    playerNames: ["Ava", "Ben", "Cora", "Drew"],
    sessionId: "games-first",
    tableCount: 1,
  });
  const sessionId = "games-first";
  const pairings = state.pairingsBySession.get(sessionId) ?? [];
  const [ava, ben, cora, drew] = state.players.map((player) => player.id);

  state.sessionEncountersBySession.set(sessionId, [
    {
      completed_at: "2026-03-19T19:10:00Z",
      encounter_number: 1,
      games: [
        { completed_at: "2026-03-19T19:09:00Z", game_number: 1, winner_player_id: ava },
        { completed_at: "2026-03-19T19:10:00Z", game_number: 2, winner_player_id: ava },
      ],
      id: "enc-games-1",
      max_games: 3,
      outcome: "player1_win",
      pairing_id: findPairing(pairings, ava, ben).id,
      player1_id: ava,
      player1_name: "Ava",
      player1_rating_after: null,
      player1_rating_before: null,
      player2_id: ben,
      player2_name: "Ben",
      player2_rating_after: null,
      player2_rating_before: null,
      recorded_by_user_id: null,
      session_id: sessionId,
      started_at: "2026-03-19T19:08:00Z",
      started_by_user_id: null,
      table_number: 1,
      target_wins: 2,
      player1_game_wins: 2,
      player2_game_wins: 0,
      winner_player_id: ava,
    },
    {
      completed_at: "2026-03-19T19:20:00Z",
      encounter_number: 2,
      games: [
        { completed_at: "2026-03-19T19:19:00Z", game_number: 1, winner_player_id: ava },
        { completed_at: "2026-03-19T19:20:00Z", game_number: 2, winner_player_id: ava },
      ],
      id: "enc-games-2",
      max_games: 3,
      outcome: "player1_win",
      pairing_id: findPairing(pairings, ava, ben).id,
      player1_id: ava,
      player1_name: "Ava",
      player1_rating_after: null,
      player1_rating_before: null,
      player2_id: ben,
      player2_name: "Ben",
      player2_rating_after: null,
      player2_rating_before: null,
      recorded_by_user_id: null,
      session_id: sessionId,
      started_at: "2026-03-19T19:18:00Z",
      started_by_user_id: null,
      table_number: 1,
      target_wins: 2,
      player1_game_wins: 2,
      player2_game_wins: 0,
      winner_player_id: ava,
    },
  ]);
  rebuildAllDerivedState(state);

  findPairing(pairings, ava, ben).completed_count = 0;
  findPairing(pairings, cora, drew).completed_count = 1;
  findPairing(pairings, ava, cora).completed_count = 3;
  findPairing(pairings, ava, drew).completed_count = 3;
  findPairing(pairings, ben, cora).completed_count = 3;
  findPairing(pairings, ben, drew).completed_count = 3;

  const suggestions = listSessionSuggestions(state, sessionId);

  expect(suggestions[0]?.pairing_id).toBe(findPairing(pairings, cora, drew).id);
});

test("scheduler uses wait fairness after game and pair fairness ties", async () => {
  const state = makeSchedulerState({
    playerNames: ["Ava", "Ben", "Cora", "Drew"],
    sessionId: "wait-fairness",
    tableCount: 1,
  });
  const sessionId = "wait-fairness";
  const pairings = state.pairingsBySession.get(sessionId) ?? [];
  const [ava, ben, cora, drew] = state.players.map((player) => player.id);

  state.sessionEncountersBySession.set(sessionId, [
    {
      completed_at: "2026-03-19T19:20:00Z",
      encounter_number: 1,
      games: [],
      id: "enc-wait-1",
      max_games: 3,
      outcome: "void",
      pairing_id: findPairing(pairings, cora, drew).id,
      player1_id: cora,
      player1_name: "Cora",
      player1_rating_after: null,
      player1_rating_before: null,
      player2_id: drew,
      player2_name: "Drew",
      player2_rating_after: null,
      player2_rating_before: null,
      recorded_by_user_id: null,
      session_id: sessionId,
      started_at: "2026-03-19T19:18:00Z",
      started_by_user_id: null,
      table_number: 1,
      target_wins: 2,
      player1_game_wins: 0,
      player2_game_wins: 0,
      winner_player_id: null,
    },
  ]);

  const suggestions = listSessionSuggestions(state, sessionId);

  expect(suggestions[0]?.pairing_id).toBe(findPairing(pairings, ava, ben).id);
});

test("scheduler ignores Elo gaps when Elo-aware scheduling is off", async () => {
  const state = makeSchedulerState({
    eloAwareScheduling: false,
    playerNames: ["Ava", "Ben", "Cora", "Drew"],
    sessionId: "elo-off",
    tableCount: 2,
  });
  const sessionId = "elo-off";
  const [ava, ben, cora, drew] = state.players;
  ava.current_rating = 1600;
  ben.current_rating = 1200;
  cora.current_rating = 1580;
  drew.current_rating = 1180;

  const assignments = listSessionAssignments(state, sessionId);
  const picked = assignments.map((assignment) => assignment.pairing_id).sort();
  const pairings = state.pairingsBySession.get(sessionId) ?? [];

  expect(picked).toEqual([
    findPairing(pairings, ava.id, ben.id).id,
    findPairing(pairings, cora.id, drew.id).id,
  ].sort());
});

test("scheduler prefers smaller Elo gaps when Elo-aware scheduling is on", async () => {
  const state = makeSchedulerState({
    eloAwareScheduling: true,
    playerNames: ["Ava", "Ben", "Cora", "Drew"],
    sessionId: "elo-on",
    tableCount: 2,
  });
  const sessionId = "elo-on";
  const [ava, ben, cora, drew] = state.players;
  ava.current_rating = 1600;
  ben.current_rating = 1200;
  cora.current_rating = 1580;
  drew.current_rating = 1180;

  const assignments = listSessionAssignments(state, sessionId);
  const picked = assignments.map((assignment) => assignment.pairing_id).sort();
  const pairings = state.pairingsBySession.get(sessionId) ?? [];

  expect(picked).toEqual([
    findPairing(pairings, ava.id, cora.id).id,
    findPairing(pairings, ben.id, drew.id).id,
  ].sort());
});

test("scheduler uses wait_started_at as the baseline for late joins and resumed players", async () => {
  const state = makeSchedulerState({
    playerNames: ["Ava", "Ben", "Cora", "Drew"],
    sessionId: "wait-baseline",
    tableCount: 1,
  });
  const sessionId = "wait-baseline";
  const pairings = state.pairingsBySession.get(sessionId) ?? [];
  const [ava, ben, cora, drew] = state.players.map((player) => player.id);

  const roster = state.sessionPlayersBySession.get(sessionId) ?? [];
  roster[0]!.wait_started_at = "2026-03-19T19:00:00Z";
  roster[1]!.wait_started_at = "2026-03-19T19:00:00Z";
  roster[2]!.wait_started_at = "2026-03-19T19:05:00Z";
  roster[3]!.wait_started_at = "2026-03-19T19:05:00Z";

  for (const pairing of pairings) {
    if (pairing.id === findPairing(pairings, ava, ben).id || pairing.id === findPairing(pairings, cora, drew).id) {
      continue;
    }
    pairing.completed_count = 1;
  }

  const avaBenPairing = findPairing(pairings, ava, ben);
  const coraDrewPairing = findPairing(pairings, cora, drew);

  expect(listSessionSuggestions(state, sessionId)[0]?.pairing_id).toBe(avaBenPairing.id);

  const beforeResumeCandidates = buildSchedulerPairCandidates(state, sessionId);
  expect(beforeResumeCandidates.find((candidate) => candidate.pairing_id === avaBenPairing.id)?.wait_anchor_ms).toBe(
    Date.parse("2026-03-19T19:00:00Z")
  );
  expect(beforeResumeCandidates.find((candidate) => candidate.pairing_id === coraDrewPairing.id)?.wait_anchor_ms).toBe(
    Date.parse("2026-03-19T19:05:00Z")
  );

  const pauseResult = setSessionPlayerStatusInState(state, sessionId, ava, "paused");
  expect(pauseResult.error).toBeNull();
  const resumeResult = setSessionPlayerStatusInState(state, sessionId, ava, "present");
  expect(resumeResult.error).toBeNull();
  expect(resumeResult.player?.wait_started_at).toBe("2026-03-20T20:00:00.000Z");

  const afterResumeCandidates = buildSchedulerPairCandidates(state, sessionId);
  expect(afterResumeCandidates.find((candidate) => candidate.pairing_id === avaBenPairing.id)?.wait_anchor_ms).toBe(
    Date.parse("2026-03-20T20:00:00Z")
  );
  expect(afterResumeCandidates.find((candidate) => candidate.pairing_id === coraDrewPairing.id)?.wait_anchor_ms).toBe(
    Date.parse("2026-03-19T19:05:00Z")
  );
  expect(listSessionSuggestions(state, sessionId)[0]?.pairing_id).not.toBe(avaBenPairing.id);
});

test("mock roster edits enforce duplicate, completed-session, and active-encounter guards", async () => {
  const state = makeSchedulerState({
    playerNames: ["Ava", "Ben", "Cora"],
    sessionId: "roster-guards",
    tableCount: 1,
  });
  const sessionId = "roster-guards";
  const [ava, ben] = state.players.map((player) => player.id);

  state.players.push(makePlayer("player-dana", "Dana", 1100));
  const added = addSessionPlayerToState(state, sessionId, "player-dana");
  expect(added.error).toBeNull();
  expect(added.player).toEqual(
    expect.objectContaining({
      player_id: "player-dana",
      status: "present",
    })
  );
  expect(state.sessions[0]?.player_count).toBe(4);

  const duplicate = addSessionPlayerToState(state, sessionId, "player-dana");
  expect(duplicate.error).toBe("player already in session");

  state.players.push(makePlayer("player-erin", "Erin", 1090));
  state.sessions[0]!.status = "completed";
  const completed = addSessionPlayerToState(state, sessionId, "player-erin");
  expect(completed.error).toBe("session is completed");

  state.sessions[0]!.status = "active";
  state.sessionEncountersBySession.set(sessionId, [
    {
      completed_at: null,
      encounter_number: 1,
      games: [],
      id: "enc-roster-guards-1",
      max_games: 3,
      outcome: null,
      pairing_id: findPairing(state.pairingsBySession.get(sessionId) ?? [], ava, ben).id,
      player1_id: ava,
      player1_name: "Ava",
      player1_rating_after: null,
      player1_rating_before: null,
      player2_id: ben,
      player2_name: "Ben",
      player2_rating_after: null,
      player2_rating_before: null,
      recorded_by_user_id: null,
      session_id: sessionId,
      started_at: "2026-03-19T19:12:00Z",
      started_by_user_id: null,
      table_number: 1,
      target_wins: 2,
      player1_game_wins: 0,
      player2_game_wins: 0,
      winner_player_id: null,
    },
  ]);

  const blocked = setSessionPlayerStatusInState(state, sessionId, ava, "paused");
  expect(blocked.error).toBe("player has active encounter");
});

test("scheduler keeps pairs on their previous tables when the plan is fixed", async () => {
  const state = makeSchedulerState({
    playerNames: ["Ava", "Ben", "Cora", "Drew"],
    sessionId: "table-continuity",
    tableCount: 2,
  });
  const sessionId = "table-continuity";
  const pairings = state.pairingsBySession.get(sessionId) ?? [];
  const [ava, ben, cora, drew] = state.players.map((player) => player.id);

  findPairing(pairings, ava, ben).completed_count = 0;
  findPairing(pairings, cora, drew).completed_count = 0;
  findPairing(pairings, ava, cora).completed_count = 4;
  findPairing(pairings, ava, drew).completed_count = 4;
  findPairing(pairings, ben, cora).completed_count = 4;
  findPairing(pairings, ben, drew).completed_count = 4;

  state.sessionEncountersBySession.set(sessionId, [
    {
      completed_at: "2026-03-19T19:10:00Z",
      encounter_number: 1,
      games: [],
      id: "enc-table-1",
      max_games: 3,
      outcome: "void",
      pairing_id: findPairing(pairings, ava, ben).id,
      player1_id: ava,
      player1_name: "Ava",
      player1_rating_after: null,
      player1_rating_before: null,
      player2_id: ben,
      player2_name: "Ben",
      player2_rating_after: null,
      player2_rating_before: null,
      recorded_by_user_id: null,
      session_id: sessionId,
      started_at: "2026-03-19T19:08:00Z",
      started_by_user_id: null,
      table_number: 1,
      target_wins: 2,
      player1_game_wins: 0,
      player2_game_wins: 0,
      winner_player_id: null,
    },
    {
      completed_at: "2026-03-19T19:11:00Z",
      encounter_number: 2,
      games: [],
      id: "enc-table-2",
      max_games: 3,
      outcome: "void",
      pairing_id: findPairing(pairings, cora, drew).id,
      player1_id: cora,
      player1_name: "Cora",
      player1_rating_after: null,
      player1_rating_before: null,
      player2_id: drew,
      player2_name: "Drew",
      player2_rating_after: null,
      player2_rating_before: null,
      recorded_by_user_id: null,
      session_id: sessionId,
      started_at: "2026-03-19T19:09:00Z",
      started_by_user_id: null,
      table_number: 2,
      target_wins: 2,
      player1_game_wins: 0,
      player2_game_wins: 0,
      winner_player_id: null,
    },
  ]);

  const assignments = listSessionAssignments(state, sessionId);

  expect(assignments).toEqual([
    expect.objectContaining({
      pairing_id: findPairing(pairings, ava, ben).id,
      table_number: 1,
    }),
    expect.objectContaining({
      pairing_id: findPairing(pairings, cora, drew).id,
      table_number: 2,
    }),
  ]);
});

test("expected next by table matches the next suggestion after that table finishes", async () => {
  const state = makeSchedulerState({
    playerNames: ["Ava", "Ben", "Cora"],
    sessionId: "expected-later",
    tableCount: 1,
  });
  const sessionId = "expected-later";
  const pairings = state.pairingsBySession.get(sessionId) ?? [];
  const [ava, ben, cora] = state.players.map((player) => player.id);
  const activePairing = findPairing(pairings, ava, ben);

  state.sessionEncountersBySession.set(sessionId, [
    {
      completed_at: null,
      encounter_number: 1,
      games: [],
      id: "enc-expected-later-1",
      max_games: 3,
      outcome: null,
      pairing_id: activePairing.id,
      player1_id: ava,
      player1_name: "Ava",
      player1_rating_after: null,
      player1_rating_before: null,
      player2_id: ben,
      player2_name: "Ben",
      player2_rating_after: null,
      player2_rating_before: null,
      recorded_by_user_id: null,
      session_id: sessionId,
      started_at: "2026-03-19T19:20:00Z",
      started_by_user_id: null,
      table_number: 1,
      target_wins: 2,
      player1_game_wins: 0,
      player2_game_wins: 0,
      winner_player_id: null,
    },
  ]);

  const forecastByTable = buildExpectedNextByTable({
    completedEncounters: completedEncounters(state, sessionId).map((encounter) => ({
      ...encounter,
      completed_at: encounter.completed_at!,
      outcome: encounter.outcome!,
    })),
    eloAwareScheduling: state.sessions.find((entry) => entry.id === sessionId)?.elo_aware_scheduling ?? false,
    players: state.sessionPlayersBySession.get(sessionId) ?? [],
    tables: sessionTables(state, sessionId),
  });
  const forecast = forecastByTable.find((entry) => entry.tableNumber === 1)?.suggestion;

  state.sessionEncountersBySession.set(sessionId, [
    {
      ...state.sessionEncountersBySession.get(sessionId)?.[0]!,
      completed_at: "2026-03-19T19:25:00Z",
      games: [
        { completed_at: "2026-03-19T19:22:00Z", game_number: 1, winner_player_id: ava },
        { completed_at: "2026-03-19T19:25:00Z", game_number: 2, winner_player_id: ava },
      ],
      outcome: "player1_win",
      player1_game_wins: 2,
      player2_game_wins: 0,
      winner_player_id: ava,
    },
  ]);
  rebuildAllDerivedState(state);

  const nextSuggestions = listSessionSuggestions(state, sessionId);

  expect([forecast?.player1_id, forecast?.player2_id].sort()).toEqual([ava, cora].sort());
  expect([nextSuggestions[0]?.player1_id, nextSuggestions[0]?.player2_id].sort()).toEqual([ava, cora].sort());
});

test("admin can sign in from the public floor and create a live session", async ({ page }) => {
  const adminProfile = makeAdminProfile();
  await mockClubApi(page, adminProfile);

  await page.goto("/sessions");
  await page.getByText("Admin", { exact: true }).click();
  await expect(page).toHaveURL(/\/sign-in$/);

  await signInAsAdmin(page, adminProfile);
  await page.getByText("New session", { exact: true }).click();
  await page.getByPlaceholder("YYYY-MM-DD").fill("Wednesday Ladder");
  await page.getByPlaceholder("1").fill("1");
  await page.getByText("Off", { exact: true }).click();
  await page.getByText("Leo", { exact: true }).click();
  await page.getByText("Mia", { exact: true }).click();
  await page.getByText("Noah", { exact: true }).click();
  await page.getByText("Create", { exact: true }).last().evaluate((node) => {
    (node.parentElement as HTMLElement | null)?.click();
  });

  await page.waitForURL("**/sessions/session-3");
  await expect(page.getByText("Wednesday Ladder", { exact: true }).last()).toBeVisible();
  await expect(page.getByText(/Tables$/).last()).toBeVisible();
  await expect(page.getByText("Elo-aware scheduling: On", { exact: true })).toBeVisible();
  await page.getByText("Turn off", { exact: true }).click();
  await expect(page.getByText("Elo-aware scheduling: Off", { exact: true })).toBeVisible();
});

test("admin can add a roster player and pause then resume them in a live session", async ({ page }) => {
  const adminProfile = makeAdminProfile();
  await mockClubApi(page, adminProfile);

  await signInAsAdmin(page, adminProfile);

  const added = await callMockRpc(page, "add_session_player", {
    p_player_id: "player-zoe",
    p_session_id: "session-live",
  });
  expect(added).toEqual(
    expect.objectContaining({
      player_id: "player-zoe",
      session_id: "session-live",
      status: "present",
    })
  );

  const duplicate = await callMockRpc(page, "add_session_player", {
    p_player_id: "player-zoe",
    p_session_id: "session-live",
  });
  expect(duplicate).toEqual(expect.objectContaining({ error: "player already in session" }));

  await page.goto("/sessions");
  await expect(page.getByText("Friday Night Ladder", { exact: true })).toBeVisible();
  await expect(page.getByText("4 players · 1 tables · 0 live", { exact: true })).toBeVisible();

  await page.goto("/sessions/session-live");
  await expect(page.getByText("Zoe", { exact: true }).first()).toBeVisible();

  const paused = await callMockRpc(page, "set_session_player_status", {
    p_player_id: "player-zoe",
    p_session_id: "session-live",
    p_status: "paused",
  });
  expect(paused).toEqual(expect.objectContaining({ status: "paused" }));

  const resumed = await callMockRpc(page, "set_session_player_status", {
    p_player_id: "player-zoe",
    p_session_id: "session-live",
    p_status: "present",
  });
  expect(resumed).toEqual(expect.objectContaining({ status: "present" }));
  expect(resumed.wait_started_at).not.toBe(paused.wait_started_at);

  await page.goto("/sessions");
  await expect(page.getByText("4 players · 1 tables · 0 live", { exact: true })).toBeVisible();
  await page.goto("/sessions/session-live");
  await expect(page.getByText("Zoe", { exact: true }).first()).toBeVisible();
});

test("admin can reset all session history from the players tab", async ({ page }) => {
  const adminProfile = makeAdminProfile();
  await mockClubApi(page, adminProfile);

  page.on("dialog", (dialog) => dialog.accept());

  await signInAsAdmin(page, adminProfile);
  await page.goto("/players");

  const resetResponse = page.waitForResponse((response) =>
    response.url().includes("/rest/v1/rpc/reset_session_history") && response.request().method() === "POST"
  );
  await page.getByText("Reset history", { exact: true }).click();
  await resetResponse;

  await page.goto("/sessions");
  await expect(page.getByText("No active sessions.")).toBeVisible();
  await expect(page.getByText("No archived sessions yet.")).toBeVisible();
});
