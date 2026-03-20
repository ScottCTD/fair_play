/*
CALLING SPEC:
  import {
    createPlayer,
    listPlayers,
    listClaimablePlayers,
    getPlayerHistory,
    getMyClaimRequest,
    submitClaimRequest,
    listPendingClaimRequests,
    approveClaimRequest,
    rejectClaimRequest
  } from "@/features/players/player-service";

Supabase reads:
  - players
  - player_history
  - claim_requests_view

Supabase writes:
  - rpc("submit_claim_request")
  - rpc("create_player")
  - rpc("approve_claim_request")
  - rpc("reject_claim_request")
*/

import { fetchWithCache } from "@/lib/cache";
import { supabase } from "@/lib/supabase";
import type {
  ClaimRequestRow,
  PlayerHistoryRow,
  PlayerRow,
} from "@/features/shared/types";

export async function listPlayers() {
  return fetchWithCache({
    key: "players",
    fetcher: async () => {
      const { data, error } = await supabase
        .from("players")
        .select("id, display_name, claimed_by_user_id, current_rating, status, created_at")
        .order("current_rating", { ascending: false })
        .order("display_name", { ascending: true });

      if (error) {
        throw error;
      }

      return (data ?? []).map((row) => ({
        id: row.id,
        display_name: row.display_name,
        claimed_by_user_id: row.claimed_by_user_id,
        rating: Number(row.current_rating),
        status: row.status,
        created_at: row.created_at,
      })) as PlayerRow[];
    },
  });
}

export async function listClaimablePlayers() {
  const { data, error } = await supabase
    .from("players")
    .select("id, display_name, claimed_by_user_id, current_rating, status, created_at")
    .is("claimed_by_user_id", null)
    .in("status", ["reserved", "active"])
    .order("display_name", { ascending: true });

  if (error) {
    throw error;
  }

  return (data ?? []).map((row) => ({
    id: row.id,
    display_name: row.display_name,
    claimed_by_user_id: row.claimed_by_user_id,
    rating: Number(row.current_rating),
    status: row.status,
    created_at: row.created_at,
  })) as PlayerRow[];
}

export async function getPlayer(playerId: string) {
  const { data, error } = await supabase
    .from("players")
    .select("id, display_name, claimed_by_user_id, current_rating, status, created_at")
    .eq("id", playerId)
    .single();

  if (error) {
    throw error;
  }

  return {
    id: data.id,
    display_name: data.display_name,
    claimed_by_user_id: data.claimed_by_user_id,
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
          "match_id, session_id, session_title, completed_at, outcome, opponent_id, opponent_name, rating_before, rating_after, rating_delta"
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

export async function getMyClaimRequest(userId: string) {
  const { data, error } = await supabase
    .from("claim_requests_view")
    .select(
      "id, requester_user_id, requester_email, existing_player_id, existing_player_name, proposed_player_name, status, created_at"
    )
    .eq("requester_user_id", userId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return (data ?? null) as ClaimRequestRow | null;
}

export async function submitClaimRequest({
  existingPlayerId,
  proposedPlayerName,
}: {
  existingPlayerId?: string;
  proposedPlayerName?: string;
}) {
  const { error } = await supabase.rpc("submit_claim_request", {
    existing_player_id: existingPlayerId ?? null,
    proposed_player_name: proposedPlayerName?.trim() || null,
  });

  if (error) {
    throw error;
  }
}

export async function createPlayer(displayName: string) {
  const { error } = await supabase.rpc("create_player", {
    p_display_name: displayName.trim(),
  });

  if (error) {
    throw error;
  }
}

export async function listPendingClaimRequests() {
  const { data, error } = await supabase
    .from("claim_requests_view")
    .select(
      "id, requester_user_id, requester_email, existing_player_id, existing_player_name, proposed_player_name, status, created_at"
    )
    .eq("status", "pending")
    .order("created_at", { ascending: true });

  if (error) {
    throw error;
  }

  return (data ?? []) as ClaimRequestRow[];
}

export async function approveClaimRequest(requestId: string) {
  const { error } = await supabase.rpc("approve_claim_request", {
    request_id: requestId,
  });

  if (error) {
    throw error;
  }
}

export async function rejectClaimRequest(requestId: string) {
  const { error } = await supabase.rpc("reject_claim_request", {
    request_id: requestId,
  });

  if (error) {
    throw error;
  }
}
