/*
CALLING SPEC:
  import {
    ActiveTableCard,
    CompletedEncounterCard,
    CorrectionDialog,
    confirmArchiveSession,
  } from "@/features/sessions/SessionDetailParts";

Presentation helpers:
  - Keep the session detail screen focused on data loading and mutations.
  - Render compact BO table controls, correction flows, and completed result cards.
*/

import { Feather } from "@expo/vector-icons";
import React, { useMemo, useState } from "react";
import { Alert, Platform } from "react-native";

import { getPlayerColor } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { SessionEncounterGameEditor } from "@/features/sessions/SessionEncounterGameEditor";
import {
  deriveEncounterSeriesState,
  rebaseEncounterGamesForFormat,
  serializeEncounterGames,
  setEncounterGameWinner,
} from "@/features/sessions/encounter-games";
import { currentTableLabel } from "@/features/sessions/session-table-labels";
import {
  formatEncounterResultStatus,
  formatEncounterScoreline,
  formatRatingDelta,
  formatRelativeDate,
  formatSeriesFormat,
} from "@/features/shared/format";
import type {
  SessionEncounterRow,
  SessionSuggestionRow,
  SessionTableRow,
  SessionTableSuggestionRow,
} from "@/features/shared/types";
import { Pressable, Text, View } from "@/tw";

const FORMAT_OPTIONS = [
  { label: "BO1", targetWins: 1, maxGames: 1 },
  { label: "BO3", targetWins: 2, maxGames: 3 },
  { label: "BO5", targetWins: 3, maxGames: 5 },
] as const;

export function confirmArchiveSession(onConfirm: () => void) {
  const message = "You can only end the session when every table is clear.";
  if (Platform.OS === "web" && typeof window !== "undefined") {
    if (window.confirm(`End this session?\n\n${message}`)) onConfirm();
    return;
  }
  Alert.alert("End this session?", message, [
    { text: "Cancel", style: "cancel" },
    { text: "End session", style: "destructive", onPress: onConfirm },
  ]);
}

