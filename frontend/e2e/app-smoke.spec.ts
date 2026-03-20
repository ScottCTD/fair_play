import { expect, test, type Page, type Route } from "@playwright/test";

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
  ties_count: number;
  wins_count: number;
};

type Session = {
  active_table_count: number;
  completed_at: string | null;
  completed_encounter_count: number;
  covered_pair_count: number;
  created_at: string;
  default_max_games: number;
  default_target_wins: number;
  id: string;
  open_table_count: number;
  player_count: number;
  status: "active" | "completed";
  table_count: number;
  title: string;
  unique_pair_count: number;
};

type SessionPlayer = {
  display_name: string;
  player_id: string;
  rating: number;
  seed_order: number;
};

type SessionPairing = {
  completed_count: number;
  id: string;
  last_completed_at: string | null;
  player1_id: string;
  player2_id: string;
  session_id: string;
};

type EncounterOutcome = "player1_win" | "player2_win" | "tie" | "void";

type SessionEncounter = {
  completed_at: string | null;
  encounter_number: number;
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
  winner_player_id: string | null;
};

type SessionTable = {
  encounter_id: string | null;
  encounter_number: number | null;
  is_active: boolean;
  max_games: number | null;
  pairing_id: string | null;
  player1_id: string | null;
  player1_name: string | null;
  player2_id: string | null;
  player2_name: string | null;
  session_id: string;
  started_at: string | null;
  started_by_user_id: string | null;
  table_number: number;
  target_wins: number | null;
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

type AppState = {
  adminProfile: Profile;
  nextEncounterNumber: number;
  nextSessionNumber: number;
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
    ties_count: 0,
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
  status: "active" | "completed" = "active"
): Session {
  return {
    active_table_count: 0,
    completed_at: status === "completed" ? "2026-03-19T21:00:00Z" : null,
    completed_encounter_count: 0,
    covered_pair_count: 0,
    created_at: createdAt,
    default_max_games: defaultMaxGames,
    default_target_wins: defaultTargetWins,
    id,
    open_table_count: tableCount,
    player_count: playerCount,
    status,
    table_count: tableCount,
    title,
    unique_pair_count: 0,
  };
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
    player.ties_count = 0;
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
      continue;
    }

    const scoreLeft =
      encounter.outcome === "player1_win" ? 1 : encounter.outcome === "player2_win" ? 0 : 0.5;
    const [nextLeft, nextRight] = eloAfter(left.current_rating, right.current_rating, scoreLeft);
    left.current_rating = nextLeft;
    right.current_rating = nextRight;
    left.played_count += 1;
    right.played_count += 1;

    if (encounter.outcome === "player1_win") {
      left.wins_count += 1;
      right.losses_count += 1;
      encounter.winner_player_id = left.id;
    } else if (encounter.outcome === "player2_win") {
      left.losses_count += 1;
      right.wins_count += 1;
      encounter.winner_player_id = right.id;
    } else {
      left.ties_count += 1;
      right.ties_count += 1;
      encounter.winner_player_id = null;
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

  const pairings = state.pairingsBySession.get(sessionId) ?? [];
  const encounters = state.sessionEncountersBySession.get(sessionId) ?? [];
  const activeCount = encounters.filter((entry) => !entry.completed_at).length;

  session.player_count = state.sessionPlayersBySession.get(sessionId)?.length ?? 0;
  session.unique_pair_count = pairings.length;
  session.covered_pair_count = pairings.filter((entry) => entry.completed_count > 0).length;
  session.active_table_count = activeCount;
  session.open_table_count = Math.max(session.table_count - activeCount, 0);
  session.completed_encounter_count = encounters.filter((entry) => entry.completed_at).length;
}

function rebuildAllDerivedState(state: AppState) {
  rebuildPlayerStats(state);

  for (const [sessionId, pairings] of state.pairingsBySession) {
    const encounters = state.sessionEncountersBySession.get(sessionId) ?? [];
    for (const pairing of pairings) {
      const pairingEncounters = encounters.filter((entry) => entry.pairing_id === pairing.id && entry.completed_at);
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

function listSessionSuggestions(state: AppState, sessionId: string): SessionSuggestion[] {
  const pairings = state.pairingsBySession.get(sessionId) ?? [];
  const activePlayers = new Set(
    activeEncounters(state, sessionId).flatMap((encounter) => [encounter.player1_id, encounter.player2_id])
  );
  const playerActivity = currentPlayerActivity(state, sessionId);
  const session = state.sessions.find((entry) => entry.id === sessionId);
  const createdAt = session?.created_at ?? "2026-03-01T00:00:00Z";

  return pairings
    .filter((pairing) => !activeEncounters(state, sessionId).some((encounter) => encounter.pairing_id === pairing.id))
    .filter((pairing) => !activePlayers.has(pairing.player1_id) && !activePlayers.has(pairing.player2_id))
    .map((pairing, index) => {
      const left = state.players.find((player) => player.id === pairing.player1_id);
      const right = state.players.find((player) => player.id === pairing.player2_id);
      return {
        completed_count: pairing.completed_count,
        last_completed_at: pairing.last_completed_at,
        pairing_id: pairing.id,
        player1_id: pairing.player1_id,
        player1_last_active_at: playerActivity.get(pairing.player1_id) ?? createdAt,
        player1_name: left?.display_name ?? pairing.player1_id,
        player2_id: pairing.player2_id,
        player2_last_active_at: playerActivity.get(pairing.player2_id) ?? createdAt,
        player2_name: right?.display_name ?? pairing.player2_id,
        suggestion_rank: index + 1,
      };
    })
    .sort((left, right) =>
      left.completed_count !== right.completed_count
        ? left.completed_count - right.completed_count
        : left.player1_last_active_at !== right.player1_last_active_at
          ? left.player1_last_active_at.localeCompare(right.player1_last_active_at)
          : left.pairing_id.localeCompare(right.pairing_id)
    );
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
      is_active: Boolean(encounter),
      max_games: encounter?.max_games ?? null,
      pairing_id: encounter?.pairing_id ?? null,
      player1_id: encounter?.player1_id ?? null,
      player1_name: encounter?.player1_name ?? null,
      player2_id: encounter?.player2_id ?? null,
      player2_name: encounter?.player2_name ?? null,
      session_id: sessionId,
      started_at: encounter?.started_at ?? null,
      started_by_user_id: encounter?.started_by_user_id ?? null,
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
          : encounter.outcome === "tie"
            ? "tie"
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
    winner_player_id: "player-leo",
  };

  const archivedEncounter: SessionEncounter = {
    completed_at: "2026-03-12T19:30:00Z",
    encounter_number: 1,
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
    winner_player_id: null,
  };

  const state: AppState = {
    adminProfile,
    nextEncounterNumber: 2,
    nextSessionNumber: 2,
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
          { display_name: "Leo", player_id: "player-leo", rating: 1288, seed_order: 1 },
          { display_name: "Mia", player_id: "player-mia", rating: 1241, seed_order: 2 },
          { display_name: "Noah", player_id: "player-noah", rating: 1180, seed_order: 3 },
        ],
      ],
      [
        archivedSession.id,
        [
          { display_name: "Leo", player_id: "player-leo", rating: 1288, seed_order: 1 },
          { display_name: "Mia", player_id: "player-mia", rating: 1241, seed_order: 2 },
          { display_name: "Noah", player_id: "player-noah", rating: 1180, seed_order: 3 },
          { display_name: "Zoe", player_id: "player-zoe", rating: 1124, seed_order: 4 },
        ],
      ],
    ]),
  };

  rebuildAllDerivedState(state);
  return state;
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
            ties_count: player.ties_count,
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
        "2026-03-20T20:00:00Z"
      );
      state.sessions.unshift(session);
      state.sessionPlayersBySession.set(
        nextId,
        selectedPlayers.map((player, index) => ({
          display_name: player.display_name,
          player_id: player.id,
          rating: player.current_rating,
          seed_order: index + 1,
        }))
      );
      state.pairingsBySession.set(nextId, makePairings(nextId, selectedPlayers.map((player) => player.id)));
      state.sessionEncountersBySession.set(nextId, []);
      rebuildAllDerivedState(state);
      await fulfillJson(route, { session_id: nextId, status: "active", title: session.title });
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

      const suggestions = listSessionSuggestions(state, body.p_session_id);
      const pairing =
        body.p_pairing_id
          ? (state.pairingsBySession.get(body.p_session_id) ?? []).find((entry) => entry.id === body.p_pairing_id)
          : (state.pairingsBySession.get(body.p_session_id) ?? []).find((entry) => entry.id === suggestions[0]?.pairing_id);

      if (!pairing) {
        await fulfillJson(route, { error: "no eligible pairing available" });
        return;
      }

      const encounterNumber = state.nextEncounterNumber;
      state.nextEncounterNumber += 1;
      const encounter: SessionEncounter = {
        completed_at: null,
        encounter_number: encounterNumber,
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
        p_max_games: number | null;
        p_outcome: EncounterOutcome;
        p_reason?: string | null;
        p_target_wins: number | null;
        p_winner_player_id: string | null;
      };
      const encounter = [...state.sessionEncountersBySession.values()].flat().find((entry) => entry.id === body.p_encounter_id);
      if (!encounter) {
        await fulfillJson(route, { error: "encounter not found" });
        return;
      }
      encounter.outcome = body.p_outcome;
      encounter.winner_player_id = body.p_outcome === "player1_win"
        ? encounter.player1_id
        : body.p_outcome === "player2_win"
          ? encounter.player2_id
          : null;
      encounter.max_games = body.p_max_games ?? encounter.max_games;
      encounter.target_wins = body.p_target_wins ?? encounter.target_wins;
      encounter.recorded_by_user_id = null;
      if (url.pathname === "/rest/v1/rpc/record_session_encounter") {
        encounter.completed_at = "2026-03-20T20:05:00Z";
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
  await expect(page.getByText("Next up", { exact: true })).toBeVisible();
  await page.getByText("Use table 1", { exact: true }).first().click();
  await expect(page.getByText("Table 1", { exact: true }).first()).toBeVisible();
  await page.getByText("Tie", { exact: true }).click();
  await expect(page.getByText("Tie", { exact: true }).first()).toBeVisible();

  await page.getByText("Correct result", { exact: true }).click();
  await page.getByPlaceholder("Mistyped winner, table replayed, etc.").fill("Recorded as tie by mistake");
  await page.getByText("Leo won", { exact: true }).last().click();

  await expect(page.getByText("Leo won", { exact: true }).first()).toBeVisible();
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
  await page.getByText("Leo", { exact: true }).click();
  await page.getByText("Mia", { exact: true }).click();
  await page.getByText("Noah", { exact: true }).click();
  await page.getByText("Create", { exact: true }).last().evaluate((node) => {
    (node.parentElement as HTMLElement | null)?.click();
  });

  await page.waitForURL("**/sessions/session-3");
  await expect(page.getByText("Wednesday Ladder", { exact: true }).last()).toBeVisible();
  await expect(page.getByText("Tables", { exact: true }).last()).toBeVisible();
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
