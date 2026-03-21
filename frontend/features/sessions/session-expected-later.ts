/*
CALLING SPEC:
  import { buildExpectedNextByTable } from "@/features/sessions/session-expected-later";

  buildExpectedNextByTable({
    completedEncounters,
    eloAwareScheduling,
    players,
    tables
  }) -> Array<{ tableNumber, suggestion }>

Purpose:
  - Forecast the next pairing for each currently active table.
  - Simulates the next scheduler tick if that specific table clears next.

Side effects:
  - None.
*/

import type {
  SessionEncounterRow,
  SessionRosterPlayerRow,
  SessionSuggestionRow,
  SessionTableRow,
} from "@/features/shared/types";

type ActiveTableSnapshot = {
  player1Id: string;
  player2Id: string;
  startedAt: string;
  tableNumber: number;
};

type ForecastCandidate = SessionSuggestionRow & {
  elo_gap: number;
  game_profile: [number, number];
  wait_anchor: string;
};

export type ExpectedNextByTableRow = {
  suggestion: SessionSuggestionRow | null;
  tableNumber: number;
};

function canonicalPairIds(leftPlayerId: string, rightPlayerId: string) {
  return [leftPlayerId, rightPlayerId].sort() as [string, string];
}

function canonicalPairKey(leftPlayerId: string, rightPlayerId: string) {
  return canonicalPairIds(leftPlayerId, rightPlayerId).join("::");
}

function compareLex(leftValue: string | number, rightValue: string | number) {
  if (leftValue === rightValue) {
    return 0;
  }
  return leftValue < rightValue ? -1 : 1;
}

function compareGameProfiles(left: [number, number], right: [number, number]) {
  const firstComparison = compareLex(left[0], right[0]);
  if (firstComparison !== 0) {
    return firstComparison;
  }
  return compareLex(left[1], right[1]);
}

function compareForecastCandidates(
  left: ForecastCandidate,
  right: ForecastCandidate,
  eloAwareScheduling: boolean,
) {
  const gameComparison = compareGameProfiles(left.game_profile, right.game_profile);
  if (gameComparison !== 0) {
    return gameComparison;
  }

  if (left.completed_count !== right.completed_count) {
    return left.completed_count - right.completed_count;
  }

  const waitComparison = compareLex(left.wait_anchor, right.wait_anchor);
  if (waitComparison !== 0) {
    return waitComparison;
  }

  if (eloAwareScheduling && left.elo_gap !== right.elo_gap) {
    return left.elo_gap - right.elo_gap;
  }

  return left.pairing_id.localeCompare(right.pairing_id);
}

function buildCompletedGamesMap(
  completedEncounters: SessionEncounterRow[],
  activeTables: ActiveTableSnapshot[],
) {
  const completedGamesByPlayerId = new Map<string, number>();

  for (const encounter of completedEncounters) {
    if (encounter.outcome === "void") {
      continue;
    }
    completedGamesByPlayerId.set(encounter.player1_id, (completedGamesByPlayerId.get(encounter.player1_id) ?? 0) + 1);
    completedGamesByPlayerId.set(encounter.player2_id, (completedGamesByPlayerId.get(encounter.player2_id) ?? 0) + 1);
  }

  for (const activeTable of activeTables) {
    completedGamesByPlayerId.set(activeTable.player1Id, (completedGamesByPlayerId.get(activeTable.player1Id) ?? 0) + 1);
    completedGamesByPlayerId.set(activeTable.player2Id, (completedGamesByPlayerId.get(activeTable.player2Id) ?? 0) + 1);
  }

  return completedGamesByPlayerId;
}

