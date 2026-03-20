/*
CALLING SPEC:
  import { SessionsScreen } from "@/features/sessions/SessionsScreen";

  <SessionsScreen />

UI behavior:
  - Lists active and historical sessions.
  - Lets approved members create new sessions using the shared player roster.
*/

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import Colors from "@/constants/colors";
import { useAuth } from "@/features/auth/AuthProvider";
import { listPlayers } from "@/features/players/player-service";
import { listSessions, createSession } from "@/features/sessions/session-service";
import { showAlert } from "@/features/shared/feedback";
import { OverlayDialog } from "@/features/shared/OverlayDialog";
import {
  PAGE_MAX_WIDTH,
  ResponsiveInset,
  ResponsiveScrollView,
  useResponsiveLayout,
} from "@/features/shared/responsive";
import type { PlayerRow, SessionSummaryRow } from "@/features/shared/types";

const C = Colors.light;

function activeSessionListMeta(session: SessionSummaryRow) {
  if (session.matches_per_round <= 0) {
    return `${session.player_count} players · ${session.resolved_matches} results (all rounds)`;
  }
  return `${session.player_count} players · Round ${session.current_round_number} · ${session.resolved_in_current_round}/${session.matches_per_round} this round · ${session.resolved_matches} results (all rounds)`;
}

function CreateSessionModal({
  isSubmitting,
  onClose,
  onSubmit,
  players,
  visible,
}: {
  isSubmitting: boolean;
  onClose: () => void;
  onSubmit: (title: string, playerIds: string[]) => void;
  players: PlayerRow[];
  visible: boolean;
}) {
  const { isDesktop } = useResponsiveLayout();
  const [title, setTitle] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const trimmedTitle = title.trim();
  const hasValidRoster = selectedIds.length >= 3 && selectedIds.length <= 8;
  const canSubmit = !isSubmitting && trimmedTitle.length > 0 && hasValidRoster;

  useEffect(() => {
    if (!visible) {
      setTitle("");
      setSelectedIds([]);
    }
  }, [visible]);

  const toggleSelection = (playerId: string) => {
    setSelectedIds((current) =>
      current.includes(playerId)
        ? current.filter((value) => value !== playerId)
        : [...current, playerId]
    );
  };

  return (
    <OverlayDialog isDesktop={isDesktop} onRequestClose={onClose} visible={visible}>
      <Text style={styles.modalTitle}>Create session</Text>
      <Text style={styles.modalSubtitle}>
        Pick 3 to 8 players. The app will generate a round-robin order automatically.
      </Text>

      <TextInput
        onChangeText={setTitle}
        placeholder="Friday Night Ladder"
        placeholderTextColor={C.textMuted}
        style={styles.input}
        value={title}
      />

      <ScrollView style={styles.modalList}>
        {players.map((player) => {
          const isSelected = selectedIds.includes(player.id);
          return (
            <Pressable
              key={player.id}
              onPress={() => toggleSelection(player.id)}
              style={[styles.playerOption, isSelected && styles.playerOptionSelected]}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.playerOptionName}>{player.display_name}</Text>
                <Text style={styles.playerOptionMeta}>Elo {player.rating}</Text>
              </View>
              <Text style={styles.playerOptionCheck}>{isSelected ? "Selected" : "Tap"}</Text>
            </Pressable>
          );
        })}
        {players.length === 0 && (
          <Text style={styles.emptyText}>
            No active players are available yet. Add players from the Players tab first.
          </Text>
        )}
      </ScrollView>

      <View style={styles.modalActions}>
        <Pressable onPress={onClose} style={styles.secondaryButton}>
          <Text style={styles.secondaryButtonText}>Cancel</Text>
        </Pressable>
        <Pressable
          disabled={!canSubmit}
          onPress={() => onSubmit(trimmedTitle, selectedIds)}
          style={[styles.primaryButton, !canSubmit && styles.primaryButtonDisabled]}
        >
          <Text style={styles.primaryButtonText}>{isSubmitting ? "Creating..." : "Create"}</Text>
        </Pressable>
      </View>
      <Text style={styles.modalHint}>
        {trimmedTitle.length === 0
          ? "Enter a session title."
          : !hasValidRoster
            ? "Select 3 to 8 players to continue."
            : "Ready to create the session."}
      </Text>
    </OverlayDialog>
  );
}