function FormatButtons({
  disabled,
  onSelect,
  selectedLabel,
}: {
  disabled?: boolean;
  onSelect: (label: (typeof FORMAT_OPTIONS)[number]["label"]) => void;
  selectedLabel: (typeof FORMAT_OPTIONS)[number]["label"];
}) {
  return (
    <View className="flex-row gap-1 shrink-0">
      {FORMAT_OPTIONS.map((option) => {
        const selected = option.label === selectedLabel;
        return (
          <Pressable
            key={option.label}
            disabled={disabled}
            onPress={() => onSelect(option.label)}
            className={[
              "px-2 py-1 rounded-lg border",
              selected ? "bg-brand-soft border-brand" : "bg-surface-raised border-border",
              disabled ? "opacity-40" : "",
            ].join(" ")}
          >
            <Text className={selected ? "text-brand font-bold text-[11px]" : "text-text-secondary font-semibold text-[11px]"}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function playerAccentStyle(playerId: string) {
  const color = getPlayerColor(playerId);
  return {
    backgroundColor: `${color}18`,
    borderColor: `${color}55`,
    color,
  };
}

function PlayerNamePill({ accent, name }: { accent: ReturnType<typeof playerAccentStyle> | null; name: string }) {
  return (
    <View
      className="px-3 py-2 rounded-xl border"
      style={accent ? { backgroundColor: accent.backgroundColor, borderColor: accent.borderColor } : undefined}
    >
      <Text className="font-bold text-sm" style={accent ? { color: accent.color } : undefined}>
        {name}
      </Text>
    </View>
  );
}

function MatchupPills({
  leftAccent,
  leftName,
  rightAccent,
  rightName,
}: {
  leftAccent: ReturnType<typeof playerAccentStyle> | null;
  leftName: string;
  rightAccent: ReturnType<typeof playerAccentStyle> | null;
  rightName: string;
}) {
  return (
    <View className="flex-row items-center flex-wrap gap-2">
      <PlayerNamePill accent={leftAccent} name={leftName} />
      <Text className="text-text-muted font-semibold text-sm uppercase">vs</Text>
      <PlayerNamePill accent={rightAccent} name={rightName} />
    </View>
  );
}

function MatchupRow({
  action,
  leftAccent,
  leftName,
  rightAccent,
  rightName,
}: {
  action?: React.ReactNode;
  leftAccent: ReturnType<typeof playerAccentStyle> | null;
  leftName: string;
  rightAccent: ReturnType<typeof playerAccentStyle> | null;
  rightName: string;
}) {
  return (
    <View className="flex-row items-center justify-between gap-2">
      <View className="flex-1 min-w-0">
        <MatchupPills
          leftAccent={leftAccent}
          leftName={leftName}
          rightAccent={rightAccent}
          rightName={rightName}
        />
      </View>
      {action}
    </View>
  );
}

function TableRenameButton({
  disabled,
  onPress,
}: {
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityHint="Opens the table rename dialog."
      accessibilityLabel="Edit table name"
      accessibilityRole="button"
      disabled={disabled}
      hitSlop={8}
      onPress={onPress}
      className={[
        "h-7 w-7 items-center justify-center rounded-full",
        disabled ? "opacity-40" : "active:bg-surface-raised",
      ].join(" ")}
    >
      <Feather name="edit-2" size={13} color="rgb(107 114 128)" />
    </Pressable>
  );
}

export function ActiveTableCard({
  allowsResults,
  canRename,
  expectedNext,
  isBusy,
  onStartSuggested,
  onRecord,
  onRename,
  suggestedOptions,
  table,
}: {
  allowsResults: boolean;
  canRename: boolean;
  expectedNext: SessionSuggestionRow | null;
  isBusy: boolean;
  onStartSuggested: (payload: { pairingId: string; tableNumber: number }) => void;
  onRecord: (payload: {
    encounterId: string;
    games: Array<string | null>;
    isVoid?: boolean;
    maxGames: number;
    targetWins: number;
  }) => void;
  onRename: (table: SessionTableRow) => void;
  suggestedOptions: SessionTableSuggestionRow[];
  table: SessionTableRow;
}) {
  const initialLabel = useMemo(() => {
    const found = FORMAT_OPTIONS.find(
      (o) => o.targetWins === table.target_wins && o.maxGames === table.max_games
    );
    return found?.label ?? "BO1";
  }, [table.max_games, table.target_wins]);
  const [selectedLabel, setSelectedLabel] = useState<(typeof FORMAT_OPTIONS)[number]["label"]>(initialLabel);
  const [draftGames, setDraftGames] = useState(
    rebaseEncounterGamesForFormat({
      games: table.games,
      nextMaxGames: table.max_games ?? 1,
      player1Id: table.player1_id ?? "",
      player2Id: table.player2_id ?? "",
      targetWins: table.target_wins ?? 1,
    })
  );
  const [suggestionIndex, setSuggestionIndex] = useState(0);

  React.useEffect(() => {
    setSelectedLabel(initialLabel);
  }, [initialLabel, table.encounter_id]);

  React.useEffect(() => {
    setSuggestionIndex(0);
  }, [suggestedOptions.map((option) => option.pairing_id).join("|"), table.encounter_id, table.table_number]);

  React.useEffect(() => {
    if (!table.player1_id || !table.player2_id) {
      setDraftGames([]);
      return;
    }

    setDraftGames(
      rebaseEncounterGamesForFormat({
        games: table.games,
        nextMaxGames: table.max_games ?? 1,
        player1Id: table.player1_id,
        player2Id: table.player2_id,
        targetWins: table.target_wins ?? 1,
      })
    );
  }, [table.encounter_id, table.games, table.max_games, table.player1_id, table.player2_id, table.target_wins]);

  const selectedFormat = FORMAT_OPTIONS.find((o) => o.label === selectedLabel) ?? FORMAT_OPTIONS[0];
  const player1Accent = table.player1_id ? playerAccentStyle(table.player1_id) : null;
  const player2Accent = table.player2_id ? playerAccentStyle(table.player2_id) : null;
  const suggestedPairing = suggestedOptions[suggestionIndex] ?? null;
  const hasRecordedGames = draftGames.some((game) => game.winner_player_id !== null);

  const handleFormatSelect = (label: (typeof FORMAT_OPTIONS)[number]["label"]) => {
    if (!table.player1_id || !table.player2_id) {
      setSelectedLabel(label);
      return;
    }

    const nextFormat = FORMAT_OPTIONS.find((option) => option.label === label) ?? FORMAT_OPTIONS[0];
    setSelectedLabel(label);
    setDraftGames(
      rebaseEncounterGamesForFormat({
        games: draftGames,
        nextMaxGames: nextFormat.maxGames,
        player1Id: table.player1_id,
        player2Id: table.player2_id,
        targetWins: nextFormat.targetWins,
      })
    );
  };

  if (!table.is_active || !table.encounter_id) {
    return (
      <View className="bg-surface border border-border rounded-2xl p-3 gap-2">
        <View className="flex-row items-center flex-wrap gap-1.5">
          <Text className="text-text font-bold text-base">{currentTableLabel(table.table_name, table.table_number)}</Text>
          {canRename ? <TableRenameButton disabled={isBusy} onPress={() => onRename(table)} /> : null}
        </View>
        {suggestedPairing ? (
          <>
            <MatchupPills
              leftAccent={playerAccentStyle(suggestedPairing.player1_id)}
              leftName={suggestedPairing.player1_name}
              rightAccent={playerAccentStyle(suggestedPairing.player2_id)}
              rightName={suggestedPairing.player2_name}
            />
            {allowsResults ? (
              <View className="flex-row flex-wrap gap-1.5">
                <Button
                  size="sm"
                  disabled={isBusy}
                  onPress={() => onStartSuggested({ pairingId: suggestedPairing.pairing_id, tableNumber: table.table_number })}
                >
                  Use {currentTableLabel(table.table_name, table.table_number)}
                </Button>
                {suggestedOptions.length > 1 ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={isBusy}
                    onPress={() => setSuggestionIndex((currentIndex) => (currentIndex + 1) % suggestedOptions.length)}
                  >
                    Skip
                  </Button>
                ) : null}
              </View>
            ) : (
              <Text className="text-text-secondary text-sm">🟢 Open now</Text>
            )}
          </>
        ) : (
          <Text className="text-text-secondary text-sm">🟢 Open now</Text>
        )}
      </View>
    );
  }

  return (
    <View className="bg-surface border border-brand/30 rounded-2xl p-3 gap-2">
      <View className="flex-row items-center gap-2">
        <View className="flex-row items-center gap-1.5 flex-1 min-w-0">
          <Text className="text-text font-bold text-base">{currentTableLabel(table.table_name, table.table_number)}</Text>
          {canRename ? <TableRenameButton disabled={isBusy} onPress={() => onRename(table)} /> : null}
        </View>
        {allowsResults ? (
          <View className="flex-row items-center gap-1 shrink-0">
            <Text className="text-text-muted text-[10px] font-semibold uppercase tracking-wide">Format</Text>
            <FormatButtons disabled={isBusy || hasRecordedGames} onSelect={handleFormatSelect} selectedLabel={selectedLabel} />
          </View>
        ) : null}
      </View>

      <View className="gap-1">
        <MatchupRow
          action={
            allowsResults ? (
              <Pressable
                accessibilityRole="button"
                className={["px-2.5 py-1.5 rounded-xl border bg-surface border-border shrink-0", isBusy ? "opacity-40" : ""].join(" ")}
                disabled={isBusy}
                onPress={() =>
                  onRecord({
                    encounterId: table.encounter_id!,
                    games: Array.from({ length: selectedFormat.maxGames }, () => null),
                    isVoid: true,
                    maxGames: selectedFormat.maxGames,
                    targetWins: selectedFormat.targetWins,
                  })
                }
              >
                <Text className="text-text-secondary font-semibold text-[11px]">Void series</Text>
              </Pressable>
            ) : null
          }
          leftAccent={player1Accent}
          leftName={table.player1_name ?? "Player 1"}
          rightAccent={player2Accent}
          rightName={table.player2_name ?? "Player 2"}
        />
      </View>

      {table.player1_id && table.player2_id ? (
        <SessionEncounterGameEditor
          disabled={isBusy || !allowsResults}
          games={draftGames}
          maxGames={selectedFormat.maxGames}
          onSelectWinner={({ gameNumber, winnerPlayerId }) => {
            const nextGames = setEncounterGameWinner({
              gameNumber,
              games: draftGames,
              maxGames: selectedFormat.maxGames,
              player1Id: table.player1_id!,
              player2Id: table.player2_id!,
              targetWins: selectedFormat.targetWins,
              winnerPlayerId,
            });
            setDraftGames(nextGames);
            onRecord({
              encounterId: table.encounter_id!,
              games: serializeEncounterGames(nextGames),
              maxGames: selectedFormat.maxGames,
              targetWins: selectedFormat.targetWins,
            });
          }}
          player1Id={table.player1_id}
          player1Name={table.player1_name ?? "Player 1"}
          player2Id={table.player2_id}
          player2Name={table.player2_name ?? "Player 2"}
          targetWins={selectedFormat.targetWins}
        />
      ) : (
        <Text className="text-text-secondary text-sm">Read-only while other editors run the floor.</Text>
      )}

      {expectedNext ? (
        <View className="bg-surface-raised border border-border rounded-xl p-2.5 gap-1.5">
          <Text className="text-text-muted text-xs font-semibold uppercase tracking-wide">
            ✨ Expected Next
          </Text>
          <MatchupPills
            leftAccent={playerAccentStyle(expectedNext.player1_id)}
            leftName={expectedNext.player1_name}
            rightAccent={playerAccentStyle(expectedNext.player2_id)}
            rightName={expectedNext.player2_name}
          />
        </View>
      ) : null}
    </View>
  );
}

export function CompletedEncounterCard({
  allowsCorrections,
  encounter,
  isBusy,
  onCorrect,
  tableLabel,
}: {
  allowsCorrections: boolean;
  encounter: SessionEncounterRow;
  isBusy: boolean;
  onCorrect: (encounter: SessionEncounterRow) => void;
  tableLabel: string;
}) {
  const p1Delta =
    encounter.player1_rating_before !== null && encounter.player1_rating_after !== null
      ? encounter.player1_rating_after - encounter.player1_rating_before
      : null;
  const p2Delta =
    encounter.player2_rating_before !== null && encounter.player2_rating_after !== null
      ? encounter.player2_rating_after - encounter.player2_rating_before
      : null;

  return (
    <View className="bg-surface border border-border rounded-2xl p-4 gap-3">
      <View className="flex-row justify-between items-start gap-3">
        <View className="gap-1">
          <Text className="text-text font-bold text-sm">
            {tableLabel} · #{encounter.encounter_number}
          </Text>
          <Text className="text-text-muted text-xs">
            {formatSeriesFormat(encounter.target_wins, encounter.max_games)} · {formatEncounterScoreline(encounter.player1_game_wins, encounter.player2_game_wins)} · {formatRelativeDate(encounter.completed_at)}
          </Text>
        </View>
        <Text className="text-text-secondary font-semibold text-xs uppercase">
          {formatEncounterResultStatus(encounter)}
        </Text>
      </View>

      <View className="gap-1.5">
        <View className="flex-row justify-between items-center">
          <Text className="text-text font-semibold text-sm">{encounter.player1_name}</Text>
          <Text className="text-text-muted text-sm">{formatRatingDelta(p1Delta)}</Text>
        </View>
        <View className="flex-row justify-between items-center">
          <Text className="text-text font-semibold text-sm">{encounter.player2_name}</Text>
          <Text className="text-text-muted text-sm">{formatRatingDelta(p2Delta)}</Text>
        </View>
      </View>

      {allowsCorrections ? (
        <Button size="sm" variant="secondary" disabled={isBusy} onPress={() => onCorrect(encounter)}>
          Correct result
        </Button>
      ) : null}
    </View>
  );
}

export function CorrectionDialog({
  encounter,
  isSubmitting,
  onClose,
  onSubmit,
}: {
  encounter: SessionEncounterRow | null;
  isSubmitting: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    encounterId: string;
    games: Array<string | null>;
    isVoid?: boolean;
    maxGames: number;
    reason: string;
    targetWins: number;
  }) => void;
}) {
  const initialLabel =
    FORMAT_OPTIONS.find(
      (o) => o.targetWins === encounter?.target_wins && o.maxGames === encounter?.max_games
    )?.label ?? "BO1";
  const [selectedLabel, setSelectedLabel] = useState<(typeof FORMAT_OPTIONS)[number]["label"]>(initialLabel);
  const [reason, setReason] = useState("");
  const [draftGames, setDraftGames] = useState(
    encounter
      ? rebaseEncounterGamesForFormat({
          games: encounter.games,
          nextMaxGames: encounter.max_games,
          player1Id: encounter.player1_id,
          player2Id: encounter.player2_id,
          targetWins: encounter.target_wins,
        })
      : []
  );

  React.useEffect(() => {
    setSelectedLabel(initialLabel);
    setReason("");
    setDraftGames(
      encounter
        ? rebaseEncounterGamesForFormat({
            games: encounter.games,
            nextMaxGames: encounter.max_games,
            player1Id: encounter.player1_id,
            player2Id: encounter.player2_id,
            targetWins: encounter.target_wins,
          })
        : []
    );
  }, [initialLabel, encounter]);

  if (!encounter) {
    return null;
  }

  const selectedFormat = FORMAT_OPTIONS.find((o) => o.label === selectedLabel) ?? FORMAT_OPTIONS[0];
  const seriesState = deriveEncounterSeriesState({
    games: draftGames,
    player1Id: encounter.player1_id,
    player2Id: encounter.player2_id,
    targetWins: selectedFormat.targetWins,
  });

  const handleFormatSelect = (label: (typeof FORMAT_OPTIONS)[number]["label"]) => {
    const nextFormat = FORMAT_OPTIONS.find((option) => option.label === label) ?? FORMAT_OPTIONS[0];
    setSelectedLabel(label);
    setDraftGames(
      rebaseEncounterGamesForFormat({
        games: draftGames,
        nextMaxGames: nextFormat.maxGames,
        player1Id: encounter.player1_id,
        player2Id: encounter.player2_id,
        targetWins: nextFormat.targetWins,
      })
    );
  };

  return (
    <Dialog visible={Boolean(encounter)} onClose={onClose} title="Correct result">
      <MatchupRow
        action={
          <Pressable
            accessibilityRole="button"
            className={["px-2.5 py-1.5 rounded-xl border bg-surface border-border shrink-0", isSubmitting ? "opacity-40" : ""].join(" ")}
            disabled={isSubmitting}
            onPress={() =>
              onSubmit({
                encounterId: encounter.id,
                games: Array.from({ length: selectedFormat.maxGames }, () => null),
                isVoid: true,
                maxGames: selectedFormat.maxGames,
                reason,
                targetWins: selectedFormat.targetWins,
              })
            }
          >
            <Text className="text-text-secondary font-semibold text-[11px]">Void series</Text>
          </Pressable>
        }
        leftAccent={playerAccentStyle(encounter.player1_id)}
        leftName={encounter.player1_name}
        rightAccent={playerAccentStyle(encounter.player2_id)}
        rightName={encounter.player2_name}
      />

      <View className="gap-2">
        <Text className="text-text-muted text-xs font-semibold uppercase tracking-wide">Format</Text>
        <FormatButtons disabled={isSubmitting} onSelect={handleFormatSelect} selectedLabel={selectedLabel} />
      </View>

      <Input label="Reason (optional)" value={reason} onChangeText={setReason} placeholder="Mistyped winner, table replayed, etc." />

      <SessionEncounterGameEditor
        disabled={isSubmitting}
        games={draftGames}
        maxGames={selectedFormat.maxGames}
        onSelectWinner={({ gameNumber, winnerPlayerId }) =>
          setDraftGames(
            setEncounterGameWinner({
              gameNumber,
              games: draftGames,
              maxGames: selectedFormat.maxGames,
              player1Id: encounter.player1_id,
              player2Id: encounter.player2_id,
              targetWins: selectedFormat.targetWins,
              winnerPlayerId,
            })
          )
        }
        player1Id={encounter.player1_id}
        player1Name={encounter.player1_name}
        player2Id={encounter.player2_id}
        player2Name={encounter.player2_name}
        targetWins={selectedFormat.targetWins}
      />

      <Button
        disabled={isSubmitting || !seriesState.isComplete}
        onPress={() =>
          onSubmit({
            encounterId: encounter.id,
            games: serializeEncounterGames(draftGames),
            maxGames: selectedFormat.maxGames,
            reason,
            targetWins: selectedFormat.targetWins,
          })
        }
      >
        Save correction
      </Button>
    </Dialog>
  );
}
