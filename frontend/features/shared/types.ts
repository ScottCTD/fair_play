/*
CALLING SPEC:
  import type { ProfileRow, RankingRow, SessionDetail } from "@/features/shared/types";

Shared contracts:
  - Mirror the Supabase tables/views consumed by the Expo client.
  - Keep UI modules decoupled from ad-hoc anonymous objects.
*/

export type ProfileRole = "member" | "admin";
export type ProfileStatus = "pending" | "approved" | "blocked";
export type ClaimRequestStatus = "pending" | "approved" | "rejected";
export type SessionStatus = "active" | "completed" | "cancelled";
export type MatchOutcome = "player1_win" | "player2_win" | "void";

export type ProfileRow = {
  id: string;
  email: string;
  role: ProfileRole;
  status: ProfileStatus;
  claimed_player_id: string | null;
  created_at: string;
  approved_at: string | null;
};

export type RankingRow = {
  player_id: string;
  display_name: string;
  claimed_by_user_id: string | null;
  rating: number;
  wins: number;
  losses: number;
  played: number;
};

export type PlayerRow = {
  id: string;
  display_name: string;
  claimed_by_user_id: string | null;
  rating: number;
  status: "reserved" | "active" | "rejected" | "archived";
  created_at: string;
};

export type PlayerHistoryRow = {
  match_id: string;
  session_id: string;
  session_title: string;
  completed_at: string | null;
  outcome: MatchOutcome;
  opponent_id: string;
  opponent_name: string;
  rating_before: number | null;
  rating_after: number | null;
  rating_delta: number | null;
};

export type ClaimRequestRow = {
  id: string;
  requester_user_id: string;
  requester_email: string;
  existing_player_id: string | null;
  existing_player_name: string | null;
  proposed_player_name: string | null;
  status: ClaimRequestStatus;
  created_at: string;
};

export type SessionSummaryRow = {
  id: string;
  title: string;
  status: SessionStatus;
  created_at: string;
  completed_at: string | null;
  player_count: number;
  total_matches: number;
  resolved_matches: number;
  current_round_number: number;
  matches_per_round: number;
  pending_match_count: number;
  resolved_in_current_round: number;
};

export type SessionPlayerRow = {
  player_id: string;
  display_name: string;
  rating: number;
};

export type SessionMatchRow = {
  id: string;
  round_number: number;
  sequence_number: number;
  player1_id: string;
  player1_name: string;
  player2_id: string;
  player2_name: string;
  outcome: MatchOutcome | null;
  winner_player_id: string | null;
  completed_at: string | null;
  player1_rating_before: number | null;
  player1_rating_after: number | null;
  player2_rating_before: number | null;
  player2_rating_after: number | null;
};

export type SessionDetail = {
  session: SessionSummaryRow;
  players: SessionPlayerRow[];
  matches: SessionMatchRow[];
};
