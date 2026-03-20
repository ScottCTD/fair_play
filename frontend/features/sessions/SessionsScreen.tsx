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
import React, { useMemo, useState } from "react";

import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader, PageLayout, PageScroll } from "@/components/ui/PageLayout";
import { SkeletonCard } from "@/components/ui/Skeleton";
import { StatCard } from "@/components/ui/StatCard";
import { useAuth } from "@/features/auth/AuthProvider";
import { listPlayers } from "@/features/players/player-service";
import { CreateSessionModal } from "@/features/sessions/CreateSessionModal";
import { createSession, listSessions } from "@/features/sessions/session-service";
import { showAlert } from "@/features/shared/feedback";
import { useResponsiveLayout } from "@/features/shared/responsive";
import { View, Text, Pressable } from "@/tw";
import type { SessionSummaryRow } from "@/features/shared/types";

function activeSessionListMeta(session: SessionSummaryRow) {
  if (session.matches_per_round <= 0) {
    return `${session.player_count} players · ${session.resolved_matches} results (all rounds)`;
  }
  return `${session.player_count} players · Round ${session.current_round_number} · ${session.resolved_in_current_round}/${session.matches_per_round} this round · ${session.resolved_matches} results (all rounds)`;
}

function SessionRow({ onPress, session }: { onPress: () => void; session: SessionSummaryRow }) {
  const isActive = session.status === "active";
  return (
    <Pressable
      onPress={onPress}
      className="bg-surface border border-border rounded-2xl p-4 flex-row items-center gap-3 active:opacity-75"
    >
      <View className="flex-1 gap-1">
        <Text className="text-text font-bold text-sm">{session.title}</Text>
        <Text className="text-text-muted text-xs">
          {isActive
            ? activeSessionListMeta(session)
            : `${session.player_count} players · ${session.total_matches} matches`}
        </Text>
      </View>
      <Badge variant={isActive ? "live" : "archived"}>{isActive ? "Live" : session.status}</Badge>
    </Pressable>
  );
}

export function SessionsScreen() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const { canManageClub } = useAuth();
  const { isDesktop } = useResponsiveLayout();
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  const sessionsQuery = useQuery({ queryKey: ["sessions"], queryFn: listSessions });
  const playersQuery = useQuery({ queryKey: ["players"], queryFn: listPlayers });
  const activePlayers = useMemo(
    () => (playersQuery.data ?? []).filter((p) => p.status === "active"),
    [playersQuery.data]
  );
  const canOpenCreate = canManageClub && activePlayers.length >= 3;

  const createMutation = useMutation({
    mutationFn: createSession,
    onSuccess: async (sessionId) => {
      setIsCreateModalOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["sessions"] });
      router.push({ pathname: "/sessions/[id]", params: { id: sessionId } } as const);
    },
    onError: (error) => {
      showAlert(
        "Could not create session",
        error instanceof Error ? error.message : "Session creation failed."
      );
    },
  });

  const sessions = sessionsQuery.data ?? [];
  const activeSessions = useMemo(() => sessions.filter((s) => s.status === "active"), [sessions]);
  const archivedSessions = useMemo(() => sessions.filter((s) => s.status !== "active"), [sessions]);
  const totals = useMemo(
    () => ({
      active: activeSessions.length,
      archived: archivedSessions.length,
      players: activePlayers.length,
    }),
    [activeSessions.length, archivedSessions.length, activePlayers.length]
  );

  const openSession = (id: string) =>
    router.push({ pathname: "/sessions/[id]", params: { id } } as const);

  return (
    <PageLayout>
      <PageHeader
        title="Sessions"
        subtitle="Weekly round robins that feed one shared Elo ladder."
        action={
          canManageClub ? (
            <Button size="sm" disabled={!canOpenCreate} onPress={() => setIsCreateModalOpen(true)}>
              New session
            </Button>
          ) : undefined
        }
      />

      <PageScroll>
        <View style={isDesktop ? { flexDirection: "row", gap: 16 } : { gap: 12 }}>
          <View style={isDesktop ? { flex: 1.5, gap: 12 } : { gap: 12 }}>
            {!canManageClub && (
              <View className="bg-blue-50 border border-blue-200 rounded-2xl p-4 gap-2">
                <Text className="text-text font-bold text-base">Viewing mode</Text>
                <Text className="text-text-secondary text-sm leading-relaxed">
                  You can see all sessions, but only approved members can create sessions and enter results.
                </Text>
              </View>
            )}

            {canManageClub && activePlayers.length < 3 && (
              <View className="bg-amber-50 border border-amber-200 rounded-2xl p-4 gap-2">
                <Text className="text-text font-bold text-base">Need more players</Text>
                <Text className="text-text-secondary text-sm leading-relaxed">
                  Add at least three active players from the Players tab before starting a new session.
                </Text>
              </View>
            )}

            <View className="flex-row items-baseline justify-between mt-1">
              <Text className="text-text font-bold text-lg">Active sessions</Text>
              <Text className="text-text-muted text-xs font-medium">{totals.active} live</Text>
            </View>

            {sessionsQuery.isLoading ? (
              <><SkeletonCard /><SkeletonCard /></>
            ) : activeSessions.length === 0 ? (
              <EmptyState message="No active sessions." />
            ) : (
              activeSessions.map((s) => (
                <SessionRow key={s.id} session={s} onPress={() => openSession(s.id)} />
              ))
            )}

            <View className="flex-row items-baseline justify-between mt-2">
              <Text className="text-text font-bold text-lg">History</Text>
              <Text className="text-text-muted text-xs font-medium">{totals.archived} archived</Text>
            </View>

            {archivedSessions.length === 0 ? (
              <EmptyState message="No archived sessions yet." />
            ) : (
              archivedSessions.map((s) => (
                <SessionRow key={s.id} session={s} onPress={() => openSession(s.id)} />
              ))
            )}
          </View>

          {isDesktop && (
            <View style={{ width: 288, gap: 12 }}>
              <View className="bg-surface border border-border rounded-2xl p-4 gap-3">
                <Text className="text-text-muted text-xs font-semibold uppercase tracking-widest">
                  Club snapshot
                </Text>
                <Text className="text-text font-bold text-base">Session volume</Text>
                <View className="flex-row gap-2">
                  <StatCard value={totals.active} label="Active" />
                  <StatCard value={totals.archived} label="Archived" />
                  <StatCard value={totals.players} label="Players" />
                </View>
              </View>

              <View className="bg-surface border border-border rounded-2xl p-4 gap-2">
                <Text className="text-text-muted text-xs font-semibold uppercase tracking-widest">
                  Workflow
                </Text>
                <Text className="text-text-secondary text-sm leading-relaxed">
                  Approved members can open the create-session dialog, select 3 to 8 active players,
                  and the backend will generate the round-robin fixture list.
                </Text>
              </View>
            </View>
          )}
        </View>
      </PageScroll>

      <CreateSessionModal
        isSubmitting={createMutation.isPending}
        onClose={() => setIsCreateModalOpen(false)}
        onSubmit={(title, playerIds) => createMutation.mutate({ title, playerIds })}
        players={activePlayers}
        visible={isCreateModalOpen}
      />
    </PageLayout>
  );
}
