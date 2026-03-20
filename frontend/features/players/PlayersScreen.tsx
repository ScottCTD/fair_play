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
import { CreatePlayerModal } from "@/features/players/CreatePlayerModal";
import {
  createPlayer,
  getMyClaimRequest,
  listClaimablePlayers,
  listPlayers,
  submitClaimRequest,
} from "@/features/players/player-service";
import { showAlert } from "@/features/shared/feedback";
import { OverlayDialog } from "@/features/shared/OverlayDialog";
import {
  PAGE_MAX_WIDTH,
  ResponsiveInset,
  ResponsiveScrollView,
  useResponsiveLayout,
} from "@/features/shared/responsive";
import type { PlayerRow } from "@/features/shared/types";

const C = Colors.light;

function RequestAccessModal({
  claimablePlayers,
  isSubmitting,
  onClose,
  onSubmitExisting,
  onSubmitNew,
  visible,
}: {
  claimablePlayers: PlayerRow[];
  isSubmitting: boolean;
  onClose: () => void;
  onSubmitExisting: (playerId: string) => void;
  onSubmitNew: (name: string) => void;
  visible: boolean;
}) {
  const { isDesktop } = useResponsiveLayout();
  const [newPlayerName, setNewPlayerName] = useState("");
  const trimmedName = newPlayerName.trim();
  const canSubmitNew = !isSubmitting && trimmedName.length > 0;

  useEffect(() => {
    if (!visible) {
      setNewPlayerName("");
    }
  }, [visible]);

  return (
    <OverlayDialog isDesktop={isDesktop} onRequestClose={onClose} visible={visible}>
      <Text style={styles.modalTitle}>Request player access</Text>
      <Text style={styles.modalSubtitle}>
        Claim an existing player or propose a new player for yourself.
      </Text>

      <Text style={styles.sectionLabel}>Claim an existing player</Text>
      <ScrollView style={styles.modalList}>
        {claimablePlayers.map((player) => (
          <Pressable
            disabled={isSubmitting}
            key={player.id}
            onPress={() => onSubmitExisting(player.id)}
            style={styles.modalOption}
          >
            <Text style={styles.modalOptionName}>{player.display_name}</Text>
            <Text style={styles.modalOptionMeta}>Current rating {player.rating}</Text>
          </Pressable>
        ))}
        {claimablePlayers.length === 0 && (
          <Text style={styles.emptyText}>No unclaimed players are available right now.</Text>
        )}
      </ScrollView>

      <Text style={styles.sectionLabel}>Or propose a new player</Text>
      <TextInput
        onChangeText={setNewPlayerName}
        placeholder="Player name"
        placeholderTextColor={C.textMuted}
        style={styles.input}
        value={newPlayerName}
      />

      <View style={styles.modalActions}>
        <Pressable onPress={onClose} style={styles.secondaryButton}>
          <Text style={styles.secondaryButtonText}>Close</Text>
        </Pressable>
        <Pressable
          disabled={!canSubmitNew}
          onPress={() => onSubmitNew(trimmedName)}
          style={[styles.primaryButton, !canSubmitNew && styles.primaryButtonDisabled]}
        >
          <Text style={styles.primaryButtonText}>{isSubmitting ? "Sending..." : "Submit request"}</Text>
        </Pressable>
      </View>
      <Text style={styles.modalHint}>
        {trimmedName.length === 0
          ? "Enter a player name to propose a new claim."
          : "Ready to submit a new-player request."}
      </Text>
    </OverlayDialog>
  );
}