function buildBasePairMetrics(
  completedEncounters: SessionEncounterRow[],
  activeTables: ActiveTableSnapshot[],
) {
  const pairMetrics = new Map<string, { completedCount: number; lastCompletedAt: string | null }>();

  for (const encounter of completedEncounters) {
    if (encounter.outcome === "void") {
      continue;
    }
    const pairKey = canonicalPairKey(encounter.player1_id, encounter.player2_id);
    const currentMetrics = pairMetrics.get(pairKey) ?? { completedCount: 0, lastCompletedAt: null };
    pairMetrics.set(pairKey, {
      completedCount: currentMetrics.completedCount + 1,
      lastCompletedAt:
        currentMetrics.lastCompletedAt && currentMetrics.lastCompletedAt > encounter.completed_at
          ? currentMetrics.lastCompletedAt
          : encounter.completed_at,
    });
  }

  for (const activeTable of activeTables) {
    const pairKey = canonicalPairKey(activeTable.player1Id, activeTable.player2Id);
    const currentMetrics = pairMetrics.get(pairKey) ?? { completedCount: 0, lastCompletedAt: null };
    pairMetrics.set(pairKey, {
      completedCount: currentMetrics.completedCount + 1,
      lastCompletedAt:
        currentMetrics.lastCompletedAt && currentMetrics.lastCompletedAt > activeTable.startedAt
          ? currentMetrics.lastCompletedAt
          : activeTable.startedAt,
    });
  }

  return pairMetrics;
}

function buildProjectedActivityMap(
  completedEncounters: SessionEncounterRow[],
  activeTables: ActiveTableSnapshot[],
) {
  const playerLastActiveAt = new Map<string, string>();

  for (const encounter of completedEncounters) {
    for (const playerId of [encounter.player1_id, encounter.player2_id]) {
      const currentActivity = playerLastActiveAt.get(playerId);
      if (!currentActivity || encounter.completed_at > currentActivity) {
        playerLastActiveAt.set(playerId, encounter.completed_at);
      }
    }
  }

  for (const activeTable of activeTables) {
    for (const playerId of [activeTable.player1Id, activeTable.player2Id]) {
      const currentActivity = playerLastActiveAt.get(playerId);
      if (!currentActivity || activeTable.startedAt > currentActivity) {
        playerLastActiveAt.set(playerId, activeTable.startedAt);
      }
    }
  }

  return playerLastActiveAt;
}

function buildReadySinceMap(
  playerLastActiveAt: Map<string, string>,
  players: SessionRosterPlayerRow[],
) {
  const readySince = new Map<string, string>();

  for (const player of players) {
    const lastActiveAt = playerLastActiveAt.get(player.player_id) ?? "";
    readySince.set(
      player.player_id,
      lastActiveAt > player.wait_started_at ? lastActiveAt : player.wait_started_at,
    );
  }

  return readySince;
}

