import { expect, test, type Page, type Route } from "@playwright/test";

const SUPABASE_URL = "https://example.supabase.co";
const STORAGE_KEY = "sb-example-auth-token";

type Profile = {
  approved_at: string | null;
  claimed_player_id: string | null;
  created_at: string;
  email: string;
  id: string;
  role: "admin" | "member";
  status: "approved" | "pending";
};

type Player = {
  claimed_by_user_id: string | null;
  created_at: string;
  current_rating: number;
  display_name: string;
  id: string;
  status: "active" | "reserved";
};

type SessionSummary = {
  completed_at: string | null;
  created_at: string;
  id: string;
  player_count: number;
  resolved_matches: number;
  status: "active" | "completed";
  title: string;
  total_matches: number;
  current_round_number: number;
  matches_per_round: number;
  pending_match_count: number;
  resolved_in_current_round: number;
};

type SessionPlayer = {
  display_name: string;
  player_id: string;
  rating: number;
};

type SessionMatch = {
  completed_at: string | null;
  id: string;
  round_number: number;
  outcome: "player1_win" | "player2_win" | "void" | null;
  player1_id: string;
  player1_name: string;
  player1_rating_after: number | null;
  player1_rating_before: number | null;
  player2_id: string;
  player2_name: string;
  player2_rating_after: number | null;
  player2_rating_before: number | null;
  sequence_number: number;
  winner_player_id: string | null;
};

type ClaimRequest = {
  created_at: string;
  existing_player_id: string | null;
  existing_player_name: string | null;
  id: string;
  proposed_player_name: string | null;
  requester_email: string;
  requester_user_id: string;
  status: "pending";
};

function syncSessionSummaryFromMatches(
  sessions: SessionSummary[],
  sessionMatches: Map<string, SessionMatch[]>,
  sessionId: string
) {
  const matches = sessionMatches.get(sessionId) ?? [];
  const session = sessions.find((s) => s.id === sessionId);
  if (!session) {
    return;
  }
  const round1Count = matches.filter((m) => m.round_number === 1).length;
  const maxR = matches.length === 0 ? 0 : Math.max(...matches.map((m) => m.round_number));
  const pending = matches.filter((m) => !m.outcome).length;
  const resolved = matches.filter((m) => m.outcome).length;
  const resolvedCurrent =
    maxR === 0 ? 0 : matches.filter((m) => m.round_number === maxR && m.outcome).length;
  session.total_matches = matches.length;
  session.resolved_matches = resolved;
  session.pending_match_count = pending;
  session.current_round_number = maxR;
  session.matches_per_round = round1Count > 0 ? round1Count : matches.length;
  session.resolved_in_current_round = resolvedCurrent;
}

function maybeAdvanceRoundMock(sessionMatches: Map<string, SessionMatch[]>, sessionId: string) {
  const matches = sessionMatches.get(sessionId) ?? [];
  const pending = matches.filter((m) => !m.outcome).length;
  if (pending > 0) {
    return;
  }
  const round1 = matches.filter((m) => m.round_number === 1);
  if (round1.length === 0) {
    return;
  }
  const maxR = Math.max(...matches.map((m) => m.round_number));
  const next = maxR + 1;
  for (const t of round1) {
    matches.push({
      id: `match-${sessionId}-r${next}-s${t.sequence_number}`,
      round_number: next,
      sequence_number: t.sequence_number,
      player1_id: t.player1_id,
      player1_name: t.player1_name,
      player2_id: t.player2_id,
      player2_name: t.player2_name,
      outcome: null,
      winner_player_id: null,
      completed_at: null,
      player1_rating_before: null,
      player1_rating_after: null,
      player2_rating_before: null,
      player2_rating_after: null,
    });
  }
}

