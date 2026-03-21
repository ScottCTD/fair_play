/*
CALLING SPEC:
  import { SessionEncounterGameEditor } from "@/features/sessions/SessionEncounterGameEditor";

  <SessionEncounterGameEditor
    disabled={false}
    games={games}
    maxGames={3}
    onSelectWinner={({ gameNumber, winnerPlayerId }) => {}}
    onVoidSeries={() => {}}
    player1Id="..."
    player1Name="Ava"
    player2Id="..."
    player2Name="Ben"
    targetWins={2}
  />

UI behavior:
  - Renders a compact fixed-row BO editor for active or correction flows.
  - Highlights the live scoreline, current editable game, and clinched rows.
  - Delegates persistence to the parent via callbacks.
*/

import { Feather } from "@expo/vector-icons";

import { getPlayerColor } from "@/components/ui/Avatar";
import {
  buildEncounterGameSlots,
  deriveEncounterSeriesState,
} from "@/features/sessions/encounter-games";
import { formatEncounterScoreline, formatSeriesFormat } from "@/features/shared/format";
import type { SessionEncounterGameRow } from "@/features/shared/types";
import { Pressable, Text, View } from "@/tw";

function playerColumnStyle(playerId: string, selected: boolean) {
  const accent = getPlayerColor(playerId);
  return {
    accent,
    backgroundColor: selected ? `${accent}24` : `${accent}12`,
    borderColor: selected ? `${accent}88` : `${accent}44`,
    mutedColor: selected ? accent : "rgb(107 114 128)",
  };
}

function GameChoiceButton({
  accessibilityLabel,
  disabled,
  isSelected,
  onPress,
  playerId,
}: {
  accessibilityLabel: string;
  disabled: boolean;
  isSelected: boolean;
  onPress: () => void;
  playerId: string;
}) {
  const style = playerColumnStyle(playerId, isSelected);

  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      className={[
        "flex-1 h-9 rounded-xl border items-center justify-center",
        disabled ? "opacity-40" : "",
      ].join(" ")}
      style={{ backgroundColor: style.backgroundColor, borderColor: style.borderColor }}
    >
      <View
        className="h-5 w-5 rounded-full items-center justify-center"
        style={{ backgroundColor: isSelected ? style.accent : "transparent", borderColor: style.mutedColor, borderWidth: 1.5 }}
      >
        {isSelected ? <Feather name="check" size={11} color="#ffffff" /> : null}
      </View>
    </Pressable>
  );
}

export function SessionEncounterGameEditor({
  disabled,
  games,
  maxGames,
  onSelectWinner,
  onVoidSeries,
  player1Id,
  player1Name,
  player2Id,
  player2Name,
  targetWins,
}: {
  disabled: boolean;
  games: SessionEncounterGameRow[];
  maxGames: number;
  onSelectWinner: (payload: { gameNumber: number; winnerPlayerId: string }) => void;
  onVoidSeries?: () => void;
  player1Id: string;
  player1Name: string;
  player2Id: string;
  player2Name: string;
  targetWins: number;
}) {
  const slots = buildEncounterGameSlots({ games, maxGames });
  const seriesState = deriveEncounterSeriesState({
    games: slots,
    player1Id,
    player2Id,
    targetWins,
  });
  const nextOpenGameNumber = slots.find((game) => game.winner_player_id === null)?.game_number ?? maxGames;
  const leftStyle = playerColumnStyle(player1Id, seriesState.winnerPlayerId === player1Id);
  const rightStyle = playerColumnStyle(player2Id, seriesState.winnerPlayerId === player2Id);

  return (
    <View className="bg-surface-raised border border-border rounded-2xl p-2.5 gap-2">
      <View className="flex-row items-center gap-2">
        <View
          className="flex-1 rounded-xl border px-3 py-2"
          style={{ backgroundColor: leftStyle.backgroundColor, borderColor: leftStyle.borderColor }}
        >
          <View className="flex-row items-center justify-between gap-2">
            <Text className="font-semibold text-xs" style={{ color: leftStyle.accent }}>{player1Name}</Text>
            <Text className="text-text font-bold text-sm">{seriesState.player1Wins}</Text>
          </View>
        </View>
        <View className="px-2 py-1 rounded-xl bg-surface border border-border items-center justify-center">
          <Text className="text-text-muted text-[10px] font-semibold uppercase tracking-wide">
            {formatSeriesFormat(targetWins, maxGames)}
          </Text>
          <Text className="text-text font-bold text-xs">
            {formatEncounterScoreline(seriesState.player1Wins, seriesState.player2Wins)}
          </Text>
        </View>
        <View
          className="flex-1 rounded-xl border px-3 py-2"
          style={{ backgroundColor: rightStyle.backgroundColor, borderColor: rightStyle.borderColor }}
        >
          <View className="flex-row items-center justify-between gap-2">
            <Text className="text-text font-bold text-sm">{seriesState.player2Wins}</Text>
            <Text className="font-semibold text-xs text-right" style={{ color: rightStyle.accent }}>{player2Name}</Text>
          </View>
        </View>
      </View>

      <View className="gap-1.5">
        {slots.map((game) => {
          const gameLockedByClinch =
            seriesState.clinchedGameNumber !== null && game.game_number > seriesState.clinchedGameNumber;
          const canEditGame =
            !disabled &&
            !gameLockedByClinch &&
            (game.winner_player_id !== null || game.game_number <= nextOpenGameNumber);

          return (
            <View key={game.game_number} className="flex-row items-center gap-1.5">
              <GameChoiceButton
                accessibilityLabel={`Mark game ${game.game_number} for ${player1Name}`}
                disabled={!canEditGame}
                isSelected={game.winner_player_id === player1Id}
                onPress={() => onSelectWinner({ gameNumber: game.game_number, winnerPlayerId: player1Id })}
                playerId={player1Id}
              />
              <View className="w-10 h-9 rounded-xl bg-surface border border-border items-center justify-center">
                <Text className="text-text-muted font-semibold text-[11px]">G{game.game_number}</Text>
              </View>
              <GameChoiceButton
                accessibilityLabel={`Mark game ${game.game_number} for ${player2Name}`}
                disabled={!canEditGame}
                isSelected={game.winner_player_id === player2Id}
                onPress={() => onSelectWinner({ gameNumber: game.game_number, winnerPlayerId: player2Id })}
                playerId={player2Id}
              />
            </View>
          );
        })}
      </View>

      {onVoidSeries ? (
        <Pressable
          accessibilityRole="button"
          className={["self-start px-2.5 py-1.5 rounded-xl border bg-surface border-border", disabled ? "opacity-40" : ""].join(" ")}
          disabled={disabled}
          onPress={onVoidSeries}
        >
          <Text className="text-text-secondary font-semibold text-xs">Void series</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
