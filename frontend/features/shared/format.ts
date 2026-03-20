/*
CALLING SPEC:
  import {
    formatMatchOutcome,
    formatMatchResultStatus,
    formatRelativeDate,
  } from "@/features/shared/format";

Formatting helpers:
  - Convert raw Supabase values into compact UI strings.
  - Pure functions with no side effects.
*/

import type { MatchOutcome } from "@/features/shared/types";

type MatchResultNames = {
  outcome: MatchOutcome | null;
  winner_player_id: string | null;
  player1_id: string;
  player1_name: string;
  player2_id: string;
  player2_name: string;
};

export function formatRelativeDate(value: string | null) {
  if (!value) {
    return "Pending";
  }

  const date = new Date(value);
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatMatchOutcome(outcome: MatchOutcome | null) {
  if (outcome === "player1_win") {
    return "Player 1 won";
  }
  if (outcome === "player2_win") {
    return "Player 2 won";
  }
  if (outcome === "void") {
    return "Void";
  }
  return "Pending";
}

/** Resolved match header: winner display name, not player1_win / player2_win. */
export function formatMatchResultStatus(match: MatchResultNames) {
  if (!match.outcome) {
    return "Pending";
  }
  if (match.outcome === "void") {
    return "Void";
  }
  if (match.winner_player_id === match.player1_id) {
    return `${match.player1_name} won`;
  }
  if (match.winner_player_id === match.player2_id) {
    return `${match.player2_name} won`;
  }
  if (match.outcome === "player1_win") {
    return `${match.player1_name} won`;
  }
  if (match.outcome === "player2_win") {
    return `${match.player2_name} won`;
  }
  return "Pending";
}

export function formatRatingDelta(value: number | null) {
  if (value === null) {
    return "0";
  }
  const rounded = Number.parseFloat(value.toFixed(2));
  if (rounded === 0) {
    return "0";
  }
  const abs = Math.abs(rounded).toFixed(2);
  return rounded > 0 ? `+${abs}` : `-${abs}`;
}