function makeClubState(profile: Profile) {
  const players: Player[] = [
    {
      id: "player-leo",
      display_name: "Leo",
      claimed_by_user_id: "user-member",
      current_rating: 1288,
      status: "active",
      created_at: "2026-03-01T12:00:00Z",
    },
    {
      id: "player-mia",
      display_name: "Mia",
      claimed_by_user_id: "user-mia",
      current_rating: 1241,
      status: "active",
      created_at: "2026-03-01T12:00:00Z",
    },
    {
      id: "player-noah",
      display_name: "Noah",
      claimed_by_user_id: null,
      current_rating: 1180,
      status: "active",
      created_at: "2026-03-01T12:00:00Z",
    },
    {
      id: "player-zoe",
      display_name: "Zoe",
      claimed_by_user_id: null,
      current_rating: 1124,
      status: "reserved",
      created_at: "2026-03-01T12:00:00Z",
    },
  ];

  const sessions: SessionSummary[] = [
    {
      id: "session-active",
      title: "Friday Night Ladder",
      status: "active",
      created_at: "2026-03-19T19:00:00Z",
      completed_at: null,
      player_count: 3,
      total_matches: 3,
      resolved_matches: 1,
      current_round_number: 1,
      matches_per_round: 3,
      pending_match_count: 2,
      resolved_in_current_round: 1,
    },
    {
      id: "session-archive",
      title: "March Warmup",
      status: "completed",
      created_at: "2026-03-12T19:00:00Z",
      completed_at: "2026-03-12T21:00:00Z",
      player_count: 4,
      total_matches: 6,
      resolved_matches: 6,
      current_round_number: 1,
      matches_per_round: 6,
      pending_match_count: 0,
      resolved_in_current_round: 6,
    },
  ];

  const sessionPlayers = new Map<string, SessionPlayer[]>([
    [
      "session-active",
      [
        { player_id: "player-leo", display_name: "Leo", rating: 1288 },
        { player_id: "player-mia", display_name: "Mia", rating: 1241 },
        { player_id: "player-noah", display_name: "Noah", rating: 1180 },
      ],
    ],
    [
      "session-archive",
      [
        { player_id: "player-leo", display_name: "Leo", rating: 1288 },
        { player_id: "player-mia", display_name: "Mia", rating: 1241 },
        { player_id: "player-noah", display_name: "Noah", rating: 1180 },
        { player_id: "player-zoe", display_name: "Zoe", rating: 1124 },
      ],
    ],
  ]);

  const sessionMatches = new Map<string, SessionMatch[]>([
    [
      "session-active",
      [
        {
          id: "match-1",
          round_number: 1,
          sequence_number: 1,
          player1_id: "player-leo",
          player1_name: "Leo",
          player2_id: "player-mia",
          player2_name: "Mia",
          outcome: "player1_win",
          winner_player_id: "player-leo",
          completed_at: "2026-03-19T19:15:00Z",
          player1_rating_before: 1272,
          player1_rating_after: 1288,
          player2_rating_before: 1257,
          player2_rating_after: 1241,
        },
        {
          id: "match-2",
          round_number: 1,
          sequence_number: 2,
          player1_id: "player-leo",
          player1_name: "Leo",
          player2_id: "player-noah",
          player2_name: "Noah",
          outcome: null,
          winner_player_id: null,
          completed_at: null,
          player1_rating_before: null,
          player1_rating_after: null,
          player2_rating_before: null,
          player2_rating_after: null,
        },
        {
          id: "match-3",
          round_number: 1,
          sequence_number: 3,
          player1_id: "player-mia",
          player1_name: "Mia",
          player2_id: "player-noah",
          player2_name: "Noah",
          outcome: null,
          winner_player_id: null,
          completed_at: null,
          player1_rating_before: null,
          player1_rating_after: null,
          player2_rating_before: null,
          player2_rating_after: null,
        },
      ],
    ],
  ]);

  const claimRequests: ClaimRequest[] = profile.role === "admin"
    ? [
        {
          id: "claim-1",
          requester_user_id: "user-pending",
          requester_email: "pending@club.com",
          existing_player_id: "player-zoe",
          existing_player_name: "Zoe",
          proposed_player_name: null,
          status: "pending",
          created_at: "2026-03-19T18:00:00Z",
        },
      ]
    : [];

  const playerHistory = [
    {
      player_id: "player-leo",
      match_id: "match-1",
      session_id: "session-active",
      session_title: "Friday Night Ladder",
      completed_at: "2026-03-19T19:15:00Z",
      outcome: "player1_win",
      opponent_id: "player-mia",
      opponent_name: "Mia",
      rating_before: 1272,
      rating_after: 1288,
      rating_delta: 16,
    },
  ];

  const rankings = players
    .filter((player) => player.status === "active")
    .map((player, index) => ({
      player_id: player.id,
      display_name: player.display_name,
      claimed_by_user_id: player.claimed_by_user_id,
      current_rating: player.current_rating,
      wins_count: Math.max(0, 3 - index),
      losses_count: index,
      played_count: 3,
    }))
    .sort((left, right) => right.current_rating - left.current_rating);

  return { claimRequests, playerHistory, players, profile, rankings, sessionMatches, sessionPlayers, sessions };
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

async function installMockSession(page: Page, profile: Profile) {
  const session = {
    access_token: "token-member",
    token_type: "bearer",
    expires_at: 4_102_444_800,
    expires_in: 3_600,
    refresh_token: "refresh-token",
    user: {
      id: profile.id,
      email: profile.email,
      aud: "authenticated",
      app_metadata: { provider: "email", providers: ["email"] },
      user_metadata: {},
      created_at: "2026-03-01T12:00:00Z",
    },
  };

  await page.addInitScript(
    ({ key, value }) => {
      window.localStorage.setItem(key, JSON.stringify(value));
      window.localStorage.setItem(`${key}-user`, JSON.stringify(value.user));
    },
    { key: STORAGE_KEY, value: session }
  );
}

async function mockClubApi(page: Page, profile: Profile) {
  const state = makeClubState(profile);

  await page.route(`${SUPABASE_URL}/**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());

    if (request.method() === "OPTIONS") {
      await fulfillJson(route, {});
      return;
    }

    if (url.pathname === "/auth/v1/user") {
      await fulfillJson(route, {
        id: state.profile.id,
        email: state.profile.email,
      });
      return;
    }

    if (url.pathname === "/auth/v1/token") {
      await fulfillJson(route, {
        access_token: "token-member",
        token_type: "bearer",
        expires_in: 3600,
        expires_at: 4_102_444_800,
        refresh_token: "refresh-token",
        user: { id: state.profile.id, email: state.profile.email },
      });
      return;
    }

    if (url.pathname === "/rest/v1/profiles") {
      await fulfillJson(route, state.profile);
      return;
    }

    if (url.pathname === "/rest/v1/rankings") {
      await fulfillJson(route, state.rankings);
      return;
    }

    if (url.pathname === "/rest/v1/players") {
      const id = url.searchParams.get("id");
      if (id?.startsWith("eq.")) {
        const player = state.players.find((entry) => entry.id === id.slice(3));
        await fulfillJson(route, player ?? null);
        return;
      }

      let rows = [...state.players];
      if (url.searchParams.get("claimed_by_user_id") === "is.null") {
        rows = rows.filter((entry) => entry.claimed_by_user_id === null);
      }
      await fulfillJson(route, rows);
      return;
    }

    if (url.pathname === "/rest/v1/player_history") {
      const playerId = url.searchParams.get("player_id")?.slice(3) ?? "";
      await fulfillJson(route, state.playerHistory.filter((entry) => entry.player_id === playerId));
      return;
    }

    if (url.pathname === "/rest/v1/claim_requests_view") {
      const requesterUserId = url.searchParams.get("requester_user_id")?.slice(3);
      const status = url.searchParams.get("status")?.slice(3);
      let rows = [...state.claimRequests];
      if (requesterUserId) {
        rows = rows.filter((entry) => entry.requester_user_id === requesterUserId);
      }
      if (status) {
        rows = rows.filter((entry) => entry.status === status);
      }

      if (url.searchParams.get("limit") === "1") {
        await fulfillJson(route, rows[0] ?? null);
        return;
      }

      await fulfillJson(route, rows);
      return;
    }

    if (url.pathname === "/rest/v1/session_summaries_view") {
      const sessionId = url.searchParams.get("id")?.slice(3);
      if (sessionId) {
        await fulfillJson(route, state.sessions.find((entry) => entry.id === sessionId) ?? null);
        return;
      }
      await fulfillJson(route, state.sessions);
      return;
    }

    if (url.pathname === "/rest/v1/session_players_view") {
      const sessionId = url.searchParams.get("session_id")?.slice(3) ?? "";
      await fulfillJson(route, state.sessionPlayers.get(sessionId) ?? []);
      return;
    }

    if (url.pathname === "/rest/v1/session_matches_view") {
      const sessionId = url.searchParams.get("session_id")?.slice(3) ?? "";
      await fulfillJson(route, state.sessionMatches.get(sessionId) ?? []);
      return;
    }

    if (url.pathname === "/rest/v1/rpc/create_session") {
      const body = request.postDataJSON() as { p_player_ids: string[]; p_session_title: string };
      const nextSessionId = "session-new";
      const selectedPlayers = state.players.filter((player) => body.p_player_ids.includes(player.id));
      state.sessions.unshift({
        id: nextSessionId,
        title: body.p_session_title,
        status: "active",
        created_at: "2026-03-20T20:00:00Z",
        completed_at: null,
        player_count: selectedPlayers.length,
        total_matches: 1,
        resolved_matches: 0,
        current_round_number: 1,
        matches_per_round: 1,
        pending_match_count: 1,
        resolved_in_current_round: 0,
      });
      state.sessionPlayers.set(
        nextSessionId,
        selectedPlayers.map((player) => ({
          player_id: player.id,
          display_name: player.display_name,
          rating: player.current_rating,
        }))
      );
      state.sessionMatches.set(nextSessionId, [
        {
          id: "match-new-1",
          round_number: 1,
          sequence_number: 1,
          player1_id: selectedPlayers[0]?.id ?? "player-leo",
          player1_name: selectedPlayers[0]?.display_name ?? "Leo",
          player2_id: selectedPlayers[1]?.id ?? "player-mia",
          player2_name: selectedPlayers[1]?.display_name ?? "Mia",
          outcome: null,
          winner_player_id: null,
          completed_at: null,
          player1_rating_before: null,
          player1_rating_after: null,
          player2_rating_before: null,
          player2_rating_after: null,
        },
      ]);
      await fulfillJson(route, { session_id: nextSessionId });
      return;
    }

    if (url.pathname === "/rest/v1/rpc/record_match_result") {
      const body = request.postDataJSON() as {
        p_match_id: string;
        p_outcome: "player1_win" | "player2_win" | "void";
        p_winner_player_id: string | null;
      };
      let sessionIdForMatch: string | null = null;
      for (const [sessionId, rows] of state.sessionMatches) {
        if (rows.some((entry) => entry.id === body.p_match_id)) {
          sessionIdForMatch = sessionId;
          break;
        }
      }
      const matches = sessionIdForMatch ? (state.sessionMatches.get(sessionIdForMatch) ?? []) : [];
      const match = matches.find((entry) => entry.id === body.p_match_id);
      if (match) {
        match.outcome = body.p_outcome;
        match.winner_player_id = body.p_winner_player_id;
        match.completed_at = "2026-03-20T20:05:00Z";
        match.player1_rating_before = 1288;
        match.player1_rating_after = body.p_outcome === "player1_win" ? 1302 : 1272;
        match.player2_rating_before = 1180;
        match.player2_rating_after = body.p_outcome === "player2_win" ? 1196 : 1164;
      }
      if (sessionIdForMatch) {
        syncSessionSummaryFromMatches(state.sessions, state.sessionMatches, sessionIdForMatch);
        maybeAdvanceRoundMock(state.sessionMatches, sessionIdForMatch);
        syncSessionSummaryFromMatches(state.sessions, state.sessionMatches, sessionIdForMatch);
      }
      await fulfillJson(route, { ok: true });
      return;
    }

    if (url.pathname === "/rest/v1/rpc/complete_session") {
      const body = request.postDataJSON() as { p_session_id: string };
      const entry = state.sessions.find((s) => s.id === body.p_session_id);
      if (entry) {
        entry.status = "completed";
        entry.completed_at = "2026-03-20T22:00:00Z";
      }
      await fulfillJson(route, { session_id: body.p_session_id, status: "completed" });
      return;
    }

    if (url.pathname === "/rest/v1/rpc/submit_claim_request") {
      state.claimRequests.push({
        id: "claim-new",
        requester_user_id: state.profile.id,
        requester_email: state.profile.email,
        existing_player_id: null,
        existing_player_name: null,
        proposed_player_name: "Harper",
        status: "pending",
        created_at: "2026-03-20T20:10:00Z",
      });
      await fulfillJson(route, { ok: true });
      return;
    }

    if (url.pathname === "/rest/v1/rpc/approve_claim_request") {
      state.claimRequests.splice(0, 1);
      await fulfillJson(route, { ok: true });
      return;
    }

    await route.abort();
  });
}

test("redirects signed-out users to the sign-in screen", async ({ page }) => {
  await page.goto("/sessions");
  await expect(page.getByText("Club ladder, weekly sessions, one shared record.")).toBeVisible();
  await expect(page.getByText("Create Account", { exact: true })).toBeVisible();
});

test("member can create a session from the sessions tab", async ({ page }) => {
  const profile: Profile = {
    id: "user-member",
    email: "member@club.com",
    role: "member",
    status: "approved",
    claimed_player_id: "player-leo",
    created_at: "2026-03-01T12:00:00Z",
    approved_at: "2026-03-02T12:00:00Z",
  };
  await installMockSession(page, profile);
  await mockClubApi(page, profile);

  await page.goto("/sessions");
  await page.getByText("New session", { exact: true }).click();
  await expect(page.getByText("Create session")).toBeVisible();
  await expect(page.getByText("Enter a session title.")).toBeVisible();

  await page.getByPlaceholder("Friday Night Ladder").fill("Wednesday Ladder");
  await page.getByText("Leo", { exact: true }).click();
  await page.getByText("Mia", { exact: true }).click();
  await page.getByText("Noah", { exact: true }).click();

  await expect(page.getByText("Ready to create the session.")).toBeVisible();
  await page.getByText("Create", { exact: true }).click();

  await page.waitForURL("**/sessions/session-new");
  await expect(page.getByText("Wednesday Ladder", { exact: true }).last()).toBeVisible();
});

test("member can browse rankings and open a player history page", async ({ page }) => {
  const profile: Profile = {
    id: "user-member",
    email: "member@club.com",
    role: "member",
    status: "approved",
    claimed_player_id: "player-leo",
    created_at: "2026-03-01T12:00:00Z",
    approved_at: "2026-03-02T12:00:00Z",
  };
  await installMockSession(page, profile);
  await mockClubApi(page, profile);

  await page.goto("/rankings");
  await expect(page.getByText("Global Ladder")).toBeVisible();
  await page.getByText("Leo", { exact: true }).first().click();
  await page.waitForURL("**/players/player-leo");
  await expect(page.getByText("Battle history")).toBeVisible();
  await expect(page.getByText("vs Mia")).toBeVisible();
});

test("pending viewer can submit a player claim request", async ({ page }) => {
  const profile: Profile = {
    id: "user-pending",
    email: "pending@club.com",
    role: "member",
    status: "pending",
    claimed_player_id: null,
    created_at: "2026-03-01T12:00:00Z",
    approved_at: null,
  };
  await installMockSession(page, profile);
  await mockClubApi(page, profile);

  let dialogMessage = "";
  page.on("dialog", async (dialog) => {
    dialogMessage = dialog.message();
    await dialog.accept();
  });

  await page.goto("/players");
  await page.getByText("Open request form").click();
  await page.getByPlaceholder("Player name").fill("Harper");
  await page.getByText("Submit request").click();

  await expect.poll(() => dialogMessage).toContain("Request submitted");
});

test("admin can review and approve a pending claim request", async ({ page }) => {
  const profile: Profile = {
    id: "user-admin",
    email: "admin@club.com",
    role: "admin",
    status: "approved",
    claimed_player_id: "player-leo",
    created_at: "2026-03-01T12:00:00Z",
    approved_at: "2026-03-02T12:00:00Z",
  };
  await installMockSession(page, profile);
  await mockClubApi(page, profile);

  await page.goto("/players");
  await page.getByText("Review", { exact: true }).click();
  await page.waitForURL("**/admin/requests");
  await expect(page.getByText("pending@club.com")).toBeVisible();
  await page.getByText("Approve", { exact: true }).click();
  await expect(page.getByText("No pending requests.")).toBeVisible();
});

test("approved member can record a match result", async ({ page }) => {
  const profile: Profile = {
    id: "user-member",
    email: "member@club.com",
    role: "member",
    status: "approved",
    claimed_player_id: "player-leo",
    created_at: "2026-03-01T12:00:00Z",
    approved_at: "2026-03-02T12:00:00Z",
  };
  await installMockSession(page, profile);
  await mockClubApi(page, profile);

  await page.goto("/sessions/session-active");
  await expect(page.getByText("Friday Night Ladder")).toBeVisible();
  await page.getByText("Leo won").nth(0).click();
  await expect(page.getByText("Leo won").first()).toBeVisible();
});
