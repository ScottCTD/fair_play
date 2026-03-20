/*
CALLING SPEC:
  import { SessionsScreen } from "@/features/sessions/SessionsScreen";

  <SessionsScreen />

UI behavior:
  - Lists active and historical sessions.
  - Lets admins create new live sessions.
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
import { formatSeriesFormat } from "@/features/shared/format";
import { showAlert } from "@/features/shared/feedback";
import { View, Text, Pressable } from "@/tw";
import type { SessionSummaryRow } from "@/features/shared/types";

function sessionListMeta(session: SessionSummaryRow) {
  const players = `${session.player_count ?? 0} players`;
  const tables = `${session.table_count ?? 1} tables`;

  if (session.status === "active") {
    const covered = `${session.covered_pair_count ?? 0}/${session.unique_pair_count ?? 0} pairs`;
    const live = `${session.active_table_count ?? 0} live`;
    return `${players} · ${tables} · ${covered} · ${live}`;
  }

  return `${players} · ${tables} · ${session.completed_encounter_count ?? 0} encounters`;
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
        <Text className="text-text-muted text-xs">{sessionListMeta(session)}</Text>
        <Text className="text-text-muted text-xs">
          Default {formatSeriesFormat(session.default_target_wins ?? 1, session.default_max_games ?? 1)}
        </Text>
      </View>
      <Badge variant={isActive ? "live" : "archived"}>{isActive ? "Live" : session.status}</Badge>
    </Pressable>
  );
}

export function SessionsScreen() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const { isAdmin } = useAuth();
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  const sessionsQuery = useQuery({ queryKey: ["sessions"], queryFn: listSessions });
  const playersQuery = useQuery({ queryKey: ["players"], queryFn: listPlayers });
  const activePlayers = useMemo(
    () => (playersQuery.data ?? []).filter((player) => player.status === "active"),
    [playersQuery.data]
  );
  const canOpenCreate = isAdmin && activePlayers.length >= 3;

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
        subtitle="Live multi-table sessions that feed one shared Elo ladder."
        action={(
          <View className="flex-row gap-2">
            <Button
              size="sm"
              variant="secondary"
              onPress={() => router.push(isAdmin ? "/players" : "/sign-in")}
            >
              Admin
            </Button>
            {isAdmin ? (
              <Button size="sm" disabled={!canOpenCreate} onPress={() => setIsCreateModalOpen(true)}>
                New session
              </Button>
            ) : null}
          </View>
        )}
      />

      <PageScroll>
        <View className="flex-row gap-2">
          <StatCard value={totals.active} label="Live" />
          <StatCard value={totals.archived} label="Archived" />
          <StatCard value={totals.players} label="Players" />
        </View>

        {isAdmin && activePlayers.length < 3 && (
          <View className="bg-warning-soft border border-warning/20 rounded-2xl p-4 gap-2">
            <Text className="text-text font-bold text-sm">Need more players</Text>
            <Text className="text-text-secondary text-xs leading-relaxed">
              Add at least three active players from the Players tab before starting a session.
            </Text>
          </View>
        )}

        <View className="flex-row items-baseline justify-between mt-1">
          <Text className="text-text font-bold text-lg">Live now</Text>
          <Text className="text-text-muted text-xs font-medium">{totals.active} active</Text>
        </View>

        {sessionsQuery.isLoading ? (
          <><SkeletonCard /><SkeletonCard /></>
        ) : activeSessions.length === 0 ? (
          <EmptyState message="No active sessions." />
        ) : (
          activeSessions.map((session) => (
            <SessionRow key={session.id} session={session} onPress={() => openSession(session.id)} />
          ))
        )}

        <View className="flex-row items-baseline justify-between mt-2">
          <Text className="text-text font-bold text-lg">History</Text>
          <Text className="text-text-muted text-xs font-medium">{totals.archived} archived</Text>
        </View>

        {archivedSessions.length === 0 ? (
          <EmptyState message="No archived sessions yet." />
        ) : (
          archivedSessions.map((session) => (
            <SessionRow key={session.id} session={session} onPress={() => openSession(session.id)} />
          ))
        )}
      </PageScroll>

      <CreateSessionModal
        isSubmitting={createMutation.isPending}
        onClose={() => setIsCreateModalOpen(false)}
        onSubmit={(payload) => createMutation.mutate(payload)}
        players={activePlayers}
        visible={isCreateModalOpen}
      />
    </PageLayout>
  );
}
