/*
CALLING SPEC:
  import {
    createPlayer,
    listPlayers,
    getPlayer,
    getPlayerHistory,
  } from "@/features/players/player-service";

Supabase reads:
  - players
  - player_history

Supabase writes:
  - rpc("create_player")
*/

import { fetchWithCache } from "@/lib/cache";
import { supabase } from "@/lib/supabase";
import type { PlayerHistoryRow, PlayerRow } from "@/features/shared/types";

export async function listPlayers() {
  return fetchWithCache({
    key: "players",
    fetcher: async () => {
      const { data, error } = await supabase
        .from("players")
        .select("id, display_name, current_rating, status, created_at")
        .order("current_rating", { ascending: false })
        .order("display_name", { ascending: true });

      if (error) {
        throw error;
      }

      return (data ?? []).map((row) => ({
        id: row.id,
        display_name: row.display_name,
        rating: Number(row.current_rating),
        status: row.status,
        created_at: row.created_at,
      })) as PlayerRow[];
    },
  });
}

export async function getPlayer(playerId: string) {
  const { data, error } = await supabase
    .from("players")
    .select("id, display_name, current_rating, status, created_at")
    .eq("id", playerId)
    .single();

  if (error) {
    throw error;
  }

  return {
    id: data.id,
    display_name: data.display_name,
    rating: Number(data.current_rating),
    status: data.status,
    created_at: data.created_at,
  } as PlayerRow;
}

export async function getPlayerHistory(playerId: string) {
  return fetchWithCache({
    key: `player-history:${playerId}`,
    fetcher: async () => {
      const { data, error } = await supabase
        .from("player_history")
        .select(
          "encounter_id, session_id, session_title, completed_at, outcome, result_label, opponent_id, opponent_name, target_wins, max_games, rating_before, rating_after, rating_delta"
        )
        .eq("player_id", playerId)
        .order("completed_at", { ascending: false, nullsFirst: false });

      if (error) {
        throw error;
      }

      return (data ?? []) as PlayerHistoryRow[];
    },
  });
}

export async function createPlayer(displayName: string) {
  const { error } = await supabase.rpc("create_player", {
    p_display_name: displayName.trim(),
  });

  if (error) {
    throw error;
  }
}
