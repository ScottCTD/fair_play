/*
CALLING SPEC:
  import { SessionDetailScreen } from "@/features/sessions/SessionDetailScreen";

  <SessionDetailScreen sessionId="..." />

UI behavior:
  - Shows one live session with roster, table cards, next-up suggestions, and completed encounters.
  - Lets anyone on the live floor start tables, record outcomes, and correct completed encounters while the session is active.
*/

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import { Switch } from "react-native";

import { Button } from "@/components/ui/Button";
import { PageHeader, PageLayout, PageScroll } from "@/components/ui/PageLayout";
import { SkeletonCard } from "@/components/ui/Skeleton";
import { useAuth } from "@/features/auth/AuthProvider";
import { listPlayers } from "@/features/players/player-service";
import { SessionRosterEditor } from "@/features/sessions/SessionRosterEditor";
import {
  ActiveTableCard,
  CompletedEncounterCard,
  CorrectionDialog,
  confirmArchiveSession,
} from "@/features/sessions/SessionDetailParts";
import { SessionTableRenameDialog } from "@/features/sessions/SessionTableRenameDialog";
import { currentTableLabel, defaultTableLabel } from "@/features/sessions/session-table-labels";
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
import { formatSeriesFormat } from "@/features/shared/format";
import { showAlert } from "@/features/shared/feedback";
import { clearCacheByPrefix } from "@/lib/cache";
import { View, Text, Pressable } from "@/tw";
import type { SessionEncounterRow, SessionTableRow, SessionTableSuggestionRow } from "@/features/shared/types";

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
