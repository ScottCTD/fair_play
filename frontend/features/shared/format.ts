/*
CALLING SPEC:
  import {
    formatEncounterOutcome,
    formatEncounterResultStatus,
    formatSeriesFormat,
    formatRelativeDate,
  } from "@/features/shared/format";

Formatting helpers:
  - Convert raw Supabase values into compact UI strings.
  - Pure functions with no side effects.
*/

import type { EncounterOutcome } from "@/features/shared/types";

type EncounterResultNames = {
  outcome: EncounterOutcome | null;
  player1_game_wins?: number;
  winner_player_id: string | null;
  player1_id: string;
  player1_name: string;
  player2_game_wins?: number;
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

export function formatSeriesFormat(targetWins: number | null, maxGames: number | null) {
  if (!targetWins || !maxGames) {
    return "Format unset";
  }

  if (targetWins === 1 && maxGames === 1) {
    return "BO1";
  }

  if (maxGames === targetWins * 2 - 1) {
    return `BO${maxGames}`;
  }

  return `${targetWins} wins / ${maxGames} max`;
}

export function formatEncounterOutcome(outcome: EncounterOutcome | null) {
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

/** Resolved encounter header: winner display name, not player1_win / player2_win. */
export function formatEncounterResultStatus(encounter: EncounterResultNames) {
  if (!encounter.outcome) {
    return "Pending";
  }
  if (encounter.outcome === "void") {
    return "Void";
  }
  if (encounter.winner_player_id === encounter.player1_id) {
    return `${encounter.player1_name} won`;
  }
  if (encounter.winner_player_id === encounter.player2_id) {
    return `${encounter.player2_name} won`;
  }
  if (encounter.outcome === "player1_win") {
    return `${encounter.player1_name} won`;
  }
  if (encounter.outcome === "player2_win") {
    return `${encounter.player2_name} won`;
  }
  return "Pending";
}

export function formatEncounterScoreline(player1GameWins: number, player2GameWins: number) {
  return `${player1GameWins}-${player2GameWins}`;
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
