/*
CALLING SPEC:
  import {
    listSessions,
    getSessionDetail,
    createSession,
    recordMatchResult
  } from "@/features/sessions/session-service";

Supabase reads:
  - session_summaries_view
  - session_players_view
  - session_matches_view

Supabase writes:
  - rpc("create_session")
  - rpc("record_match_result")
  - rpc("complete_session")
*/

import { fetchWithCache } from "@/lib/cache";
import { supabase } from "@/lib/supabase";
import type {
  MatchOutcome,
  SessionDetail,
  SessionMatchRow,
  SessionPlayerRow,
  SessionSummaryRow,
} from "@/features/shared/types";

export async function listSessions() {
  return fetchWithCache({
    key: "sessions",
    fetcher: async () => {
      const { data, error } = await supabase
        .from("session_summaries_view")
        .select(
          "id, title, status, created_at, completed_at, player_count, total_matches, resolved_matches, current_round_number, matches_per_round, pending_match_count, resolved_in_current_round"
        )
        .order("created_at", { ascending: false });

      if (error) {
        throw error;
      }

      return (data ?? []) as SessionSummaryRow[];
    },
  });
}

export async function getSessionDetail(sessionId: string): Promise<SessionDetail> {
  const [sessionResult, playersResult, matchesResult] = await Promise.all([
    supabase
      .from("session_summaries_view")
      .select(
        "id, title, status, created_at, completed_at, player_count, total_matches, resolved_matches, current_round_number, matches_per_round, pending_match_count, resolved_in_current_round"
      )
      .eq("id", sessionId)
      .single(),
    supabase
      .from("session_players_view")
      .select("player_id, display_name, rating")
      .eq("session_id", sessionId)
      .order("display_name", { ascending: true }),
    supabase
      .from("session_matches_view")
      .select(
        "id, round_number, sequence_number, player1_id, player1_name, player2_id, player2_name, outcome, winner_player_id, completed_at, player1_rating_before, player1_rating_after, player2_rating_before, player2_rating_after"
      )
      .eq("session_id", sessionId)
      .order("sequence_number", { ascending: true }),
  ]);

  if (sessionResult.error) {
    throw sessionResult.error;
  }
  if (playersResult.error) {
    throw playersResult.error;
  }
  if (matchesResult.error) {
    throw matchesResult.error;
  }

  return {
    session: sessionResult.data as SessionSummaryRow,
    players: (playersResult.data ?? []) as SessionPlayerRow[],
    matches: (matchesResult.data ?? []) as SessionMatchRow[],
  };
}

export async function createSession({
  title,
  playerIds,
}: {
  title: string;
  playerIds: string[];
}) {
  const { data, error } = await supabase.rpc("create_session", {
    p_session_title: title.trim(),
    p_player_ids: playerIds,
  });

  if (error) {
    throw error;
  }

  const payload = data as unknown;
  if (
    payload !== null &&
    typeof payload === "object" &&
    "session_id" in payload &&
    typeof (payload as { session_id: unknown }).session_id === "string"
  ) {
    return (payload as { session_id: string }).session_id;
  }

  throw new Error("create_session did not return a session_id");
}

export async function recordMatchResult({
  matchId,
  outcome,
  winnerPlayerId,
}: {
  matchId: string;
  outcome: MatchOutcome;
  winnerPlayerId?: string | null;
}) {
  const { error } = await supabase.rpc("record_match_result", {
    p_match_id: matchId,
    p_outcome: outcome,
    p_winner_player_id: winnerPlayerId ?? null,
  });

  if (error) {
    throw error;
  }
}

export async function completeSession(sessionId: string) {
  const { error } = await supabase.rpc("complete_session", {
    p_session_id: sessionId,
  });

  if (error) {
    throw error;
  }
}
