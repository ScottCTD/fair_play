/*
CALLING SPEC:
  import { PlayersScreen } from "@/features/players/PlayersScreen";

  <PlayersScreen />

UI behavior:
  - Shows the global player roster.
  - Lets admins add players and reset all session history.
*/

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import { Alert, Platform } from "react-native";

import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader, PageLayout, PageScroll } from "@/components/ui/PageLayout";
import { SkeletonCard } from "@/components/ui/Skeleton";
import { StatCard } from "@/components/ui/StatCard";
import { useAuth } from "@/features/auth/AuthProvider";
import { CreatePlayerModal } from "@/features/players/CreatePlayerModal";
import { createPlayer, listPlayers } from "@/features/players/player-service";
import { resetSessionHistory } from "@/features/sessions/session-service";
import { showAlert } from "@/features/shared/feedback";
import { clearCacheByPrefix } from "@/lib/cache";
import { View, Text, Pressable } from "@/tw";
import type { PlayerRow } from "@/features/shared/types";

function playerStatusLabel(player: PlayerRow) {
  if (player.status === "active") return "Active";
  if (player.status === "reserved") return "Reserved";
  if (player.status === "archived") return "Archived";
  return "Rejected";
}

function confirmResetHistory(onConfirm: () => void) {
  const message =
    "This deletes every session, table assignment, encounter result, and Elo history. Players stay in place.";
  if (Platform.OS === "web" && typeof window !== "undefined") {
    if (window.confirm(`Reset all session history?\n\n${message}`)) onConfirm();
    return;
  }
  Alert.alert("Reset all session history?", message, [
    { text: "Cancel", style: "cancel" },
    { text: "Reset history", style: "destructive", onPress: onConfirm },
  ]);
}

export function PlayersScreen() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const { isAdmin, profile, refreshProfile, signOut } = useAuth();
  const [isCreatePlayerModalOpen, setIsCreatePlayerModalOpen] = useState(false);

  useEffect(() => {
    void refreshProfile();
  }, []);

  const playersQuery = useQuery({ queryKey: ["players"], queryFn: listPlayers });

  const createPlayerMutation = useMutation({
    mutationFn: createPlayer,
    onSuccess: async () => {
      setIsCreatePlayerModalOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["players"] });
      await queryClient.invalidateQueries({ queryKey: ["rankings"] });
      showAlert("Player added", "The roster is ready for new sessions.");
    },
    onError: (error) => {
      showAlert(
        "Could not add player",
        error instanceof Error ? error.message : "Player creation failed."
      );
    },
  });

  const resetMutation = useMutation({
    mutationFn: resetSessionHistory,
    onSuccess: async () => {
      await clearCacheByPrefix();
      await queryClient.invalidateQueries();
      showAlert("History reset", "All sessions and recorded results were cleared.");
    },
    onError: (error) => {
      showAlert("Could not reset history", error instanceof Error ? error.message : "Reset failed.");
    },
  });

  const players = playersQuery.data ?? [];
  const activeCount = useMemo(() => players.filter((p) => p.status === "active").length, [players]);

  const handleSignOut = async () => {
    try {
      await signOut();
    } catch (error) {
      showAlert("Could not sign out", error instanceof Error ? error.message : "Sign out failed.");
    }
  };

  const renderPlayerRow = (player: PlayerRow) => (
    <Pressable
      key={player.id}
      onPress={() => router.push({ pathname: "/players/[id]", params: { id: player.id } } as const)}
      className="bg-surface border border-border rounded-2xl p-4 flex-row items-center gap-3 active:opacity-75"
    >
      <Avatar playerId={player.id} name={player.display_name} size="sm" />
      <View className="flex-1 gap-0.5">
        <Text className="text-text font-bold text-sm">{player.display_name}</Text>
        <Text className="text-text-muted text-xs">{playerStatusLabel(player)}</Text>
      </View>
      <Text className="text-brand font-bold text-lg">{player.rating}</Text>
    </Pressable>
  );

  const headerActions = (
    <View className="flex-row gap-2">
      {isAdmin && (
        <Button size="sm" onPress={() => setIsCreatePlayerModalOpen(true)}>
          Add player
        </Button>
      )}
    </View>
  );

  return (
    <PageLayout>
      <PageHeader
        title="Players"
        subtitle={isAdmin ? `${profile?.email ?? "Admin"} · admin mode` : "Shared roster for every live session."}
        action={isAdmin ? headerActions : undefined}
      />

      <PageScroll>
        <View className="flex-row gap-2">
          <StatCard value={players.length} label="Total" />
          <StatCard value={activeCount} label="Active" />
        </View>

        {isAdmin ? (
          <View className="flex-row flex-wrap gap-2">
            <Button
              size="sm"
              variant="destructive"
              disabled={resetMutation.isPending}
              loading={resetMutation.isPending}
              onPress={() => confirmResetHistory(() => resetMutation.mutate())}
            >
              Reset history
            </Button>
            <Button size="sm" variant="ghost" onPress={handleSignOut}>
              Sign out
            </Button>
          </View>
        ) : null}

        {playersQuery.isLoading ? (
          <><SkeletonCard /><SkeletonCard /><SkeletonCard /></>
        ) : playersQuery.isError ? (
          <EmptyState message="Could not load the player roster." />
        ) : players.length === 0 ? (
          <EmptyState
            message="No players yet. Add the first roster entry, then start a session once at least three players are active."
            action={
              isAdmin ? (
                <Button onPress={() => setIsCreatePlayerModalOpen(true)}>Add first player</Button>
              ) : undefined
            }
          />
        ) : (
          players.map(renderPlayerRow)
        )}
      </PageScroll>

      <CreatePlayerModal
        isSubmitting={createPlayerMutation.isPending}
        onClose={() => setIsCreatePlayerModalOpen(false)}
        onSubmit={(name) => {
          if (!name.trim()) {
            showAlert("Missing player name", "Enter a player name.");
            return;
          }
          createPlayerMutation.mutate(name);
        }}
        visible={isCreatePlayerModalOpen}
      />
    </PageLayout>
  );
}
