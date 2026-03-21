/*
CALLING SPEC:
  import type { ProfileRow, RankingRow, SessionDetail } from "@/features/shared/types";

Shared contracts:
  - Mirror the Supabase tables/views consumed by the Expo client.
  - Keep UI modules decoupled from ad-hoc anonymous objects.
*/

export type ProfileRole = "member" | "admin";
export type SessionStatus = "active" | "completed" | "cancelled";
export type EncounterOutcome = "player1_win" | "player2_win" | "void";
export type SessionRosterPlayerStatus = "present" | "paused";

export type SessionEncounterGameRow = {
  game_number: number;
  winner_player_id: string | null;
  completed_at: string | null;
};

export type ProfileRow = {
  id: string;
  email: string;
  display_name: string;
  role: ProfileRole;
  created_at: string;
};

export type RankingRow = {
  player_id: string;
  display_name: string;
  rating: number;
  wins: number;
  losses: number;
  played: number;
};

export type PlayerRow = {
  id: string;
  display_name: string;
  rating: number;
  status: "reserved" | "active" | "rejected" | "archived";
  created_at: string;
};

export type PlayerHistoryRow = {
  encounter_id: string;
  session_id: string;
  session_title: string;
  completed_at: string | null;
  outcome: EncounterOutcome;
  result_label: "win" | "loss" | "void";
  opponent_id: string;
  opponent_name: string;
  target_wins: number;
  max_games: number;
  rating_before: number | null;
  rating_after: number | null;
  rating_delta: number | null;
};

export type SessionSummaryRow = {
  id: string;
  title: string;
  status: SessionStatus;
  created_at: string;
  completed_at: string | null;
  table_count: number;
  default_target_wins: number;
  default_max_games: number;
  elo_aware_scheduling: boolean;
  player_count: number;
  active_table_count: number;
  open_table_count: number;
  completed_encounter_count: number;
};

export type SessionRosterPlayerRow = {
  player_id: string;
  seed_order: number;
  display_name: string;
  rating: number;
  status: SessionRosterPlayerStatus;
  wait_started_at: string;
};

export type SessionTableRow = {
  session_id: string;
  table_number: number;
  table_name: string;
  encounter_id: string | null;
  pairing_id: string | null;
  encounter_number: number | null;
  player1_id: string | null;
  player1_name: string | null;
  player2_id: string | null;
  player2_name: string | null;
  target_wins: number | null;
  max_games: number | null;
  started_at: string | null;
  started_by_user_id: string | null;
  is_active: boolean;
  games: SessionEncounterGameRow[];
  player1_game_wins: number;
  player2_game_wins: number;
};

export type SessionSuggestionRow = {
  pairing_id: string;
  player1_id: string;
  player1_name: string;
  player2_id: string;
  player2_name: string;
  completed_count: number;
  last_completed_at: string | null;
  player1_last_active_at: string | null;
  player2_last_active_at: string | null;
  suggestion_rank: number;
};

export type SessionTableSuggestionRow = {
  table_number: number;
  option_rank: number;
  pairing_id: string;
  player1_id: string;
  player1_name: string;
  player2_id: string;
  player2_name: string;
  completed_count: number;
  last_completed_at: string | null;
  player1_last_active_at: string | null;
  player2_last_active_at: string | null;
};

export type SessionEncounterRow = {
  id: string;
  session_id: string;
  pairing_id: string;
  encounter_number: number;
  table_number: number;
  player1_id: string;
  player1_name: string;
  player2_id: string;
  player2_name: string;
  target_wins: number;
  max_games: number;
  outcome: EncounterOutcome;
  winner_player_id: string | null;
  started_at: string;
  completed_at: string;
  recorded_by_user_id: string | null;
  player1_rating_before: number | null;
  player1_rating_after: number | null;
  player2_rating_before: number | null;
  player2_rating_after: number | null;
  games: SessionEncounterGameRow[];
  player1_game_wins: number;
  player2_game_wins: number;
};

export type SessionDetail = {
  session: SessionSummaryRow;
  players: SessionRosterPlayerRow[];
  tables: SessionTableRow[];
  suggestions: SessionSuggestionRow[];
  tableSuggestions: SessionTableSuggestionRow[];
  completedEncounters: SessionEncounterRow[];
};
