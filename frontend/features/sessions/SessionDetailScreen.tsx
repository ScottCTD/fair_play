/*
CALLING SPEC:
  import { SessionDetailScreen } from "@/features/sessions/SessionDetailScreen";

  <SessionDetailScreen sessionId="..." />

UI behavior:
  - Shows one live session with roster, table cards, next-up suggestions, and completed encounters.
  - Lets anyone on the live floor start tables, record outcomes, and correct completed encounters while the session is active.
*/

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import { Alert, Platform, Switch } from "react-native";

import { Button } from "@/components/ui/Button";
import { getPlayerColor } from "@/components/ui/Avatar";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { PageHeader, PageLayout, PageScroll } from "@/components/ui/PageLayout";
import { SkeletonCard } from "@/components/ui/Skeleton";
import { useAuth } from "@/features/auth/AuthProvider";
import { listPlayers } from "@/features/players/player-service";
import { SessionRosterEditor } from "@/features/sessions/SessionRosterEditor";
import { SessionTableRenameDialog } from "@/features/sessions/SessionTableRenameDialog";
import {
  addSessionPlayer,
  completeSession,
  correctSessionEncounter,
  getSessionDetail,
  renameSessionTable,
  recordSessionEncounter,
  setSessionEloAwareScheduling,
  setSessionPlayerStatus,
  startSessionEncounter,
} from "@/features/sessions/session-service";
import { buildExpectedNextByTable } from "@/features/sessions/session-expected-later";
import {
  formatEncounterResultStatus,
  formatRatingDelta,
  formatRelativeDate,
  formatSeriesFormat,
} from "@/features/shared/format";
import { showAlert } from "@/features/shared/feedback";
import { clearCacheByPrefix } from "@/lib/cache";
import { View, Text, Pressable } from "@/tw";
import type {
  EncounterOutcome,
  SessionEncounterRow,
  SessionSuggestionRow,
  SessionTableRow,
  SessionTableSuggestionRow,
} from "@/features/shared/types";

const FORMAT_OPTIONS = [
  { label: "BO1", targetWins: 1, maxGames: 1 },
  { label: "BO3", targetWins: 2, maxGames: 3 },
  { label: "BO5", targetWins: 3, maxGames: 5 },
] as const;