export function PlayersScreen() {
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const router = useRouter();
  const { canManageClub, isAdmin, profile, session, signOut } = useAuth();
  const { isDesktop } = useResponsiveLayout();
  const [isCreatePlayerModalOpen, setIsCreatePlayerModalOpen] = useState(false);
  const [isRequestModalOpen, setIsRequestModalOpen] = useState(false);

  const playersQuery = useQuery({
    queryKey: ["players"],
    queryFn: listPlayers,
  });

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
      const message = error instanceof Error ? error.message : "Request failed.";
      showAlert("Could not submit request", message);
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
      const message = error instanceof Error ? error.message : "Player creation failed.";
      showAlert("Could not add player", message);
    },
  });

  const requestStatusText = useMemo(() => {
    if (!myRequestQuery.data) {
      return null;
    }
    if (myRequestQuery.data.status === "pending") {
      return "Your access request is waiting for admin review.";
    }
    if (myRequestQuery.data.status === "rejected") {
      return "Your last access request was rejected. You can submit a new one later.";
    }
    return "Your access request has been approved.";
  }, [myRequestQuery.data]);

  const handleSubmitExisting = (playerId: string) => {
    submitRequestMutation.mutate({ existingPlayerId: playerId });
  };

  const handleSubmitNew = (name: string) => {
    if (!name.trim()) {
      showAlert("Missing player name", "Enter a name for the player request.");
      return;
    }
    submitRequestMutation.mutate({ proposedPlayerName: name });
  };

  const handleCreatePlayer = (name: string) => {
    if (!name.trim()) {
      showAlert("Missing player name", "Enter a player name.");
      return;
    }
    createPlayerMutation.mutate(name);
  };

  const handleSignOut = async () => {
    try {
      await signOut();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Sign out failed.";
      showAlert("Could not sign out", message);
    }
  };

  const players = playersQuery.data ?? [];
  const claimedPlayer = players.find((player) => player.id === profile?.claimed_player_id);
  const claimedCount = useMemo(
    () => players.filter((player) => player.claimed_by_user_id).length,
    [players]
  );

  return (
    <View style={[styles.screen, { paddingTop: Math.max(insets.top, 16) }]}>
      <ResponsiveInset maxWidth={PAGE_MAX_WIDTH}>
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Players</Text>
            <Text style={styles.headerSubtitle}>
              {profile?.email ?? "Signed in"} · {canManageClub ? "Approved member" : "Pending viewer"}
            </Text>
          </View>

          {canManageClub && (
            <Pressable onPress={() => setIsCreatePlayerModalOpen(true)} style={styles.headerButton}>
              <Text style={styles.headerButtonText}>Add player</Text>
            </Pressable>
          )}

          {isAdmin && (
            <Pressable onPress={() => router.push("/admin/requests")} style={styles.headerButton}>
              <Text style={styles.headerButtonText}>Review</Text>
            </Pressable>
          )}

          <Pressable onPress={handleSignOut} style={styles.headerButton}>
            <Text style={styles.headerButtonText}>Sign out</Text>
          </Pressable>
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
            <View style={styles.rosterColumn}>
              {!canManageClub && (
                <View style={styles.calloutCard}>
                  <Text style={styles.calloutTitle}>Request player access</Text>
                  <Text style={styles.calloutBody}>
                    You can browse the club data now. To create sessions and record matches, request a
                    player claim and wait for admin approval.
                  </Text>
                  {requestStatusText ? (
                    <Text style={styles.calloutStatus}>{requestStatusText}</Text>
                  ) : null}
                  {(!myRequestQuery.data || myRequestQuery.data.status === "rejected") && (
                    <Pressable
                      onPress={() => setIsRequestModalOpen(true)}
                      style={[styles.primaryButton, { marginTop: 14 }]}
                    >
                      <Text style={styles.primaryButtonText}>Open request form</Text>
                    </Pressable>
                  )}
                </View>
              )}

              {playersQuery.isLoading ? (
                <Text style={styles.stateText}>Loading players...</Text>
              ) : playersQuery.isError ? (
                <Text style={styles.stateText}>Could not load the player roster.</Text>
              ) : players.length === 0 ? (
                <View style={styles.emptyRosterCard}>
                  <Text style={styles.emptyRosterTitle}>No players yet</Text>
                  <Text style={styles.emptyRosterBody}>
                    Add the first unclaimed players here, then start a session once at least three are active.
                  </Text>
                  {canManageClub && (
                    <Pressable
                      onPress={() => setIsCreatePlayerModalOpen(true)}
                      style={[styles.primaryButton, { marginTop: 6 }]}
                    >
                      <Text style={styles.primaryButtonText}>Add first player</Text>
                    </Pressable>
                  )}
                </View>
              ) : (
                <View style={styles.rosterList}>
                  {players.map((player) => (
                    <Pressable
                      key={player.id}
                      onPress={() =>
                        router.push({
                          pathname: "/players/[id]",
                          params: { id: player.id },
                        } as const)
                      }
                      style={styles.playerRow}
                    >
                      <View style={{ flex: 1, gap: 3 }}>
                        <Text style={styles.playerName}>{player.display_name}</Text>
                        <Text style={styles.playerMeta}>
                          {player.claimed_by_user_id ? "Claimed profile" : "Open roster slot"}
                        </Text>
                      </View>
                      <Text style={styles.playerRating}>{player.rating}</Text>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>

            <View style={styles.sidebar}>
              {profile?.claimed_player_id && (
                <View style={styles.claimedCard}>
                  <Text style={styles.claimedKicker}>Your claimed player</Text>
                  <Text style={styles.claimedValue}>
                    {claimedPlayer?.display_name ?? profile.claimed_player_id}
                  </Text>
                </View>
              )}

              <View style={styles.statsCard}>
                <Text style={styles.statsTitle}>Roster snapshot</Text>
                <View style={styles.statsGrid}>
                  <View style={styles.statsMetric}>
                    <Text style={styles.statsValue}>{players.length}</Text>
                    <Text style={styles.statsLabel}>Players</Text>
                  </View>
                  <View style={styles.statsMetric}>
                    <Text style={styles.statsValue}>{claimedCount}</Text>
                    <Text style={styles.statsLabel}>Claimed</Text>
                  </View>
                </View>
              </View>

              <View style={styles.statsCard}>
                <Text style={styles.statsTitle}>Access state</Text>
                <Text style={styles.calloutBody}>
                  {canManageClub
                    ? "Approved members can create sessions and record results."
                    : "Pending viewers can browse the club and request player access."}
                </Text>
                <Pressable
                  onPress={handleSignOut}
                  style={[styles.headerButton, { alignSelf: "flex-start", marginTop: 8 }]}
                >
                  <Text style={styles.headerButtonText}>Sign out</Text>
                </Pressable>
              </View>
            </View>
          </View>
        ) : (
          <>
            {!canManageClub && (
              <View style={styles.calloutCard}>
                <Text style={styles.calloutTitle}>Request player access</Text>
                <Text style={styles.calloutBody}>
                  You can browse the club data now. To create sessions and record matches, request a
                  player claim and wait for admin approval.
                </Text>
                {requestStatusText ? (
                  <Text style={styles.calloutStatus}>{requestStatusText}</Text>
                ) : null}
                {(!myRequestQuery.data || myRequestQuery.data.status === "rejected") && (
                  <Pressable
                    onPress={() => setIsRequestModalOpen(true)}
                    style={[styles.primaryButton, { marginTop: 14 }]}
                  >
                    <Text style={styles.primaryButtonText}>Open request form</Text>
                  </Pressable>
                )}
              </View>
            )}

            {profile?.claimed_player_id && (
              <View style={styles.claimedCard}>
                <Text style={styles.claimedKicker}>Your claimed player</Text>
                <Text style={styles.claimedValue}>
                  {claimedPlayer?.display_name ?? profile.claimed_player_id}
                </Text>
              </View>
            )}

            {playersQuery.isLoading ? (
              <Text style={styles.stateText}>Loading players...</Text>
            ) : playersQuery.isError ? (
              <Text style={styles.stateText}>Could not load the player roster.</Text>
            ) : players.length === 0 ? (
              <View style={styles.emptyRosterCard}>
                <Text style={styles.emptyRosterTitle}>No players yet</Text>
                <Text style={styles.emptyRosterBody}>
                  Add the first unclaimed players here, then start a session once at least three are active.
                </Text>
                {canManageClub && (
                  <Pressable
                    onPress={() => setIsCreatePlayerModalOpen(true)}
                    style={[styles.primaryButton, { marginTop: 6 }]}
                  >
                    <Text style={styles.primaryButtonText}>Add first player</Text>
                  </Pressable>
                )}
              </View>
            ) : (
              players.map((player) => (
                <Pressable
                  key={player.id}
                  onPress={() =>
                    router.push({
                      pathname: "/players/[id]",
                      params: { id: player.id },
                    } as const)
                  }
                  style={styles.playerRow}
                >
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text style={styles.playerName}>{player.display_name}</Text>
                    <Text style={styles.playerMeta}>
                      {player.claimed_by_user_id ? "Claimed profile" : "Open roster slot"}
                    </Text>
                  </View>
                  <Text style={styles.playerRating}>{player.rating}</Text>
                </Pressable>
              ))
            )}
          </>
        )}
      </ResponsiveScrollView>

      <RequestAccessModal
        claimablePlayers={claimablePlayersQuery.data ?? []}
        isSubmitting={submitRequestMutation.isPending}
        onClose={() => setIsRequestModalOpen(false)}
        onSubmitExisting={handleSubmitExisting}
        onSubmitNew={handleSubmitNew}
        visible={isRequestModalOpen}
      />
      <CreatePlayerModal
        isSubmitting={createPlayerMutation.isPending}
        onClose={() => setIsCreatePlayerModalOpen(false)}
        onSubmit={handleCreatePlayer}
        visible={isCreatePlayerModalOpen}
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
    gap: 10,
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
  headerButton: {
    backgroundColor: C.backgroundCard,
    borderColor: C.border,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  headerButtonText: {
    color: C.textSecondary,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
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
  rosterColumn: {
    flex: 1.35,
    gap: 12,
    minWidth: 0,
  },
  rosterList: {
    gap: 12,
  },
  sidebar: {
    flex: 0.8,
    gap: 12,
    minWidth: 320,
  },
  stateText: {
    color: C.textSecondary,
    fontFamily: "Inter_500Medium",
    fontSize: 14,
    paddingVertical: 20,
  },
  emptyRosterCard: {
    backgroundColor: C.backgroundCard,
    borderColor: C.border,
    borderRadius: 18,
    borderWidth: 1,
    gap: 8,
    padding: 18,
  },
  emptyRosterTitle: {
    color: C.text,
    fontFamily: "Inter_700Bold",
    fontSize: 17,
  },
  emptyRosterBody: {
    color: C.textSecondary,
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    lineHeight: 20,
  },
  calloutCard: {
    backgroundColor: "#FFF6E7",
    borderColor: "#FFD60A55",
    borderRadius: 18,
    borderWidth: 1,
    gap: 8,
    padding: 18,
  },
  calloutTitle: {
    color: C.text,
    fontFamily: "Inter_700Bold",
    fontSize: 17,
  },
  calloutBody: {
    color: C.textSecondary,
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    lineHeight: 20,
  },
  calloutStatus: {
    color: C.tint,
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
  },
  claimedCard: {
    backgroundColor: C.backgroundCard,
    borderColor: C.border,
    borderRadius: 18,
    borderWidth: 1,
    gap: 6,
    padding: 16,
  },
  claimedKicker: {
    color: C.textMuted,
    fontFamily: "Inter_600SemiBold",
    fontSize: 11,
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  claimedValue: {
    color: C.text,
    fontFamily: "Inter_700Bold",
    fontSize: 18,
  },
  playerRow: {
    alignItems: "center",
    backgroundColor: C.backgroundCard,
    borderColor: C.border,
    borderRadius: 18,
    borderWidth: 1,
    flexDirection: "row",
    gap: 12,
    padding: 16,
  },
  playerName: {
    color: C.text,
    fontFamily: "Inter_700Bold",
    fontSize: 15,
  },
  playerMeta: {
    color: C.textMuted,
    fontFamily: "Inter_500Medium",
    fontSize: 12,
  },
  playerRating: {
    color: C.tint,
    fontFamily: "Inter_700Bold",
    fontSize: 18,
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
  sectionLabel: {
    color: C.textMuted,
    fontFamily: "Inter_600SemiBold",
    fontSize: 11,
    letterSpacing: 0.8,
    marginTop: 6,
    textTransform: "uppercase",
  },
  modalList: {
    maxHeight: 220,
  },
  modalOption: {
    backgroundColor: C.backgroundCard,
    borderColor: C.border,
    borderRadius: 14,
    borderWidth: 1,
    gap: 4,
    marginBottom: 10,
    padding: 14,
  },
  modalOptionName: {
    color: C.text,
    fontFamily: "Inter_700Bold",
    fontSize: 15,
  },
  modalOptionMeta: {
    color: C.textMuted,
    fontFamily: "Inter_500Medium",
    fontSize: 12,
  },
  emptyText: {
    color: C.textSecondary,
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    paddingVertical: 12,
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
  modalActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 4,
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
  statsCard: {
    backgroundColor: C.backgroundCard,
    borderColor: C.border,
    borderRadius: 18,
    borderWidth: 1,
    gap: 12,
    padding: 16,
  },
  statsTitle: {
    color: C.text,
    fontFamily: "Inter_700Bold",
    fontSize: 16,
  },
  statsGrid: {
    flexDirection: "row",
    gap: 10,
  },
  statsMetric: {
    backgroundColor: C.background,
    borderColor: C.border,
    borderRadius: 16,
    borderWidth: 1,
    flex: 1,
    gap: 4,
    padding: 14,
  },
  statsValue: {
    color: C.tint,
    fontFamily: "Inter_700Bold",
    fontSize: 20,
  },
  statsLabel: {
    color: C.textMuted,
    fontFamily: "Inter_500Medium",
    fontSize: 12,
  },
});
