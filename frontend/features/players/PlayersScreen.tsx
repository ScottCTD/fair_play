/*
CALLING SPEC:
  import { PlayersScreen } from "@/features/players/PlayersScreen";

  <PlayersScreen />

UI behavior:
  - Shows the global player roster.
  - Lets pending users request an existing player or propose a new player for self.
  - Lets admins open the review queue and all users sign out.
*/

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import React, { useMemo, useState } from "react";

import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader, PageLayout, PageScroll } from "@/components/ui/PageLayout";
import { SkeletonCard } from "@/components/ui/Skeleton";
import { StatCard } from "@/components/ui/StatCard";
import { useAuth } from "@/features/auth/AuthProvider";
import { CreatePlayerModal } from "@/features/players/CreatePlayerModal";
import {
  createPlayer,
  getMyClaimRequest,
  listClaimablePlayers,
  listPlayers,
  submitClaimRequest,
} from "@/features/players/player-service";
import { RequestAccessModal } from "@/features/players/RequestAccessModal";
import { showAlert } from "@/features/shared/feedback";
import { useResponsiveLayout } from "@/features/shared/responsive";
import { View, Text, Pressable } from "@/tw";
import type { PlayerRow } from "@/features/shared/types";

export function PlayersScreen() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const { canManageClub, isAdmin, profile, session, signOut } = useAuth();
  const { isDesktop } = useResponsiveLayout();
  const [isCreatePlayerModalOpen, setIsCreatePlayerModalOpen] = useState(false);
  const [isRequestModalOpen, setIsRequestModalOpen] = useState(false);

  const playersQuery = useQuery({ queryKey: ["players"], queryFn: listPlayers });
  const myRequestQuery = useQuery({
    queryKey: ["claim-request", session?.user.id],
    queryFn: () => getMyClaimRequest(session!.user.id),
    enabled: Boolean(session?.user.id),
  });
  const claimablePlayersQuery = useQuery({
    queryKey: ["claimable-players"],
    queryFn: listClaimablePlayers,
    enabled: isRequestModalOpen,
  });

  const submitRequestMutation = useMutation({
    mutationFn: submitClaimRequest,
    onSuccess: async () => {
      setIsRequestModalOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["claim-request"] });
      await queryClient.invalidateQueries({ queryKey: ["players"] });
      showAlert("Request submitted", "An admin can now review your request.");
    },
    onError: (error) => {
      showAlert("Could not submit request", error instanceof Error ? error.message : "Request failed.");
    },
  });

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

  const requestStatusText = useMemo(() => {
    if (!myRequestQuery.data) return null;
    if (myRequestQuery.data.status === "pending")
      return "Your access request is waiting for admin review.";
    if (myRequestQuery.data.status === "rejected")
      return "Your last access request was rejected. You can submit a new one later.";
    return "Your access request has been approved.";
  }, [myRequestQuery.data]);

  const players = playersQuery.data ?? [];
  const claimedPlayer = players.find((p) => p.id === profile?.claimed_player_id);
  const claimedCount = useMemo(() => players.filter((p) => p.claimed_by_user_id).length, [players]);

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
        <Text className="text-text-muted text-xs">
          {player.claimed_by_user_id ? "Claimed profile" : "Open roster slot"}
        </Text>
      </View>
      <Text className="text-brand font-bold text-lg">{player.rating}</Text>
    </Pressable>
  );

  const headerActions = (
    <View className="flex-row gap-2">
      {canManageClub && (
        <Button size="sm" onPress={() => setIsCreatePlayerModalOpen(true)}>
          Add player
        </Button>
      )}
      {isAdmin && (
        <Button size="sm" variant="secondary" onPress={() => router.push("/admin/requests")}>
          Review
        </Button>
      )}
      <Button size="sm" variant="ghost" onPress={handleSignOut}>
        Sign out
      </Button>
    </View>
  );

  return (
    <PageLayout>
      <PageHeader
        title="Players"
        subtitle={`${profile?.email ?? "Signed in"} · ${canManageClub ? "Approved member" : "Pending viewer"}`}
        action={headerActions}
      />

      <PageScroll>
        <View style={isDesktop ? { flexDirection: "row", gap: 16 } : { gap: 12 }}>
          {/* Roster column */}
          <View style={isDesktop ? { flex: 1.35, gap: 12 } : { gap: 12 }}>
            {!canManageClub && (
              <View className="bg-amber-50 border border-amber-200 rounded-2xl p-4 gap-2">
                <Text className="text-text font-bold text-base">Request player access</Text>
                <Text className="text-text-secondary text-sm leading-relaxed">
                  You can browse the club data now. To create sessions and record matches, request a
                  player claim and wait for admin approval.
                </Text>
                {requestStatusText && (
                  <Text className="text-brand font-semibold text-sm">{requestStatusText}</Text>
                )}
                {(!myRequestQuery.data || myRequestQuery.data.status === "rejected") && (
                  <Button size="sm" onPress={() => setIsRequestModalOpen(true)}>
                    Open request form
                  </Button>
                )}
              </View>
            )}

            {playersQuery.isLoading ? (
              <><SkeletonCard /><SkeletonCard /><SkeletonCard /></>
            ) : playersQuery.isError ? (
              <EmptyState message="Could not load the player roster." />
            ) : players.length === 0 ? (
              <EmptyState
                message="No players yet. Add the first unclaimed players here, then start a session once at least three are active."
                action={
                  canManageClub ? (
                    <Button onPress={() => setIsCreatePlayerModalOpen(true)}>Add first player</Button>
                  ) : undefined
                }
              />
            ) : (
              players.map(renderPlayerRow)
            )}
          </View>

          {/* Sidebar */}
          {isDesktop && (
            <View style={{ width: 288, gap: 12 }}>
              {profile?.claimed_player_id && (
                <View className="bg-surface border border-border rounded-2xl p-4 gap-1.5">
                  <Text className="text-text-muted text-xs font-semibold uppercase tracking-widest">
                    Your claimed player
                  </Text>
                  <Text className="text-text font-bold text-lg">
                    {claimedPlayer?.display_name ?? profile.claimed_player_id}
                  </Text>
                </View>
              )}

              <View className="bg-surface border border-border rounded-2xl p-4 gap-3">
                <Text className="text-text font-bold text-base">Roster snapshot</Text>
                <View className="flex-row gap-2">
                  <StatCard value={players.length} label="Players" />
                  <StatCard value={claimedCount} label="Claimed" />
                </View>
              </View>

              <View className="bg-surface border border-border rounded-2xl p-4 gap-2">
                <Text className="text-text font-bold text-base">Access state</Text>
                <Text className="text-text-secondary text-sm leading-relaxed">
                  {canManageClub
                    ? "Approved members can create sessions and record results."
                    : "Pending viewers can browse the club and request player access."}
                </Text>
                <Button size="sm" variant="secondary" onPress={handleSignOut}>
                  Sign out
                </Button>
              </View>
            </View>
          )}
        </View>
      </PageScroll>

      <RequestAccessModal
        claimablePlayers={claimablePlayersQuery.data ?? []}
        isSubmitting={submitRequestMutation.isPending}
        onClose={() => setIsRequestModalOpen(false)}
        onSubmitExisting={(id) => submitRequestMutation.mutate({ existingPlayerId: id })}
        onSubmitNew={(name) => {
          if (!name.trim()) {
            showAlert("Missing player name", "Enter a name for the player request.");
            return;
          }
          submitRequestMutation.mutate({ proposedPlayerName: name });
        }}
        visible={isRequestModalOpen}
      />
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