function confirmArchiveSession(onConfirm: () => void) {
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

function defaultTableLabel(tableNumber: number) {
  return `Table ${tableNumber}`;
}

function currentTableLabel(tableName: string | null | undefined, tableNumber: number) {
  return tableName?.trim() || defaultTableLabel(tableNumber);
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

function darkenHexColor(hexColor: string, amount = 0.18) {
  const normalized = hexColor.replace("#", "");
  if (normalized.length !== 6) {
    return hexColor;
  }

  const toChannel = (startIndex: number) => {
    const channel = Number.parseInt(normalized.slice(startIndex, startIndex + 2), 16);
    return Math.max(0, Math.min(255, Math.round(channel * (1 - amount))));
  };

  const toHex = (value: number) => value.toString(16).padStart(2, "0");

  return `#${toHex(toChannel(0))}${toHex(toChannel(2))}${toHex(toChannel(4))}`;
}

function winnerButtonStyle(playerId: string) {
  const baseColor = getPlayerColor(playerId);
  const backgroundColor = darkenHexColor(baseColor, 0.22);
  const borderColor = darkenHexColor(baseColor, 0.32);
  return {
    backgroundColor,
    borderColor,
    iconColor: "#ffffff",
    textColor: "#ffffff",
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

function OutcomeButtons({
  disabled,
  leftPlayerId,
  leftPlayerName,
  onSelect,
  rightPlayerId,
  rightPlayerName,
}: {
  disabled: boolean;
  leftPlayerId: string | null;
  leftPlayerName: string;
  onSelect: (outcome: EncounterOutcome, winnerPlayerId?: string | null) => void;
  rightPlayerId: string | null;
  rightPlayerName: string;
}) {
  const leftWinnerStyle = leftPlayerId ? winnerButtonStyle(leftPlayerId) : null;
  const rightWinnerStyle = rightPlayerId ? winnerButtonStyle(rightPlayerId) : null;

  return (
    <View className="flex-row flex-wrap gap-1.5">
      <Pressable
        disabled={disabled}
        onPress={() => onSelect("player1_win", leftPlayerId)}
        className={["px-2.5 py-1.5 rounded-lg border flex-row items-center gap-1", disabled ? "opacity-40" : ""].join(" ")}
        style={leftWinnerStyle ? { backgroundColor: leftWinnerStyle.backgroundColor, borderColor: leftWinnerStyle.borderColor } : undefined}
      >
        <Feather name="arrow-up-right" size={12} color={leftWinnerStyle?.iconColor ?? "#ffffff"} />
        <Text className="font-bold text-xs" style={leftWinnerStyle ? { color: leftWinnerStyle.textColor } : undefined}>
          {leftPlayerName} won
        </Text>
      </Pressable>
      <Pressable
        disabled={disabled}
        onPress={() => onSelect("player2_win", rightPlayerId)}
        className={["px-2.5 py-1.5 rounded-lg border flex-row items-center gap-1", disabled ? "opacity-40" : ""].join(" ")}
        style={rightWinnerStyle ? { backgroundColor: rightWinnerStyle.backgroundColor, borderColor: rightWinnerStyle.borderColor } : undefined}
      >
        <Feather name="arrow-up-right" size={12} color={rightWinnerStyle?.iconColor ?? "#ffffff"} />
        <Text className="font-bold text-xs" style={rightWinnerStyle ? { color: rightWinnerStyle.textColor } : undefined}>
          {rightPlayerName} won
        </Text>
      </Pressable>
      <Pressable
        disabled={disabled}
        onPress={() => onSelect("void")}
        className={["px-2.5 py-1.5 rounded-lg border bg-surface border-border", disabled ? "opacity-40" : ""].join(" ")}
      >
        <Text className="text-text-secondary font-semibold text-xs">Void</Text>
      </Pressable>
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

function ActiveTableCard({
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
    maxGames: number;
    outcome: EncounterOutcome;
    targetWins: number;
    winnerPlayerId?: string | null;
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
  React.useEffect(() => {
    setSelectedLabel(initialLabel);
  }, [initialLabel, table.encounter_id]);
  const [suggestionIndex, setSuggestionIndex] = useState(0);
  React.useEffect(() => {
    setSuggestionIndex(0);
  }, [suggestedOptions.map((option) => option.pairing_id).join("|"), table.encounter_id, table.table_number]);
  const selectedFormat = FORMAT_OPTIONS.find((o) => o.label === selectedLabel) ?? FORMAT_OPTIONS[0];
  const player1Accent = table.player1_id ? playerAccentStyle(table.player1_id) : null;
  const player2Accent = table.player2_id ? playerAccentStyle(table.player2_id) : null;
  const suggestedPairing = suggestedOptions[suggestionIndex] ?? null;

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
            <FormatButtons disabled={isBusy} onSelect={setSelectedLabel} selectedLabel={selectedLabel} />
          </View>
        ) : null}
      </View>

      <View className="gap-1">
          <MatchupPills
            leftAccent={player1Accent}
            leftName={table.player1_name ?? "Player 1"}
            rightAccent={player2Accent}
            rightName={table.player2_name ?? "Player 2"}
          />
        </View>

      {allowsResults ? (
        <OutcomeButtons
          disabled={isBusy}
          leftPlayerId={table.player1_id}
          leftPlayerName={table.player1_name ?? "Player 1"}
          onSelect={(outcome, winnerPlayerId) =>
            onRecord({
              encounterId: table.encounter_id!,
              maxGames: selectedFormat.maxGames,
              outcome,
              targetWins: selectedFormat.targetWins,
              winnerPlayerId,
            })
          }
          rightPlayerId={table.player2_id}
          rightPlayerName={table.player2_name ?? "Player 2"}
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

function CompletedEncounterCard({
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
            {formatSeriesFormat(encounter.target_wins, encounter.max_games)} · {formatRelativeDate(encounter.completed_at)}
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

      {allowsCorrections && (
        <Button size="sm" variant="secondary" disabled={isBusy} onPress={() => onCorrect(encounter)}>
          Correct result
        </Button>
      )}
    </View>
  );
}

function CorrectionDialog({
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
    maxGames: number;
    outcome: EncounterOutcome;
    reason: string;
    targetWins: number;
    winnerPlayerId?: string | null;
  }) => void;
}) {
  const initialLabel =
    FORMAT_OPTIONS.find(
      (o) => o.targetWins === encounter?.target_wins && o.maxGames === encounter?.max_games
    )?.label ?? "BO1";
  const [selectedLabel, setSelectedLabel] = useState<(typeof FORMAT_OPTIONS)[number]["label"]>(initialLabel);
  const [reason, setReason] = useState("");

  React.useEffect(() => {
    setSelectedLabel(initialLabel);
    setReason("");
  }, [initialLabel, encounter?.id]);

  if (!encounter) return null;

  const selectedFormat = FORMAT_OPTIONS.find((o) => o.label === selectedLabel) ?? FORMAT_OPTIONS[0];

  return (
    <Dialog visible={Boolean(encounter)} onClose={onClose} title="Correct result">
      <MatchupPills
        leftAccent={playerAccentStyle(encounter.player1_id)}
        leftName={encounter.player1_name}
        rightAccent={playerAccentStyle(encounter.player2_id)}
        rightName={encounter.player2_name}
      />

      <View className="gap-2">
        <Text className="text-text-muted text-xs font-semibold uppercase tracking-wide">Format</Text>
        <FormatButtons disabled={isSubmitting} onSelect={setSelectedLabel} selectedLabel={selectedLabel} />
      </View>

      <Input label="Reason (optional)" value={reason} onChangeText={setReason} placeholder="Mistyped winner, table replayed, etc." />

      <OutcomeButtons
        disabled={isSubmitting}
        leftPlayerId={encounter.player1_id}
        leftPlayerName={encounter.player1_name}
        onSelect={(outcome, winnerPlayerId) =>
          onSubmit({
            encounterId: encounter.id,
            maxGames: selectedFormat.maxGames,
            outcome,
            reason,
            targetWins: selectedFormat.targetWins,
            winnerPlayerId,
          })
        }
        rightPlayerId={encounter.player2_id}
        rightPlayerName={encounter.player2_name}
      />
    </Dialog>
  );
}

export function SessionDetailScreen({ sessionId }: { sessionId: string }) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const { isAdmin } = useAuth();
  const [correctionEncounter, setCorrectionEncounter] = useState<SessionEncounterRow | null>(null);
  const [renamingTable, setRenamingTable] = useState<SessionTableRow | null>(null);
  const handleBack = () => {
    if (router.canGoBack()) { router.back(); return; }
    router.replace("/sessions");
  };

  const sessionQuery = useQuery({
    queryKey: ["session", sessionId],
    queryFn: () => getSessionDetail(sessionId),
  });
  const playersQuery = useQuery({
    queryKey: ["players"],
    queryFn: listPlayers,
    enabled: isAdmin,
  });

  const startMutation = useMutation({
    mutationFn: startSessionEncounter,
    onSuccess: async () => { await clearCacheByPrefix(); await queryClient.invalidateQueries(); },
    onError: (error) => { showAlert("Could not start table", error instanceof Error ? error.message : "Start failed."); },
  });

  const recordMutation = useMutation({
    mutationFn: recordSessionEncounter,
    onSuccess: async () => { await clearCacheByPrefix(); await queryClient.invalidateQueries(); },
    onError: (error) => { showAlert("Could not record result", error instanceof Error ? error.message : "Write failed."); },
  });

  const correctMutation = useMutation({
    mutationFn: correctSessionEncounter,
    onSuccess: async () => { setCorrectionEncounter(null); await clearCacheByPrefix(); await queryClient.invalidateQueries(); },
    onError: (error) => { showAlert("Could not correct result", error instanceof Error ? error.message : "Correction failed."); },
  });

  const completeMutation = useMutation({
    mutationFn: () => completeSession(sessionId),
    onSuccess: async () => { await clearCacheByPrefix(); await queryClient.invalidateQueries(); },
    onError: (error) => { showAlert("Could not end session", error instanceof Error ? error.message : "End failed."); },
  });

  const renameTableMutation = useMutation({
    mutationFn: renameSessionTable,
    onSuccess: async () => {
      setRenamingTable(null);
      await clearCacheByPrefix();
      await queryClient.invalidateQueries();
    },
    onError: (error) => {
      showAlert("Could not rename table", error instanceof Error ? error.message : "Rename failed.");
    },
  });
  const addPlayerMutation = useMutation({
    mutationFn: addSessionPlayer,
    onSuccess: async () => {
      await clearCacheByPrefix();
      await queryClient.invalidateQueries();
    },
    onError: (error) => {
      showAlert("Could not add player", error instanceof Error ? error.message : "Roster update failed.");
    },
  });
  const setPlayerStatusMutation = useMutation({
    mutationFn: setSessionPlayerStatus,
    onSuccess: async () => {
      await clearCacheByPrefix();
      await queryClient.invalidateQueries();
    },
    onError: (error) => {
      showAlert("Could not update player", error instanceof Error ? error.message : "Roster update failed.");
    },
  });
  const setEloAwareSchedulingMutation = useMutation({
    mutationFn: setSessionEloAwareScheduling,
    onSuccess: async () => {
      await clearCacheByPrefix();
      await queryClient.invalidateQueries();
    },
    onError: (error) => {
      showAlert("Could not update session settings", error instanceof Error ? error.message : "Update failed.");
    },
  });

  const detail = sessionQuery.data;
  const isBusy =
    startMutation.isPending ||
    recordMutation.isPending ||
    correctMutation.isPending ||
    completeMutation.isPending ||
    renameTableMutation.isPending ||
    addPlayerMutation.isPending ||
    setPlayerStatusMutation.isPending ||
    setEloAwareSchedulingMutation.isPending;
  const activeTableCount = detail?.session.active_table_count ?? 0;
  const activePlayerIds = useMemo(
    () =>
      (detail?.tables ?? [])
        .filter((table) => table.is_active)
        .flatMap((table) => [table.player1_id, table.player2_id])
        .filter((playerId): playerId is string => Boolean(playerId)),
    [detail?.tables]
  );
  const addablePlayers = useMemo(() => {
    if (!detail || !playersQuery.data) {
      return [];
    }

    const sessionPlayerIds = new Set(detail.players.map((player) => player.player_id));
    return playersQuery.data.filter(
      (player) => player.status === "active" && !sessionPlayerIds.has(player.id),
    );
  }, [detail, playersQuery.data]);
  const tableLabelByNumber = useMemo(
    () => Object.fromEntries((detail?.tables ?? []).map((table) => [table.table_number, currentTableLabel(table.table_name, table.table_number)])),
    [detail?.tables]
  );

  const tableSuggestionsByTable = useMemo(() => {
    if (!detail) {
      return {};
    }

    return detail.tableSuggestions.reduce<Record<string, SessionTableSuggestionRow[]>>((accumulator, suggestion) => {
      const key = String(suggestion.table_number);
      accumulator[key] = [...(accumulator[key] ?? []), suggestion];
      return accumulator;
    }, {});
  }, [detail]);
  const expectedNextByTable = useMemo(() => {
    if (!detail) {
      return {};
    }

    return Object.fromEntries(buildExpectedNextByTable({
      completedEncounters: detail.completedEncounters,
      eloAwareScheduling: detail.session.elo_aware_scheduling,
      players: detail.players,
      tables: detail.tables,
    }).map((entry) => [entry.tableNumber, entry.suggestion]));
  }, [detail]);

  const allowsEditing = Boolean(detail && detail.session.status === "active");

  const backButton = (
    <Pressable onPress={handleBack} className="self-start bg-surface border border-border rounded-xl px-3 py-2 mb-2">
      <Text className="text-text-secondary font-semibold text-sm">← Back</Text>
    </Pressable>
  );

  return (
    <PageLayout>
      <PageHeader
        title={detail?.session.title ?? "Session"}
        subtitle={
          detail
            ? `${detail.session.active_table_count}/${detail.session.table_count} busy · ${detail.session.completed_encounter_count} done`
            : undefined
        }
        backButton={backButton}
        action={
          allowsEditing ? (
            <Button
              variant="secondary"
              size="sm"
              disabled={isBusy || activeTableCount > 0}
              onPress={() => confirmArchiveSession(() => completeMutation.mutate())}
            >
              End session
            </Button>
          ) : undefined
        }
      />

      <PageScroll>
        {sessionQuery.isLoading ? (
          <><SkeletonCard lines={3} /><SkeletonCard /><SkeletonCard /></>
        ) : sessionQuery.isError || !detail ? (
          <Text className="text-text-secondary text-sm py-5">Could not load this session.</Text>
        ) : (
          <View className="gap-3">
            <Text className="text-text font-bold text-lg mt-2">⚙️ Defaults</Text>
            <View className="bg-surface border border-border rounded-2xl p-4 gap-2">
              <Text className="text-text font-semibold text-sm">
                {detail.session.table_count} tables · {formatSeriesFormat(detail.session.default_target_wins, detail.session.default_max_games)}
              </Text>
              <View className="flex-row items-center justify-between gap-3">
                <View className="shrink pr-3">
                  <Text className="text-text-secondary text-sm font-semibold">Elo-aware scheduling</Text>
                  <Text className="text-text-muted text-xs">
                    {detail.session.elo_aware_scheduling ? "On" : "Off"}
                  </Text>
                </View>
                <Switch
                  disabled={!allowsEditing || !isAdmin || isBusy}
                  ios_backgroundColor="#d9dee8"
                  onValueChange={(enabled) =>
                    setEloAwareSchedulingMutation.mutate({
                      enabled,
                      sessionId,
                    })
                  }
                  thumbColor="#ffffff"
                  trackColor={{ false: "#d9dee8", true: "#6366f1" }}
                  value={detail.session.elo_aware_scheduling}
                />
              </View>
            </View>

            <Text className="text-text font-bold text-lg mt-1">🏓 Tables</Text>
            {detail.tables.map((table) => (
              <ActiveTableCard
                key={table.table_number}
                allowsResults={allowsEditing}
                canRename={isAdmin}
                expectedNext={expectedNextByTable[table.table_number] ?? null}
                isBusy={isBusy}
                onStartSuggested={({ pairingId, tableNumber }) => startMutation.mutate({ pairingId, sessionId, tableNumber })}
                onRecord={(payload) => recordMutation.mutate(payload)}
                onRename={setRenamingTable}
                suggestedOptions={tableSuggestionsByTable[String(table.table_number)] ?? []}
                table={table}
              />
            ))}

            <SessionRosterEditor
              activePlayerIds={activePlayerIds}
              addablePlayers={addablePlayers}
              allowsEditing={allowsEditing && isAdmin}
              isBusy={isBusy}
              onAddPlayer={(playerId) => addPlayerMutation.mutate({ playerId, sessionId })}
              onSetPlayerStatus={(playerId, status) =>
                setPlayerStatusMutation.mutate({ playerId, sessionId, status })
              }
              players={detail.players}
            />

            <Text className="text-text font-bold text-lg mt-2">✅ Completed</Text>
            {detail.completedEncounters.length === 0 ? (
              <Text className="text-text-muted text-sm py-1">No completed encounters yet.</Text>
            ) : (
              detail.completedEncounters.map((encounter) => (
                <CompletedEncounterCard
                  key={encounter.id}
                  allowsCorrections={allowsEditing}
                  encounter={encounter}
                  isBusy={isBusy}
                  onCorrect={setCorrectionEncounter}
                  tableLabel={tableLabelByNumber[encounter.table_number] ?? defaultTableLabel(encounter.table_number)}
                />
              ))
            )}
          </View>
        )}
      </PageScroll>

      <CorrectionDialog
        encounter={correctionEncounter}
        isSubmitting={correctMutation.isPending}
        onClose={() => setCorrectionEncounter(null)}
        onSubmit={(payload) => correctMutation.mutate(payload)}
      />
      <SessionTableRenameDialog
        isSubmitting={renameTableMutation.isPending}
        onClose={() => setRenamingTable(null)}
        onReset={(table) => renameTableMutation.mutate({ sessionId, tableNumber: table.table_number })}
        onSubmit={({ tableName, tableNumber }) => renameTableMutation.mutate({ sessionId, tableName, tableNumber })}
        table={renamingTable}
      />
    </PageLayout>
  );
}
