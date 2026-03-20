/*
CALLING SPEC:
  import { SessionDetailScreen } from "@/features/sessions/SessionDetailScreen";

  <SessionDetailScreen sessionId="..." />

UI behavior:
  - Shows one session with roster and match list.
  - Lets approved members record wins or voids.
*/

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import React, { useMemo } from "react";
import { Alert, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import Colors from "@/constants/colors";
import { useAuth } from "@/features/auth/AuthProvider";
import { showAlert } from "@/features/shared/feedback";
import { formatMatchResultStatus, formatRatingDelta } from "@/features/shared/format";
import {
  PAGE_MAX_WIDTH,
  ResponsiveInset,
  ResponsiveScrollView,
  useResponsiveLayout,
} from "@/features/shared/responsive";
import { clearCacheByPrefix } from "@/lib/cache";
import { completeSession, getSessionDetail, recordMatchResult } from "@/features/sessions/session-service";
import type { MatchOutcome, SessionMatchRow, SessionSummaryRow } from "@/features/shared/types";

const C = Colors.light;

function formatSessionProgress(session: SessionSummaryRow) {
  const per = session.matches_per_round;
  const roundLine =
    per > 0
      ? `Round ${session.current_round_number} · ${session.resolved_in_current_round}/${per} this round`
      : `Round ${session.current_round_number}`;
  return `${session.status} · ${roundLine} · ${session.resolved_matches} results (all rounds)`;
}

function sortMatchesPlayOrder(a: SessionMatchRow, b: SessionMatchRow) {
  if (b.round_number !== a.round_number) {
    return b.round_number - a.round_number;
  }
  return a.sequence_number - b.sequence_number;
}

function confirmArchiveSession(onConfirm: () => void) {
  const message = "The session moves to History. You will not be able to record new results here.";
  if (Platform.OS === "web" && typeof window !== "undefined") {
    if (window.confirm(`End this session?\n\n${message}`)) {
      onConfirm();
    }
    return;
  }
  Alert.alert("End this session?", message, [
    { text: "Cancel", style: "cancel" },
    { text: "End session", style: "destructive", onPress: onConfirm },
  ]);
}

function MatchCard({
  allowsResults,
  isMutationPending,
  match,
  onRecord,
}: {
  allowsResults: boolean;
  isMutationPending: boolean;
  match: SessionMatchRow;
  onRecord: (outcome: MatchOutcome, winnerPlayerId?: string) => void;
}) {
  const player1Delta =
    match.player1_rating_before !== null && match.player1_rating_after !== null
      ? match.player1_rating_after - match.player1_rating_before
      : null;
  const player2Delta =
    match.player2_rating_before !== null && match.player2_rating_after !== null
      ? match.player2_rating_after - match.player2_rating_before
      : null;

  return (
    <View style={[styles.matchCard, !match.outcome && styles.matchCardPending]}>
      <View style={styles.matchHeader}>
        <Text style={styles.matchNumber}>
          Round {match.round_number} · Match {match.sequence_number}
        </Text>
        <Text style={styles.matchStatus}>
          {match.outcome ? formatMatchResultStatus(match) : "Pending"}
        </Text>
      </View>

      <View style={styles.playerLine}>
        <Text style={styles.playerName}>{match.player1_name}</Text>
        <Text style={styles.playerDelta}>{formatRatingDelta(player1Delta)}</Text>
      </View>
      <View style={styles.playerLine}>
        <Text style={styles.playerName}>{match.player2_name}</Text>
        <Text style={styles.playerDelta}>{formatRatingDelta(player2Delta)}</Text>
      </View>

      {!match.outcome && allowsResults && (
        <View style={styles.actionRow}>
          <Pressable
            disabled={isMutationPending}
            onPress={() => onRecord("player1_win", match.player1_id)}
            style={styles.resultButton}
          >
            <Text style={styles.resultButtonText}>{match.player1_name} won</Text>
          </Pressable>
          <Pressable
            disabled={isMutationPending}
            onPress={() => onRecord("player2_win", match.player2_id)}
            style={styles.resultButton}
          >
            <Text style={styles.resultButtonText}>{match.player2_name} won</Text>
          </Pressable>
          <Pressable
            disabled={isMutationPending}
            onPress={() => onRecord("void")}
            style={styles.voidButton}
          >
            <Text style={styles.voidButtonText}>Void</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

export function SessionDetailScreen({ sessionId }: { sessionId: string }) {
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const router = useRouter();
  const { canManageClub } = useAuth();
  const { isDesktop } = useResponsiveLayout();

  const sessionQuery = useQuery({
    queryKey: ["session", sessionId],
    queryFn: () => getSessionDetail(sessionId),
  });

  const recordMutation = useMutation({
    mutationFn: recordMatchResult,
    onSuccess: async () => {
      await clearCacheByPrefix();
      await queryClient.invalidateQueries();
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : "Could not record result.";
      showAlert("Write failed", message);
    },
  });

  const completeMutation = useMutation({
    mutationFn: () => completeSession(sessionId),
    onSuccess: async () => {
      await clearCacheByPrefix();
      await queryClient.invalidateQueries();
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : "Could not end session.";
      showAlert("Write failed", message);
    },
  });

  const detail = sessionQuery.data;
  const { pendingMatches, finishedMatches, allowsResults } = useMemo(() => {
    if (!detail) {
      return {
        pendingMatches: [] as SessionMatchRow[],
        finishedMatches: [] as SessionMatchRow[],
        allowsResults: false,
      };
    }
    const pending = detail.matches.filter((m) => !m.outcome).sort(sortMatchesPlayOrder);
    const finished = detail.matches.filter((m) => m.outcome).sort(sortMatchesPlayOrder);
    return {
      pendingMatches: pending,
      finishedMatches: finished,
      allowsResults: detail.session.status === "active" && canManageClub,
    };
  }, [detail, canManageClub]);

  const renderMatchCard = (match: SessionMatchRow) => (
    <MatchCard
      allowsResults={allowsResults}
      isMutationPending={recordMutation.isPending || completeMutation.isPending}
      key={match.id}
      match={match}
      onRecord={(outcome, winnerPlayerId) =>
        recordMutation.mutate({
          matchId: match.id,
          outcome,
          winnerPlayerId,
        })
      }
    />
  );

  return (
    <View style={[styles.screen, { paddingTop: Math.max(insets.top, 16) }]}>
      <ResponsiveInset maxWidth={PAGE_MAX_WIDTH}>
        <View style={styles.detailHeader}>
          <Pressable onPress={() => router.back()} style={styles.backButton}>
            <Text style={styles.backButtonText}>Back</Text>
          </Pressable>
        </View>
      </ResponsiveInset>

      <ResponsiveScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 56 }}
        contentStyle={[styles.content, isDesktop && styles.contentDesktop]}
        showsVerticalScrollIndicator={false}
      >
        {sessionQuery.isLoading ? (
          <Text style={styles.stateText}>Loading session...</Text>
        ) : sessionQuery.isError || !sessionQuery.data ? (
          <Text style={styles.stateText}>Could not load this session.</Text>
        ) : isDesktop ? (
          <View style={styles.desktopGrid}>
            <View style={styles.mainColumn}>
              <View style={styles.heroCard}>
                <Text style={styles.sessionTitle}>{sessionQuery.data.session.title}</Text>
                <Text style={styles.sessionMeta}>{formatSessionProgress(sessionQuery.data.session)}</Text>
                {canManageClub && sessionQuery.data.session.status === "active" && (
                  <Pressable
                    disabled={completeMutation.isPending}
                    onPress={() => confirmArchiveSession(() => completeMutation.mutate())}
                    style={styles.endSessionButton}
                  >
                    <Text style={styles.endSessionButtonText}>End session</Text>
                  </Pressable>
                )}
              </View>

              <View style={styles.summaryCard}>
                <Text style={styles.summaryKicker}>Roster</Text>
                <View style={styles.rosterWrap}>
                  {sessionQuery.data.players.map((player) => (
                    <View key={player.player_id} style={styles.rosterPill}>
                      <Text style={styles.rosterPillName}>{player.display_name}</Text>
                      <Text style={styles.rosterPillMeta}>Elo {player.rating}</Text>
                    </View>
                  ))}
                </View>
              </View>
            </View>

            <View style={styles.matchesColumn}>
              <View style={styles.summaryCard}>
                <Text style={styles.summaryKicker}>Matches</Text>
                {!canManageClub && (
                  <Text style={styles.summaryBody}>
                    You can view match outcomes, but only approved members can enter results.
                  </Text>
                )}
                {sessionQuery.data.session.status !== "active" && (
                  <Text style={styles.summaryBody}>This session is archived — results cannot be changed here.</Text>
                )}
                <Text style={styles.queueSectionTitle}>Pending</Text>
                <View style={styles.matchesList}>
                  {pendingMatches.length === 0 ? (
                    <Text style={styles.queueEmptyText}>No pending matches.</Text>
                  ) : (
                    pendingMatches.map(renderMatchCard)
                  )}
                </View>
                <Text style={styles.queueSectionTitle}>Finished</Text>
                <View style={styles.matchesList}>
                  {finishedMatches.length === 0 ? (
                    <Text style={styles.queueEmptyText}>No finished matches yet.</Text>
                  ) : (
                    finishedMatches.map(renderMatchCard)
                  )}
                </View>
              </View>
            </View>
          </View>
        ) : (
          <>
            <View style={styles.heroCard}>
              <Text style={styles.sessionTitle}>{sessionQuery.data.session.title}</Text>
              <Text style={styles.sessionMeta}>{formatSessionProgress(sessionQuery.data.session)}</Text>
              {canManageClub && sessionQuery.data.session.status === "active" && (
                <Pressable
                  disabled={completeMutation.isPending}
                  onPress={() => confirmArchiveSession(() => completeMutation.mutate())}
                  style={styles.endSessionButton}
                >
                  <Text style={styles.endSessionButtonText}>End session</Text>
                </Pressable>
              )}
            </View>

            <Text style={styles.sectionTitle}>Roster</Text>
            <View style={styles.rosterWrap}>
              {sessionQuery.data.players.map((player) => (
                <View key={player.player_id} style={styles.rosterPill}>
                  <Text style={styles.rosterPillName}>{player.display_name}</Text>
                  <Text style={styles.rosterPillMeta}>Elo {player.rating}</Text>
                </View>
              ))}
            </View>

            {sessionQuery.data.session.status !== "active" && (
              <Text style={styles.archivedHint}>This session is archived — results cannot be changed here.</Text>
            )}
            <Text style={styles.sectionTitle}>Pending</Text>
            {pendingMatches.length === 0 ? (
              <Text style={styles.queueEmptyText}>No pending matches.</Text>
            ) : (
              pendingMatches.map(renderMatchCard)
            )}
            <Text style={styles.sectionTitle}>Finished</Text>
            {finishedMatches.length === 0 ? (
              <Text style={styles.queueEmptyText}>No finished matches yet.</Text>
            ) : (
              finishedMatches.map(renderMatchCard)
            )}
          </>
        )}
      </ResponsiveScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: C.background,
  },
  detailHeader: {
    paddingHorizontal: 20,
    paddingVertical: 8,
  },
  backButton: {
    alignSelf: "flex-start",
    backgroundColor: C.backgroundCard,
    borderColor: C.border,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  backButtonText: {
    color: C.textSecondary,
    fontFamily: "Inter_600SemiBold",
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
    flex: 0.9,
    gap: 12,
    minWidth: 0,
  },
  matchesColumn: {
    flex: 1.1,
    minWidth: 0,
  },
  stateText: {
    color: C.textSecondary,
    fontFamily: "Inter_500Medium",
    fontSize: 14,
    paddingVertical: 20,
  },
  heroCard: {
    backgroundColor: C.backgroundCard,
    borderColor: C.border,
    borderRadius: 20,
    borderWidth: 1,
    gap: 6,
    padding: 18,
  },
  summaryCard: {
    backgroundColor: C.backgroundCard,
    borderColor: C.border,
    borderRadius: 20,
    borderWidth: 1,
    gap: 14,
    padding: 18,
  },
  summaryKicker: {
    color: C.textMuted,
    fontFamily: "Inter_600SemiBold",
    fontSize: 11,
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  summaryBody: {
    color: C.textSecondary,
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    lineHeight: 20,
  },
  sessionTitle: {
    color: C.text,
    fontFamily: "Inter_700Bold",
    fontSize: 24,
  },
  sessionMeta: {
    color: C.textSecondary,
    fontFamily: "Inter_400Regular",
    fontSize: 13,
  },
  endSessionButton: {
    alignSelf: "flex-start",
    backgroundColor: C.background,
    borderColor: C.border,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  endSessionButtonText: {
    color: C.textSecondary,
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
  },
  queueSectionTitle: {
    color: C.textMuted,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0.6,
    marginTop: 8,
    textTransform: "uppercase",
  },
  queueEmptyText: {
    color: C.textMuted,
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    paddingVertical: 6,
  },
  archivedHint: {
    color: C.textSecondary,
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 4,
  },
  sectionTitle: {
    color: C.text,
    fontFamily: "Inter_700Bold",
    fontSize: 18,
    marginTop: 4,
  },
  rosterWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  rosterPill: {
    backgroundColor: C.background,
    borderColor: C.border,
    borderRadius: 16,
    borderWidth: 1,
    minWidth: "46%",
    padding: 14,
  },
  rosterPillName: {
    color: C.text,
    fontFamily: "Inter_700Bold",
    fontSize: 14,
  },
  rosterPillMeta: {
    color: C.textMuted,
    fontFamily: "Inter_500Medium",
    fontSize: 12,
    marginTop: 4,
  },
  matchesList: {
    gap: 12,
  },
  matchCard: {
    backgroundColor: C.backgroundCard,
    borderColor: C.border,
    borderRadius: 18,
    borderWidth: 1,
    gap: 10,
    padding: 16,
  },
  matchCardPending: {
    borderColor: C.tint + "55",
  },
  matchHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  matchNumber: {
    color: C.text,
    fontFamily: "Inter_700Bold",
    fontSize: 14,
  },
  matchStatus: {
    color: C.textMuted,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    textTransform: "uppercase",
  },
  playerLine: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  playerName: {
    color: C.text,
    fontFamily: "Inter_600SemiBold",
    fontSize: 15,
  },
  playerDelta: {
    color: C.tint,
    fontFamily: "Inter_700Bold",
    fontSize: 15,
  },
  actionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  resultButton: {
    backgroundColor: C.tint,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  resultButtonText: {
    color: "#FFFFFF",
    fontFamily: "Inter_700Bold",
    fontSize: 12,
  },
  voidButton: {
    backgroundColor: C.background,
    borderColor: C.border,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  voidButtonText: {
    color: C.textSecondary,
    fontFamily: "Inter_700Bold",
    fontSize: 12,
  },
});