function buildScenarioCandidates({
  activeTable,
  activeTables,
  completedGamesByPlayerId,
  pairMetrics,
  playerReadySince,
  playerLastActiveAt,
  players,
}: {
  activeTable: ActiveTableSnapshot;
  activeTables: ActiveTableSnapshot[];
  completedGamesByPlayerId: Map<string, number>;
  pairMetrics: Map<string, { completedCount: number; lastCompletedAt: string | null }>;
  playerReadySince: Map<string, string>;
  playerLastActiveAt: Map<string, string>;
  players: SessionRosterPlayerRow[];
}) {
  const blockedPlayerIds = new Set(
    activeTables
      .filter((table) => table.tableNumber !== activeTable.tableNumber)
      .flatMap((table) => [table.player1Id, table.player2Id]),
  );
  const availablePlayers = players.filter(
    (player) => player.status === "present" && !blockedPlayerIds.has(player.player_id),
  );
  const forecastCandidates: ForecastCandidate[] = [];

  for (let leftIndex = 0; leftIndex < availablePlayers.length; leftIndex += 1) {
    const leftPlayer = availablePlayers[leftIndex];
    if (!leftPlayer) {
      continue;
    }

    for (let rightIndex = leftIndex + 1; rightIndex < availablePlayers.length; rightIndex += 1) {
      const rightPlayer = availablePlayers[rightIndex];
      if (!rightPlayer) {
        continue;
      }

      const pairKey = canonicalPairKey(leftPlayer.player_id, rightPlayer.player_id);
      const metrics = pairMetrics.get(pairKey);
      const leftReadySince = activeTable.player1Id === leftPlayer.player_id || activeTable.player2Id === leftPlayer.player_id
        ? activeTable.startedAt
        : (playerReadySince.get(leftPlayer.player_id) ?? leftPlayer.wait_started_at);
      const rightReadySince = activeTable.player1Id === rightPlayer.player_id || activeTable.player2Id === rightPlayer.player_id
        ? activeTable.startedAt
        : (playerReadySince.get(rightPlayer.player_id) ?? rightPlayer.wait_started_at);

      forecastCandidates.push({
        completed_count: metrics?.completedCount ?? 0,
        elo_gap: Math.abs(leftPlayer.rating - rightPlayer.rating),
        game_profile: [
          Math.min(
            completedGamesByPlayerId.get(leftPlayer.player_id) ?? 0,
            completedGamesByPlayerId.get(rightPlayer.player_id) ?? 0,
          ),
          Math.max(
            completedGamesByPlayerId.get(leftPlayer.player_id) ?? 0,
            completedGamesByPlayerId.get(rightPlayer.player_id) ?? 0,
          ),
        ],
        last_completed_at: metrics?.lastCompletedAt ?? null,
        pairing_id: pairKey,
        player1_id: leftPlayer.player_id,
        player1_last_active_at: playerLastActiveAt.get(leftPlayer.player_id) ?? null,
        player1_name: leftPlayer.display_name,
        player2_id: rightPlayer.player_id,
        player2_last_active_at: playerLastActiveAt.get(rightPlayer.player_id) ?? null,
        player2_name: rightPlayer.display_name,
        suggestion_rank: 0,
        wait_anchor: leftReadySince > rightReadySince ? leftReadySince : rightReadySince,
      });
    }
  }

  return forecastCandidates;
}

export function buildExpectedNextByTable({
  completedEncounters,
  eloAwareScheduling,
  players,
  tables,
}: {
  completedEncounters: SessionEncounterRow[];
  eloAwareScheduling: boolean;
  players: SessionRosterPlayerRow[];
  tables: SessionTableRow[];
}): ExpectedNextByTableRow[] {
  const activeTables = tables
    .filter((table) => table.is_active && table.player1_id && table.player2_id && table.started_at)
    .map((table) => ({
      player1Id: table.player1_id as string,
      player2Id: table.player2_id as string,
      startedAt: table.started_at as string,
      tableNumber: table.table_number,
    }));

  if (activeTables.length === 0) {
    return [];
  }

  const completedGamesByPlayerId = buildCompletedGamesMap(completedEncounters, activeTables);
  const pairMetrics = buildBasePairMetrics(completedEncounters, activeTables);
  const playerLastActiveAt = buildProjectedActivityMap(completedEncounters, activeTables);
  const playerReadySince = buildReadySinceMap(playerLastActiveAt, players);

  return activeTables
    .map((activeTable) => {
      const candidates = buildScenarioCandidates({
        activeTable,
        activeTables,
        completedGamesByPlayerId,
        pairMetrics,
        playerReadySince,
        playerLastActiveAt,
        players,
      }).sort((left, right) => compareForecastCandidates(left, right, eloAwareScheduling));

      const candidate = candidates[0];
      return {
        suggestion: candidate
          ? {
              completed_count: candidate.completed_count,
              last_completed_at: candidate.last_completed_at,
              pairing_id: candidate.pairing_id,
              player1_id: candidate.player1_id,
              player1_last_active_at: candidate.player1_last_active_at,
              player1_name: candidate.player1_name,
              player2_id: candidate.player2_id,
              player2_last_active_at: candidate.player2_last_active_at,
              player2_name: candidate.player2_name,
              suggestion_rank: 1,
            }
          : null,
        tableNumber: activeTable.tableNumber,
      };
    })
    .sort((left, right) => left.tableNumber - right.tableNumber);
}
