/*
CALLING SPEC:
  import {
    listSessions,
    getSessionDetail,
    createSession,
    addSessionPlayer,
    startSessionEncounter,
    recordSessionEncounter,
    correctSessionEncounter,
    completeSession,
    setSessionPlayerStatus,
  } from "@/features/sessions/session-service";

Supabase reads:
  - session_summaries_view
  - session_players_view
  - session_tables_view
  - session_completed_encounters_view
  - rpc("list_session_suggestions")

Supabase writes:
  - rpc("create_session")
  - rpc("add_session_player")
  - rpc("set_session_player_status")
  - rpc("start_session_encounter")
  - rpc("record_session_encounter")
  - rpc("correct_session_encounter")
  - rpc("complete_session")
  - rpc("reset_session_history")
*/

import { fetchWithCache } from "@/lib/cache";
import { supabase } from "@/lib/supabase";
import type {
  EncounterOutcome,
  SessionDetail,
  SessionEncounterRow,
  SessionRosterPlayerRow,
  SessionRosterPlayerStatus,
  SessionSuggestionRow,
  SessionSummaryRow,
  SessionTableSuggestionRow,
  SessionTableRow,
} from "@/features/shared/types";

export async function listSessions() {
  return fetchWithCache({
    key: "sessions",
    fetcher: async () => {
      const { data, error } = await supabase
        .from("session_summaries_view")
        .select(
          "id, title, status, created_at, completed_at, table_count, default_target_wins, default_max_games, elo_aware_scheduling, player_count, active_table_count, open_table_count, completed_encounter_count"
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
  const [sessionResult, playersResult, tablesResult, completedResult, suggestionsResult, tableSuggestionsResult] = await Promise.all([
    supabase
      .from("session_summaries_view")
      .select(
        "id, title, status, created_at, completed_at, table_count, default_target_wins, default_max_games, elo_aware_scheduling, player_count, active_table_count, open_table_count, completed_encounter_count"
      )
      .eq("id", sessionId)
      .single(),
    supabase
      .from("session_players_view")
      .select("player_id, seed_order, display_name, rating, status, wait_started_at")
      .eq("session_id", sessionId)
      .order("seed_order", { ascending: true }),
    supabase
      .from("session_tables_view")
      .select(
        "session_id, table_number, table_name, encounter_id, pairing_id, encounter_number, player1_id, player1_name, player2_id, player2_name, target_wins, max_games, started_at, started_by_user_id, is_active"
      )
      .eq("session_id", sessionId)
      .order("table_number", { ascending: true }),
    supabase
      .from("session_completed_encounters_view")
      .select(
        "id, session_id, pairing_id, encounter_number, table_number, player1_id, player1_name, player2_id, player2_name, target_wins, max_games, outcome, winner_player_id, started_at, completed_at, recorded_by_user_id, player1_rating_before, player1_rating_after, player2_rating_before, player2_rating_after"
      )
      .eq("session_id", sessionId)
      .order("completed_at", { ascending: false }),
    supabase.rpc("list_session_suggestions", {
      p_session_id: sessionId,
    }),
    supabase.rpc("list_session_table_suggestions", {
      p_session_id: sessionId,
    }),
  ]);

  if (sessionResult.error) {
    throw sessionResult.error;
  }
  if (playersResult.error) {
    throw playersResult.error;
  }
  if (tablesResult.error) {
    throw tablesResult.error;
  }
  if (completedResult.error) {
    throw completedResult.error;
  }
  if (suggestionsResult.error) {
    throw suggestionsResult.error;
  }
  if (tableSuggestionsResult.error) {
    throw tableSuggestionsResult.error;
  }

  return {
    session: sessionResult.data as SessionSummaryRow,
    players: (playersResult.data ?? []) as SessionRosterPlayerRow[],
    tables: (tablesResult.data ?? []) as SessionTableRow[],
    suggestions: (suggestionsResult.data ?? []) as SessionSuggestionRow[],
    tableSuggestions: (tableSuggestionsResult.data ?? []) as SessionTableSuggestionRow[],
    completedEncounters: (completedResult.data ?? []) as SessionEncounterRow[],
  };
}

export async function createSession({
  defaultMaxGames,
  defaultTargetWins,
  eloAwareScheduling,
  tableCount,
  title,
  playerIds,
}: {
  defaultMaxGames: number;
  defaultTargetWins: number;
  eloAwareScheduling: boolean;
  tableCount: number;
  title: string;
  playerIds: string[];
}) {
  const { data, error } = await supabase.rpc("create_session", {
    p_session_title: title.trim(),
    p_player_ids: playerIds,
    p_table_count: tableCount,
    p_default_target_wins: defaultTargetWins,
    p_default_max_games: defaultMaxGames,
    p_elo_aware_scheduling: eloAwareScheduling,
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

export async function startSessionEncounter({
  maxGames,
  pairingId,
  sessionId,
  tableNumber,
  targetWins,
}: {
  maxGames?: number;
  pairingId?: string | null;
  sessionId: string;
  tableNumber: number;
  targetWins?: number;
}) {
  const { error } = await supabase.rpc("start_session_encounter", {
    p_session_id: sessionId,
    p_table_number: tableNumber,
    p_pairing_id: pairingId ?? null,
    p_target_wins: targetWins ?? null,
    p_max_games: maxGames ?? null,
  });

  if (error) {
    throw error;
  }
}

export async function addSessionPlayer({
  playerId,
  sessionId,
}: {
  playerId: string;
  sessionId: string;
}) {
  const { error } = await supabase.rpc("add_session_player", {
    p_player_id: playerId,
    p_session_id: sessionId,
  });

  if (error) {
    throw error;
  }
}

export async function setSessionPlayerStatus({
  playerId,
  sessionId,
  status,
}: {
  playerId: string;
  sessionId: string;
  status: SessionRosterPlayerStatus;
}) {
  const { error } = await supabase.rpc("set_session_player_status", {
    p_player_id: playerId,
    p_session_id: sessionId,
    p_status: status,
  });

  if (error) {
    throw error;
  }
}

export async function setSessionEloAwareScheduling({
  enabled,
  sessionId,
}: {
  enabled: boolean;
  sessionId: string;
}) {
  const { error } = await supabase.rpc("set_session_elo_aware_scheduling", {
    p_enabled: enabled,
    p_session_id: sessionId,
  });

  if (error) {
    throw error;
  }
}

export async function renameSessionTable({
  sessionId,
  tableName,
  tableNumber,
}: {
  sessionId: string;
  tableName?: string;
  tableNumber: number;
}) {
  const { error } = await supabase.rpc("rename_session_table", {
    p_session_id: sessionId,
    p_table_number: tableNumber,
    p_table_name: tableName?.trim() || null,
  });

  if (error) {
    throw error;
  }
}

export async function recordSessionEncounter({
  encounterId,
  maxGames,
  outcome,
  targetWins,
  winnerPlayerId,
}: {
  encounterId: string;
  maxGames?: number;
  outcome: EncounterOutcome;
  targetWins?: number;
  winnerPlayerId?: string | null;
}) {
  const { error } = await supabase.rpc("record_session_encounter", {
    p_encounter_id: encounterId,
    p_outcome: outcome,
    p_winner_player_id: winnerPlayerId ?? null,
    p_target_wins: targetWins ?? null,
    p_max_games: maxGames ?? null,
  });

  if (error) {
    throw error;
  }
}

export async function correctSessionEncounter({
  encounterId,
  maxGames,
  outcome,
  reason,
  targetWins,
  winnerPlayerId,
}: {
  encounterId: string;
  maxGames?: number;
  outcome: EncounterOutcome;
  reason?: string;
  targetWins?: number;
  winnerPlayerId?: string | null;
}) {
  const { error } = await supabase.rpc("correct_session_encounter", {
    p_encounter_id: encounterId,
    p_outcome: outcome,
    p_winner_player_id: winnerPlayerId ?? null,
    p_reason: reason?.trim() || null,
    p_target_wins: targetWins ?? null,
    p_max_games: maxGames ?? null,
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

export async function resetSessionHistory() {
  const { error } = await supabase.rpc("reset_session_history");

  if (error) {
    throw error;
  }
}
