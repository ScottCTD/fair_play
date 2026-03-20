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
import { Alert, Platform } from "react-native";

import { Button } from "@/components/ui/Button";
import { getPlayerColor } from "@/components/ui/Avatar";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { PageHeader, PageLayout, PageScroll } from "@/components/ui/PageLayout";
import { SkeletonCard } from "@/components/ui/Skeleton";
import { useAuth } from "@/features/auth/AuthProvider";
import {
  completeSession,
  correctSessionEncounter,
  getSessionDetail,
  renameSessionTable,
  recordSessionEncounter,
  startSessionEncounter,
} from "@/features/sessions/session-service";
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
  SessionSummaryRow,
  SessionTableRow,
} from "@/features/shared/types";

const FORMAT_OPTIONS = [
  { label: "BO1", targetWins: 1, maxGames: 1 },
  { label: "BO3", targetWins: 2, maxGames: 3 },
  { label: "BO5", targetWins: 3, maxGames: 5 },
] as const;

function formatCoverage(session: SessionSummaryRow) {
  return `${session.covered_pair_count}/${session.unique_pair_count} pairs covered`;
}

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

function suggestionSubtitle(suggestion: SessionSuggestionRow) {
  if (suggestion.completed_count === 0) return "Fresh pair";
  return `Repeat #${suggestion.completed_count + 1}`;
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
    <View className="flex-row flex-wrap gap-2">
      {FORMAT_OPTIONS.map((option) => {
        const selected = option.label === selectedLabel;
        return (
          <Pressable
            key={option.label}
            disabled={disabled}
            onPress={() => onSelect(option.label)}
            className={[
              "px-3 py-2 rounded-xl border",
              selected ? "bg-brand-soft border-brand" : "bg-surface-raised border-border",
              disabled ? "opacity-40" : "",
            ].join(" ")}
          >
            <Text className={selected ? "text-brand font-bold text-xs" : "text-text-secondary font-semibold text-xs"}>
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
  isBusy,
  onRecord,
  onRename,
  table,
}: {
  allowsResults: boolean;
  canRename: boolean;
  isBusy: boolean;
  onRecord: (payload: {
    encounterId: string;
    maxGames: number;
    outcome: EncounterOutcome;
    targetWins: number;
    winnerPlayerId?: string | null;
  }) => void;
  onRename: (table: SessionTableRow) => void;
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
  const selectedFormat = FORMAT_OPTIONS.find((o) => o.label === selectedLabel) ?? FORMAT_OPTIONS[0];
  const player1Accent = table.player1_id ? playerAccentStyle(table.player1_id) : null;
  const player2Accent = table.player2_id ? playerAccentStyle(table.player2_id) : null;

  if (!table.is_active || !table.encounter_id) {
    return (
      <View className="bg-surface border border-border rounded-2xl p-4 gap-2">
        <View className="flex-row items-center flex-wrap gap-1.5">
          <Text className="text-text font-bold text-base">{currentTableLabel(table.table_name, table.table_number)}</Text>
          {canRename ? <TableRenameButton disabled={isBusy} onPress={() => onRename(table)} /> : null}
        </View>
        <Text className="text-text-secondary text-sm">Open now</Text>
      </View>
    );
  }

  return (
    <View className="bg-surface border border-brand/30 rounded-2xl p-4 gap-3">
      <View className="flex-row justify-between items-start gap-3">
        <View className="gap-1">
          <View className="flex-row items-center flex-wrap gap-1.5">
            <Text className="text-text font-bold text-base">{currentTableLabel(table.table_name, table.table_number)}</Text>
            {canRename ? <TableRenameButton disabled={isBusy} onPress={() => onRename(table)} /> : null}
          </View>
          <Text className="text-text-secondary text-sm">
            {defaultTableLabel(table.table_number)} · Encounter {table.encounter_number} · {formatSeriesFormat(selectedFormat.targetWins, selectedFormat.maxGames)}
          </Text>
        </View>
        <View className="items-end gap-2">
          <Text className="text-brand font-bold text-xs uppercase">Live</Text>
        </View>
      </View>

        <View className="gap-1">
          <MatchupPills
            leftAccent={player1Accent}
            leftName={table.player1_name ?? "Player 1"}
            rightAccent={player2Accent}
            rightName={table.player2_name ?? "Player 2"}
          />
        </View>

      {allowsResults && (
        <View className="gap-2">
          <Text className="text-text-muted text-xs font-semibold uppercase tracking-wide">Format</Text>
          <FormatButtons disabled={isBusy} onSelect={setSelectedLabel} selectedLabel={selectedLabel} />
        </View>
      )}

      {allowsResults ? (
        <View className="flex-row flex-wrap gap-2">
          <Pressable
            disabled={isBusy}
            onPress={() => onRecord({ encounterId: table.encounter_id!, maxGames: selectedFormat.maxGames, outcome: "player1_win", targetWins: selectedFormat.targetWins, winnerPlayerId: table.player1_id })}
            className={["px-3 py-2 rounded-xl border", isBusy ? "opacity-40" : ""].join(" ")}
            style={player1Accent ? { backgroundColor: player1Accent.backgroundColor, borderColor: player1Accent.borderColor } : undefined}
          >
            <Text className="font-bold text-sm" style={player1Accent ? { color: player1Accent.color } : undefined}>
              {table.player1_name} won
            </Text>
          </Pressable>
          <Pressable
            disabled={isBusy}
            onPress={() => onRecord({ encounterId: table.encounter_id!, maxGames: selectedFormat.maxGames, outcome: "player2_win", targetWins: selectedFormat.targetWins, winnerPlayerId: table.player2_id })}
            className={["px-3 py-2 rounded-xl border", isBusy ? "opacity-40" : ""].join(" ")}
            style={player2Accent ? { backgroundColor: player2Accent.backgroundColor, borderColor: player2Accent.borderColor } : undefined}
          >
            <Text className="font-bold text-sm" style={player2Accent ? { color: player2Accent.color } : undefined}>
              {table.player2_name} won
            </Text>
          </Pressable>
          <Pressable
            disabled={isBusy}
            onPress={() => onRecord({ encounterId: table.encounter_id!, maxGames: selectedFormat.maxGames, outcome: "tie", targetWins: selectedFormat.targetWins })}
            className={["px-3 py-2 rounded-xl border bg-surface border-border", isBusy ? "opacity-40" : ""].join(" ")}
          >
            <Text className="text-brand font-bold text-sm">Tie</Text>
          </Pressable>
          <Button size="sm" variant="secondary" disabled={isBusy} onPress={() => onRecord({ encounterId: table.encounter_id!, maxGames: selectedFormat.maxGames, outcome: "void", targetWins: selectedFormat.targetWins })}>
            Void
          </Button>
        </View>
      ) : (
        <Text className="text-text-secondary text-sm">Read-only while other editors run the floor.</Text>
      )}
    </View>
  );
}

function RenameTableDialog({
  isSubmitting,
  onClose,
  onReset,
  onSubmit,
  table,
}: {
  isSubmitting: boolean;
  onClose: () => void;
  onReset: (table: SessionTableRow) => void;
  onSubmit: (payload: { tableName: string; tableNumber: number }) => void;
  table: SessionTableRow | null;
}) {
  const [tableName, setTableName] = useState("");

  React.useEffect(() => {
    setTableName(table?.table_name ?? "");
  }, [table?.session_id, table?.table_number, table?.table_name]);

  if (!table) return null;

  const trimmedName = tableName.trim();
  const defaultLabel = defaultTableLabel(table.table_number);
  const currentLabel = currentTableLabel(table.table_name, table.table_number);
  const canSave = !isSubmitting && trimmedName.length > 0 && trimmedName !== currentLabel;
  const canReset = !isSubmitting && currentLabel !== defaultLabel;

  return (
    <Dialog visible={Boolean(table)} onClose={onClose} title="Rename table">
      <Text className="text-text-secondary text-sm">{defaultLabel}</Text>
      <Input
        label="Table name"
        value={tableName}
        onChangeText={setTableName}
        placeholder={defaultLabel}
      />
      <Text className="text-text-muted text-xs">
        Give this table a custom label for the current session, or reset it back to the default numbering.
      </Text>
      <View className="flex-row gap-3 pt-1">
        <Button variant="secondary" fullWidth onPress={onClose}>
          Cancel
        </Button>
        <Button variant="ghost" disabled={!canReset} fullWidth onPress={() => onReset(table)}>
          Reset
        </Button>
        <Button disabled={!canSave} loading={isSubmitting} fullWidth onPress={() => canSave && onSubmit({ tableName: trimmedName, tableNumber: table.table_number })}>
          Save
        </Button>
      </View>
    </Dialog>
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
      <Text className="text-text-secondary text-sm">
        {encounter.player1_name} vs {encounter.player2_name}
      </Text>

      <View className="gap-2">
        <Text className="text-text-muted text-xs font-semibold uppercase tracking-wide">Format</Text>
        <FormatButtons disabled={isSubmitting} onSelect={setSelectedLabel} selectedLabel={selectedLabel} />
      </View>

      <Input label="Reason (optional)" value={reason} onChangeText={setReason} placeholder="Mistyped winner, table replayed, etc." />

      <View className="flex-row flex-wrap gap-2">
        <Button size="sm" disabled={isSubmitting} onPress={() => onSubmit({ encounterId: encounter.id, maxGames: selectedFormat.maxGames, outcome: "player1_win", reason, targetWins: selectedFormat.targetWins, winnerPlayerId: encounter.player1_id })}>
          {encounter.player1_name} won
        </Button>
        <Button size="sm" disabled={isSubmitting} onPress={() => onSubmit({ encounterId: encounter.id, maxGames: selectedFormat.maxGames, outcome: "tie", reason, targetWins: selectedFormat.targetWins })}>
          Tie
        </Button>
        <Button size="sm" variant="secondary" disabled={isSubmitting} onPress={() => onSubmit({ encounterId: encounter.id, maxGames: selectedFormat.maxGames, outcome: "void", reason, targetWins: selectedFormat.targetWins })}>
          Void
        </Button>
        <Button size="sm" disabled={isSubmitting} onPress={() => onSubmit({ encounterId: encounter.id, maxGames: selectedFormat.maxGames, outcome: "player2_win", reason, targetWins: selectedFormat.targetWins, winnerPlayerId: encounter.player2_id })}>
          {encounter.player2_name} won
        </Button>
      </View>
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

  const detail = sessionQuery.data;
  const isBusy = startMutation.isPending || recordMutation.isPending || correctMutation.isPending || completeMutation.isPending || renameTableMutation.isPending;
  const activeTableCount = detail?.session.active_table_count ?? 0;
  const tableLabelByNumber = useMemo(
    () => Object.fromEntries((detail?.tables ?? []).map((table) => [table.table_number, currentTableLabel(table.table_name, table.table_number)])),
    [detail?.tables]
  );

  const openTables = useMemo(
    () => (detail?.tables ?? []).filter((table) => !table.is_active),
    [detail?.tables]
  );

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
            ? `${formatCoverage(detail.session)} · ${detail.session.active_table_count}/${detail.session.table_count} busy · ${detail.session.completed_encounter_count} done`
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
            <Text className="text-text font-bold text-lg mt-1">Tables</Text>
            {detail.tables.map((table) => (
              <ActiveTableCard
                key={table.table_number}
                allowsResults={allowsEditing}
                canRename={isAdmin}
                isBusy={isBusy}
                onRecord={(payload) => recordMutation.mutate(payload)}
                onRename={setRenamingTable}
                table={table}
              />
            ))}

            <Text className="text-text font-bold text-lg mt-2">Next up</Text>
            {detail.suggestions.length === 0 ? (
              <Text className="text-text-muted text-sm py-1">
                {openTables.length === 0 ? "All tables are busy right now." : "No eligible pair available until a table finishes."}
              </Text>
            ) : (
              detail.suggestions.slice(0, 6).map((suggestion) => (
                <View key={suggestion.pairing_id} className="bg-surface border border-border rounded-2xl p-4 gap-3">
                  <View className="gap-1">
                    <MatchupPills
                      leftAccent={playerAccentStyle(suggestion.player1_id)}
                      leftName={suggestion.player1_name}
                      rightAccent={playerAccentStyle(suggestion.player2_id)}
                      rightName={suggestion.player2_name}
                    />
                    <Text className="text-text-muted text-xs">
                      #{suggestion.suggestion_rank} · {suggestionSubtitle(suggestion)}
                    </Text>
                  </View>
                  {allowsEditing && openTables.length > 0 ? (
                    <View className="flex-row flex-wrap gap-2">
                      {openTables.map((table) => (
                        <Button
                          key={table.table_number}
                          size="sm"
                          variant={suggestion.suggestion_rank === 1 ? "primary" : "secondary"}
                          disabled={isBusy}
                          onPress={() => startMutation.mutate({ pairingId: suggestion.pairing_id, sessionId, tableNumber: table.table_number })}
                        >
                          Use {currentTableLabel(table.table_name, table.table_number)}
                        </Button>
                      ))}
                    </View>
                  ) : (
                    <Text className="text-text-secondary text-sm">Waiting for an open table.</Text>
                  )}
                </View>
              ))
            )}

            <Text className="text-text font-bold text-lg mt-2">Completed</Text>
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

            <Text className="text-text font-bold text-lg mt-2">Defaults</Text>
            <View className="bg-surface border border-border rounded-2xl p-4 gap-2">
              <Text className="text-text font-semibold text-sm">
                {detail.session.table_count} tables · {formatSeriesFormat(detail.session.default_target_wins, detail.session.default_max_games)}
              </Text>
              <Text className="text-text-secondary text-sm">{formatCoverage(detail.session)}</Text>
              {allowsEditing && activeTableCount > 0 ? (
                <Text className="text-text-muted text-sm">
                  End session unlocks after you record the {activeTableCount} active table{activeTableCount === 1 ? "" : "s"}.
                </Text>
              ) : null}
            </View>

            <Text className="text-text font-bold text-lg mt-2">Roster</Text>
            <View className="bg-surface border border-border rounded-2xl p-4 gap-3">
              <View className="flex-row flex-wrap gap-2">
                {detail.players.map((player) => (
                  <View key={player.player_id} className="bg-surface-raised border border-border rounded-xl px-3 py-2 gap-0.5" style={{ minWidth: "46%" }}>
                    <Text className="text-text font-bold text-sm">{player.display_name}</Text>
                    <Text className="text-text-muted text-xs">Elo {player.rating}</Text>
                  </View>
                ))}
              </View>
            </View>
          </View>
        )}
      </PageScroll>

      <CorrectionDialog
        encounter={correctionEncounter}
        isSubmitting={correctMutation.isPending}
        onClose={() => setCorrectionEncounter(null)}
        onSubmit={(payload) => correctMutation.mutate(payload)}
      />
      <RenameTableDialog
        isSubmitting={renameTableMutation.isPending}
        onClose={() => setRenamingTable(null)}
        onReset={(table) => renameTableMutation.mutate({ sessionId, tableNumber: table.table_number })}
        onSubmit={({ tableName, tableNumber }) => renameTableMutation.mutate({ sessionId, tableName, tableNumber })}
        table={renamingTable}
      />
    </PageLayout>
  );
}