export function SessionsScreen() {
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const router = useRouter();
  const { canManageClub } = useAuth();
  const { isDesktop } = useResponsiveLayout();
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  const sessionsQuery = useQuery({
    queryKey: ["sessions"],
    queryFn: listSessions,
  });
  const playersQuery = useQuery({
    queryKey: ["players"],
    queryFn: listPlayers,
  });
  const activePlayers = useMemo(
    () => (playersQuery.data ?? []).filter((player) => player.status === "active"),
    [playersQuery.data]
  );
  const canOpenCreateSession = canManageClub && activePlayers.length >= 3;

  const createSessionMutation = useMutation({
    mutationFn: createSession,
    onSuccess: async (sessionId) => {
      setIsCreateModalOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["sessions"] });
      router.push({
        pathname: "/sessions/[id]",
        params: { id: sessionId },
      } as const);
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : "Session creation failed.";
      showAlert("Could not create session", message);
    },
  });

  const sessions = sessionsQuery.data ?? [];
  const activeSessions = useMemo(
    () => sessions.filter((session) => session.status === "active"),
    [sessions]
  );
  const archivedSessions = useMemo(
    () => sessions.filter((session) => session.status !== "active"),
    [sessions]
  );
  const sessionTotals = useMemo(
    () => ({
      active: activeSessions.length,
      archived: archivedSessions.length,
      totalPlayers: activePlayers.length,
    }),
    [activePlayers.length, activeSessions.length, archivedSessions.length]
  );

  const handleCreate = (title: string, playerIds: string[]) => {
    if (!title.trim()) {
      showAlert("Missing title", "Enter a session title.");
      return;
    }
    if (playerIds.length < 3 || playerIds.length > 8) {
      showAlert("Invalid roster", "Pick between 3 and 8 players.");
      return;
    }
    createSessionMutation.mutate({ title, playerIds });
  };

  return (
    <View style={[styles.screen, { paddingTop: Math.max(insets.top, 16) }]}>
      <ResponsiveInset maxWidth={PAGE_MAX_WIDTH}>
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Sessions</Text>
            <Text style={styles.headerSubtitle}>
              Weekly round robins that feed one shared Elo ladder.
            </Text>
          </View>

          {canManageClub && (
            <Pressable
              disabled={!canOpenCreateSession}
              onPress={() => setIsCreateModalOpen(true)}
              style={[styles.primaryHeaderButton, !canOpenCreateSession && styles.primaryHeaderButtonDisabled]}
            >
              <Text style={styles.primaryHeaderButtonText}>New session</Text>
            </Pressable>
          )}
        </View>
      </ResponsiveInset>

      <ResponsiveScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 96 }}
        contentStyle={[styles.content, isDesktop && styles.contentDesktop]}
        maxWidth={PAGE_MAX_WIDTH}
        showsVerticalScrollIndicator={false}
      >
        {isDesktop ? (
          <View style={styles.desktopGrid}>
            <View style={styles.mainColumn}>
              {!canManageClub && (
                <View style={styles.lockedCard}>
                  <Text style={styles.lockedTitle}>Viewing mode</Text>
                  <Text style={styles.lockedBody}>
                    You can see all sessions, but only approved members can create new sessions and
                    enter results.
                  </Text>
                </View>
              )}

              {canManageClub && activePlayers.length < 3 && (
                <View style={styles.emptyRosterCard}>
                  <Text style={styles.emptyRosterTitle}>Need more players</Text>
                  <Text style={styles.emptyRosterBody}>
                    Add at least three active players from the Players tab before starting a new session.
                  </Text>
                </View>
              )}

              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>Active sessions</Text>
                <Text style={styles.sectionMeta}>{sessionTotals.active} live</Text>
              </View>
              {sessionsQuery.isLoading ? (
                <Text style={styles.stateText}>Loading sessions...</Text>
              ) : activeSessions.length === 0 ? (
                <Text style={styles.stateText}>No active sessions.</Text>
              ) : (
                <View style={styles.sessionList}>
                  {activeSessions.map((session) => (
                    <Pressable
                      key={session.id}
                      onPress={() =>
                        router.push({
                          pathname: "/sessions/[id]",
                          params: { id: session.id },
                        } as const)
                      }
                      style={styles.sessionCard}
                    >
                      <View style={{ flex: 1, gap: 4 }}>
                        <Text style={styles.sessionTitle}>{session.title}</Text>
                        <Text style={styles.sessionMeta}>{activeSessionListMeta(session)}</Text>
                      </View>
                      <Text style={styles.statusPill}>Live</Text>
                    </Pressable>
                  ))}
                </View>
              )}

              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>History</Text>
                <Text style={styles.sectionMeta}>{sessionTotals.archived} archived</Text>
              </View>
              {archivedSessions.length === 0 ? (
                <Text style={styles.stateText}>No archived sessions yet.</Text>
              ) : (
                <View style={styles.sessionList}>
                  {archivedSessions.map((session) => (
                    <Pressable
                      key={session.id}
                      onPress={() =>
                        router.push({
                          pathname: "/sessions/[id]",
                          params: { id: session.id },
                        } as const)
                      }
                      style={styles.sessionCard}
                    >
                      <View style={{ flex: 1, gap: 4 }}>
                        <Text style={styles.sessionTitle}>{session.title}</Text>
                        <Text style={styles.sessionMeta}>
                          {session.player_count} players · {session.total_matches} matches
                        </Text>
                      </View>
                      <Text style={[styles.statusPill, styles.statusPillMuted]}>{session.status}</Text>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>

            <View style={styles.sidebar}>
              <View style={styles.summaryCard}>
                <Text style={styles.summaryKicker}>Club snapshot</Text>
                <Text style={styles.summaryTitle}>Session volume</Text>
                <View style={styles.summaryGrid}>
                  <View style={styles.summaryMetric}>
                    <Text style={styles.summaryValue}>{sessionTotals.active}</Text>
                    <Text style={styles.summaryLabel}>Active</Text>
                  </View>
                  <View style={styles.summaryMetric}>
                    <Text style={styles.summaryValue}>{sessionTotals.archived}</Text>
                    <Text style={styles.summaryLabel}>Archived</Text>
                  </View>
                  <View style={styles.summaryMetric}>
                    <Text style={styles.summaryValue}>{sessionTotals.totalPlayers}</Text>
                    <Text style={styles.summaryLabel}>Available players</Text>
                  </View>
                </View>
              </View>

              <View style={styles.summaryCard}>
                <Text style={styles.summaryKicker}>Workflow</Text>
                <Text style={styles.summaryBody}>
                  Approved members can open the create-session dialog, select 3 to 8 active players,
                  and the backend will generate the round-robin fixture list.
                </Text>
                {!canManageClub && (
                  <Text style={styles.summaryBody}>
                    You can still browse the full session history, but result entry stays locked until
                    your player access is approved.
                  </Text>
                )}
              </View>
            </View>
          </View>
        ) : (
          <>
            {!canManageClub && (
              <View style={styles.lockedCard}>
                <Text style={styles.lockedTitle}>Viewing mode</Text>
                <Text style={styles.lockedBody}>
                  You can see all sessions, but only approved members can create new sessions and enter
                  results.
                </Text>
              </View>
            )}

            {canManageClub && activePlayers.length < 3 && (
              <View style={styles.emptyRosterCard}>
                <Text style={styles.emptyRosterTitle}>Need more players</Text>
                <Text style={styles.emptyRosterBody}>
                  Add at least three active players from the Players tab before starting a new session.
                </Text>
              </View>
            )}

            <Text style={styles.sectionTitle}>Active sessions</Text>
            {sessionsQuery.isLoading ? (
              <Text style={styles.stateText}>Loading sessions...</Text>
            ) : activeSessions.length === 0 ? (
              <Text style={styles.stateText}>No active sessions.</Text>
            ) : (
              activeSessions.map((session) => (
                <Pressable
                  key={session.id}
                  onPress={() =>
                    router.push({
                      pathname: "/sessions/[id]",
                      params: { id: session.id },
                    } as const)
                  }
                  style={styles.sessionCard}
                >
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={styles.sessionTitle}>{session.title}</Text>
                    <Text style={styles.sessionMeta}>{activeSessionListMeta(session)}</Text>
                  </View>
                  <Text style={styles.statusPill}>Live</Text>
                </Pressable>
              ))
            )}

            <Text style={styles.sectionTitle}>History</Text>
            {archivedSessions.length === 0 ? (
              <Text style={styles.stateText}>No archived sessions yet.</Text>
            ) : (
              archivedSessions.map((session) => (
                <Pressable
                  key={session.id}
                  onPress={() =>
                    router.push({
                      pathname: "/sessions/[id]",
                      params: { id: session.id },
                    } as const)
                  }
                  style={styles.sessionCard}
                >
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={styles.sessionTitle}>{session.title}</Text>
                    <Text style={styles.sessionMeta}>
                      {session.player_count} players · {session.total_matches} matches
                    </Text>
                  </View>
                  <Text style={[styles.statusPill, styles.statusPillMuted]}>{session.status}</Text>
                </Pressable>
              ))
            )}
          </>
        )}
      </ResponsiveScrollView>

      <CreateSessionModal
        isSubmitting={createSessionMutation.isPending}
        onClose={() => setIsCreateModalOpen(false)}
        onSubmit={handleCreate}
        players={activePlayers}
        visible={isCreateModalOpen}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: C.background,
  },
  header: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  headerTitle: {
    color: C.text,
    fontFamily: "Inter_700Bold",
    fontSize: 24,
  },
  headerSubtitle: {
    color: C.textSecondary,
    fontFamily: "Inter_400Regular",
    fontSize: 13,
  },
  primaryHeaderButton: {
    backgroundColor: C.tint,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  primaryHeaderButtonDisabled: {
    backgroundColor: C.textMuted,
  },
  primaryHeaderButtonText: {
    color: "#FFFFFF",
    fontFamily: "Inter_700Bold",
    fontSize: 13,
  },
  content: {
    gap: 12,
  },
  contentDesktop: {
    flexDirection: "row",
    gap: 16,
  },
  desktopGrid: {
    flexDirection: "row",
    gap: 16,
  },
  mainColumn: {
    flex: 1.45,
    gap: 12,
    minWidth: 0,
  },
  sidebar: {
    flex: 0.8,
    gap: 12,
    minWidth: 320,
  },
  sessionList: {
    gap: 12,
  },
  lockedCard: {
    backgroundColor: "#F1F7FF",
    borderColor: "#0A84FF33",
    borderRadius: 18,
    borderWidth: 1,
    gap: 8,
    padding: 18,
  },
  lockedTitle: {
    color: C.text,
    fontFamily: "Inter_700Bold",
    fontSize: 16,
  },
  lockedBody: {
    color: C.textSecondary,
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    lineHeight: 20,
  },
  emptyRosterCard: {
    backgroundColor: "#FFF6E7",
    borderColor: "#FFD60A55",
    borderRadius: 18,
    borderWidth: 1,
    gap: 8,
    padding: 18,
  },
  emptyRosterTitle: {
    color: C.text,
    fontFamily: "Inter_700Bold",
    fontSize: 16,
  },
  emptyRosterBody: {
    color: C.textSecondary,
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    lineHeight: 20,
  },
  sectionHeader: {
    alignItems: "baseline",
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 4,
  },
  sectionTitle: {
    color: C.text,
    fontFamily: "Inter_700Bold",
    fontSize: 18,
    marginTop: 4,
  },
  sectionMeta: {
    color: C.textMuted,
    fontFamily: "Inter_500Medium",
    fontSize: 12,
  },
  stateText: {
    color: C.textSecondary,
    fontFamily: "Inter_500Medium",
    fontSize: 14,
    paddingVertical: 12,
  },
  sessionCard: {
    alignItems: "center",
    backgroundColor: C.backgroundCard,
    borderColor: C.border,
    borderRadius: 18,
    borderWidth: 1,
    flexDirection: "row",
    gap: 12,
    padding: 16,
  },
  sessionTitle: {
    color: C.text,
    fontFamily: "Inter_700Bold",
    fontSize: 15,
  },
  sessionMeta: {
    color: C.textMuted,
    fontFamily: "Inter_500Medium",
    fontSize: 12,
  },
  statusPill: {
    backgroundColor: "#EAF8EF",
    borderRadius: 999,
    color: C.success,
    fontFamily: "Inter_700Bold",
    fontSize: 11,
    overflow: "hidden",
    paddingHorizontal: 10,
    paddingVertical: 7,
    textTransform: "uppercase",
  },
  statusPillMuted: {
    backgroundColor: C.background,
    color: C.textMuted,
  },
  modalTitle: {
    color: C.text,
    fontFamily: "Inter_700Bold",
    fontSize: 22,
  },
  modalSubtitle: {
    color: C.textSecondary,
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    lineHeight: 20,
  },
  input: {
    backgroundColor: C.backgroundCard,
    borderColor: C.border,
    borderRadius: 16,
    borderWidth: 1,
    color: C.text,
    fontFamily: "Inter_500Medium",
    fontSize: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  modalList: {
    maxHeight: 320,
  },
  emptyText: {
    color: C.textSecondary,
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    paddingVertical: 12,
  },
  playerOption: {
    alignItems: "center",
    backgroundColor: C.backgroundCard,
    borderColor: C.border,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: "row",
    gap: 12,
    marginBottom: 10,
    padding: 14,
  },
  playerOptionSelected: {
    borderColor: C.tint,
    backgroundColor: "#FFF2EC",
  },
  playerOptionName: {
    color: C.text,
    fontFamily: "Inter_700Bold",
    fontSize: 14,
  },
  playerOptionMeta: {
    color: C.textMuted,
    fontFamily: "Inter_500Medium",
    fontSize: 12,
  },
  playerOptionCheck: {
    color: C.tint,
    fontFamily: "Inter_700Bold",
    fontSize: 12,
  },
  modalActions: {
    flexDirection: "row",
    gap: 10,
  },
  primaryButton: {
    alignItems: "center",
    backgroundColor: C.tint,
    borderRadius: 14,
    flex: 1,
    paddingVertical: 14,
  },
  primaryButtonDisabled: {
    backgroundColor: C.textMuted,
  },
  primaryButtonText: {
    color: "#FFFFFF",
    fontFamily: "Inter_700Bold",
    fontSize: 14,
  },
  secondaryButton: {
    alignItems: "center",
    backgroundColor: C.backgroundCard,
    borderColor: C.border,
    borderRadius: 14,
    borderWidth: 1,
    flex: 1,
    paddingVertical: 14,
  },
  secondaryButtonText: {
    color: C.textSecondary,
    fontFamily: "Inter_700Bold",
    fontSize: 14,
  },
  modalHint: {
    color: C.textMuted,
    fontFamily: "Inter_500Medium",
    fontSize: 12,
    lineHeight: 18,
  },
  summaryCard: {
    backgroundColor: C.backgroundCard,
    borderColor: C.border,
    borderRadius: 18,
    borderWidth: 1,
    gap: 12,
    padding: 16,
  },
  summaryKicker: {
    color: C.textMuted,
    fontFamily: "Inter_600SemiBold",
    fontSize: 11,
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  summaryTitle: {
    color: C.text,
    fontFamily: "Inter_700Bold",
    fontSize: 16,
  },
  summaryBody: {
    color: C.textSecondary,
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    lineHeight: 20,
  },
  summaryGrid: {
    flexDirection: "row",
    gap: 10,
  },
  summaryMetric: {
    backgroundColor: C.background,
    borderColor: C.border,
    borderRadius: 16,
    borderWidth: 1,
    flex: 1,
    gap: 4,
    padding: 14,
  },
  summaryValue: {
    color: C.tint,
    fontFamily: "Inter_700Bold",
    fontSize: 20,
  },
  summaryLabel: {
    color: C.textMuted,
    fontFamily: "Inter_500Medium",
    fontSize: 12,
  },
});
