/*
CALLING SPEC:
  import {
    buildEncounterGameSlots,
    deriveEncounterSeriesState,
    parseSessionEncounterGames,
    setEncounterGameWinner,
    serializeEncounterGames,
  } from "@/features/sessions/encounter-games";

Pure helpers:
  - Normalize Supabase JSON game payloads into typed rows.
  - Expand sparse recorded games into fixed BO1/3/5 slots for the UI.
  - Derive scorelines and series completion from per-game winners.
  - Update one slot while keeping the series contiguous and trimmed after clinch.
*/

import type { SessionEncounterGameRow } from "@/features/shared/types";

function normalizeWinnerId(value: unknown) {
  return typeof value === "string" && value.length > 0 ? value : null;
}

export function parseSessionEncounterGames(value: unknown): SessionEncounterGameRow[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((entry) => {
      if (!entry || typeof entry !== "object") {
        return null;
      }

      const row = entry as Record<string, unknown>;
      const gameNumber = typeof row.game_number === "number" ? row.game_number : Number(row.game_number);
      if (!Number.isInteger(gameNumber) || gameNumber < 1) {
        return null;
      }

      return {
        game_number: gameNumber,
        winner_player_id: normalizeWinnerId(row.winner_player_id),
        completed_at: typeof row.completed_at === "string" ? row.completed_at : null,
      } satisfies SessionEncounterGameRow;
    })
    .filter((row): row is SessionEncounterGameRow => row !== null)
    .sort((left, right) => left.game_number - right.game_number);
}

export function buildEncounterGameSlots({
  games,
  maxGames,
}: {
  games: SessionEncounterGameRow[];
  maxGames: number;
}) {
  const rowByNumber = new Map(games.map((row) => [row.game_number, row]));
  return Array.from({ length: maxGames }, (_, index) => {
    const gameNumber = index + 1;
    const existing = rowByNumber.get(gameNumber);
    return existing ?? {
      game_number: gameNumber,
      winner_player_id: null,
      completed_at: null,
    };
  });
}

export function deriveEncounterSeriesState({
  games,
  player1Id,
  player2Id,
  targetWins,
}: {
  games: SessionEncounterGameRow[];
  player1Id: string;
  player2Id: string;
  targetWins: number;
}) {
  let player1Wins = 0;
  let player2Wins = 0;
  let clinchedGameNumber: number | null = null;

  for (const game of games) {
    if (game.winner_player_id === player1Id) {
      player1Wins += 1;
    } else if (game.winner_player_id === player2Id) {
      player2Wins += 1;
    } else {
      break;
    }

    if (player1Wins >= targetWins || player2Wins >= targetWins) {
      clinchedGameNumber = game.game_number;
      break;
    }
  }

  return {
    clinchedGameNumber,
    isComplete: clinchedGameNumber !== null,
    player1Wins,
    player2Wins,
    winnerPlayerId: player1Wins >= targetWins ? player1Id : player2Wins >= targetWins ? player2Id : null,
  };
}

function normalizeEncounterWinners({
  winners,
  player1Id,
  player2Id,
  targetWins,
}: {
  winners: Array<string | null>;
  player1Id: string;
  player2Id: string;
  targetWins: number;
}) {
  let player1Wins = 0;
  let player2Wins = 0;
  let seenGap = false;
  let clinched = false;

  return winners.map((winner) => {
    const normalizedWinner = winner === player1Id || winner === player2Id ? winner : null;
    if (clinched || seenGap || normalizedWinner === null) {
      seenGap = true;
      return null;
    }

    if (normalizedWinner === player1Id) {
      player1Wins += 1;
    } else {
      player2Wins += 1;
    }

    if (player1Wins >= targetWins || player2Wins >= targetWins) {
      clinched = true;
    }

    return normalizedWinner;
  });
}

export function setEncounterGameWinner({
  gameNumber,
  games,
  maxGames,
  player1Id,
  player2Id,
  targetWins,
  winnerPlayerId,
}: {
  gameNumber: number;
  games: SessionEncounterGameRow[];
  maxGames: number;
  player1Id: string;
  player2Id: string;
  targetWins: number;
  winnerPlayerId: string | null;
}) {
  const slots = buildEncounterGameSlots({ games, maxGames });
  const winners = slots.map((game) => game.winner_player_id);
  const nextWinner =
    winnerPlayerId !== null && winners[gameNumber - 1] === winnerPlayerId ? null : winnerPlayerId;
  winners[gameNumber - 1] = nextWinner;

  if (nextWinner === null) {
    for (let index = gameNumber; index < winners.length; index += 1) {
      winners[index] = null;
    }
  }

  const normalizedWinners = normalizeEncounterWinners({
    winners,
    player1Id,
    player2Id,
    targetWins,
  });

  return slots.map((slot, index) => ({
    game_number: slot.game_number,
    winner_player_id: normalizedWinners[index],
    completed_at: normalizedWinners[index] === slot.winner_player_id ? slot.completed_at : null,
  }));
}

export function rebaseEncounterGamesForFormat({
  games,
  nextMaxGames,
  player1Id,
  player2Id,
  targetWins,
}: {
  games: SessionEncounterGameRow[];
  nextMaxGames: number;
  player1Id: string;
  player2Id: string;
  targetWins: number;
}) {
  const nextSlots = buildEncounterGameSlots({
    games: games.filter((game) => game.game_number <= nextMaxGames),
    maxGames: nextMaxGames,
  });
  const normalizedWinners = normalizeEncounterWinners({
    winners: nextSlots.map((game) => game.winner_player_id),
    player1Id,
    player2Id,
    targetWins,
  });

  return nextSlots.map((slot, index) => ({
    game_number: slot.game_number,
    winner_player_id: normalizedWinners[index],
    completed_at: normalizedWinners[index] === slot.winner_player_id ? slot.completed_at : null,
  }));
}

export function serializeEncounterGames(games: SessionEncounterGameRow[]) {
  return games.map((game) => game.winner_player_id);
}
