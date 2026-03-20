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
import { Alert, Platform } from "react-native";

import { Button } from "@/components/ui/Button";
import { PageHeader, PageLayout, PageScroll } from "@/components/ui/PageLayout";
import { SkeletonCard } from "@/components/ui/Skeleton";
import { useAuth } from "@/features/auth/AuthProvider";
import { showAlert } from "@/features/shared/feedback";
import { useResponsiveLayout } from "@/features/shared/responsive";
import { clearCacheByPrefix } from "@/lib/cache";
import { MatchCard } from "@/features/sessions/MatchCard";
import { completeSession, getSessionDetail, recordMatchResult } from "@/features/sessions/session-service";
import { View, Text, Pressable } from "@/tw";
import type { MatchOutcome, SessionMatchRow, SessionSummaryRow } from "@/features/shared/types";

function formatSessionProgress(session: SessionSummaryRow) {
  const per = session.matches_per_round;
  const roundLine =
    per > 0
      ? `Round ${session.current_round_number} · ${session.resolved_in_current_round}/${per} this round`
      : `Round ${session.current_round_number}`;
  return `${session.status} · ${roundLine} · ${session.resolved_matches} results (all rounds)`;
}

function sortMatchesPlayOrder(a: SessionMatchRow, b: SessionMatchRow) {
  if (b.round_number !== a.round_number) return b.round_number - a.round_number;
  return a.sequence_number - b.sequence_number;
}

function confirmArchiveSession(onConfirm: () => void) {
  const message = "The session moves to History. You will not be able to record new results here.";
  if (Platform.OS === "web" && typeof window !== "undefined") {
    if (window.confirm(`End this session?\n\n${message}`)) onConfirm();
    return;
  }
  Alert.alert("End this session?", message, [
    { text: "Cancel", style: "cancel" },
    { text: "End session", style: "destructive", onPress: onConfirm },
  ]);
}

export function SessionDetailScreen({ sessionId }: { sessionId: string }) {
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
      showAlert("Write failed", error instanceof Error ? error.message : "Could not record result.");
    },
  });

  const completeMutation = useMutation({
    mutationFn: () => completeSession(sessionId),
    onSuccess: async () => {
      await clearCacheByPrefix();
      await queryClient.invalidateQueries();
    },
    onError: (error) => {
      showAlert("Write failed", error instanceof Error ? error.message : "Could not end session.");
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
      key={match.id}
      allowsResults={allowsResults}
      isMutationPending={recordMutation.isPending || completeMutation.isPending}
      match={match}
      onRecord={(outcome, winnerPlayerId) =>
        recordMutation.mutate({ matchId: match.id, outcome, winnerPlayerId })
      }
    />
  );

  const backButton = (
    <Pressable
      onPress={() => router.back()}
      className="self-start bg-surface border border-border rounded-xl px-3 py-2 mb-2"
    >
      <Text className="text-text-secondary font-semibold text-sm">← Back</Text>
    </Pressable>
  );

  return (
    <PageLayout>
      <PageHeader
        title={detail?.session.title ?? "Session"}
        subtitle={detail ? formatSessionProgress(detail.session) : undefined}
        backButton={backButton}
        action={
          canManageClub && detail?.session.status === "active" ? (
            <Button
              variant="secondary"
              size="sm"
              disabled={completeMutation.isPending}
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
          <View style={isDesktop ? { flexDirection: "row", gap: 16 } : { gap: 12 }}>
            {/* Left / mobile-top: info + roster */}
            <View style={isDesktop ? { flex: 0.9, gap: 12 } : { gap: 12 }}>
              <View className="bg-surface border border-border rounded-2xl p-4 gap-3">
                <Text className="text-text-muted text-xs font-semibold uppercase tracking-widest">
                  Roster
                </Text>
                <View className="flex-row flex-wrap gap-2">
                  {detail.players.map((player) => (
                    <View
                      key={player.player_id}
                      className="bg-surface-raised border border-border rounded-xl px-3 py-2 gap-0.5"
                      style={{ minWidth: "46%" }}
                    >
                      <Text className="text-text font-bold text-sm">{player.display_name}</Text>
                      <Text className="text-text-muted text-xs">Elo {player.rating}</Text>
                    </View>
                  ))}
                </View>
              </View>

              {!canManageClub && (
                <Text className="text-text-secondary text-sm leading-relaxed">
                  You can view match outcomes, but only approved members can enter results.
                </Text>
              )}
              {detail.session.status !== "active" && (
                <Text className="text-text-secondary text-sm leading-relaxed">
                  This session is archived — results cannot be changed here.
                </Text>
              )}
            </View>

            {/* Right / mobile-bottom: matches */}
            <View style={isDesktop ? { flex: 1.1, gap: 12 } : { gap: 12 }}>
              <Text className="text-text-muted text-xs font-semibold uppercase tracking-widest mt-1">
                Pending · {pendingMatches.length}
              </Text>
              {pendingMatches.length === 0 ? (
                <Text className="text-text-muted text-sm py-1">No pending matches.</Text>
              ) : (
                pendingMatches.map(renderMatchCard)
              )}

              <Text className="text-text-muted text-xs font-semibold uppercase tracking-widest mt-2">
                Finished · {finishedMatches.length}
              </Text>
              {finishedMatches.length === 0 ? (
                <Text className="text-text-muted text-sm py-1">No finished matches yet.</Text>
              ) : (
                finishedMatches.map(renderMatchCard)
              )}
            </View>
          </View>
        )}
      </PageScroll>
    </PageLayout>
  );
}
