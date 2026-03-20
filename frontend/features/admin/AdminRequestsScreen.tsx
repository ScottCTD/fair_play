/*
CALLING SPEC:
  import { AdminRequestsScreen } from "@/features/admin/AdminRequestsScreen";

  <AdminRequestsScreen />

UI behavior:
  - Shows pending player claim requests to admins.
  - Supports approve and reject actions.
*/

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import React, { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import Colors from "@/constants/colors";
import { useAuth } from "@/features/auth/AuthProvider";
import { approveClaimRequest, listPendingClaimRequests, rejectClaimRequest } from "@/features/players/player-service";
import { showAlert } from "@/features/shared/feedback";
import {
  PAGE_MAX_WIDTH,
  ResponsiveInset,
  ResponsiveScrollView,
  useResponsiveLayout,
} from "@/features/shared/responsive";
import { clearCacheByPrefix } from "@/lib/cache";

const C = Colors.light;

export function AdminRequestsScreen() {
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const router = useRouter();
  const { isAdmin } = useAuth();
  const { isDesktop } = useResponsiveLayout();

  const requestsQuery = useQuery({
    queryKey: ["admin-requests"],
    queryFn: listPendingClaimRequests,
  });

  const requests = requestsQuery.data ?? [];
  const stats = useMemo(
    () => ({
      pending: requests.length,
    }),
    [requests.length]
  );

  const approveMutation = useMutation({
    mutationFn: approveClaimRequest,
    onSuccess: async () => {
      await clearCacheByPrefix();
      await queryClient.invalidateQueries();
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : "Approve failed.";
      showAlert("Could not approve request", message);
    },
  });

  const rejectMutation = useMutation({
    mutationFn: rejectClaimRequest,
    onSuccess: async () => {
      await clearCacheByPrefix();
      await queryClient.invalidateQueries();
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : "Reject failed.";
      showAlert("Could not reject request", message);
    },
  });

  return (
    <View style={[styles.screen, { paddingTop: Math.max(insets.top, 16) }]}>
      <ResponsiveInset maxWidth={PAGE_MAX_WIDTH}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} style={styles.backButton}>
            <Text style={styles.backButtonText}>Back</Text>
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Claim requests</Text>
            <Text style={styles.headerSubtitle}>Approve player ownership and member access.</Text>
          </View>
        </View>
      </ResponsiveInset>

      <ResponsiveScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 48 }}
        contentStyle={[styles.content, isDesktop && styles.contentDesktop]}
        showsVerticalScrollIndicator={false}
      >
        {isDesktop ? (
          <View style={styles.desktopGrid}>
            <View style={styles.queueColumn}>
              {!isAdmin ? (
                <Text style={styles.stateText}>Admin access is required for this screen.</Text>
              ) : requestsQuery.isLoading ? (
                <Text style={styles.stateText}>Loading requests...</Text>
              ) : requests.length ? (
                <View style={styles.requestList}>
                  {requests.map((request) => (
                    <View key={request.id} style={styles.requestCard}>
                      <Text style={styles.requestTitle}>{request.requester_email}</Text>
                      <Text style={styles.requestBody}>
                        {request.existing_player_name
                          ? `Wants to claim ${request.existing_player_name}`
                          : `Proposed new player: ${request.proposed_player_name}`}
                      </Text>

                      <View style={styles.actionRow}>
                        <Pressable
                          disabled={approveMutation.isPending || rejectMutation.isPending}
                          onPress={() => approveMutation.mutate(request.id)}
                          style={styles.approveButton}
                        >
                          <Text style={styles.approveButtonText}>Approve</Text>
                        </Pressable>
                        <Pressable
                          disabled={approveMutation.isPending || rejectMutation.isPending}
                          onPress={() => rejectMutation.mutate(request.id)}
                          style={styles.rejectButton}
                        >
                          <Text style={styles.rejectButtonText}>Reject</Text>
                        </Pressable>
                      </View>
                    </View>
                  ))}
                </View>
              ) : (
                <Text style={styles.stateText}>No pending requests.</Text>
              )}
            </View>

            <View style={styles.sidebar}>
              <View style={styles.summaryCard}>
                <Text style={styles.summaryKicker}>Review queue</Text>
                <Text style={styles.summaryTitle}>{stats.pending} pending requests</Text>
                <Text style={styles.summaryBody}>
                  Each approval links a user to a player profile and unlocks session creation plus match
                  entry for that account.
                </Text>
              </View>

              <View style={styles.summaryCard}>
                <Text style={styles.summaryKicker}>Workflow</Text>
                <Text style={styles.summaryBody}>
                  Use the queue on the left to approve or reject claim requests. The roster and ranking
                  views update globally after each change.
                </Text>
              </View>
            </View>
          </View>
        ) : !isAdmin ? (
          <Text style={styles.stateText}>Admin access is required for this screen.</Text>
        ) : requestsQuery.isLoading ? (
          <Text style={styles.stateText}>Loading requests...</Text>
        ) : requests.length ? (
          requests.map((request) => (
            <View key={request.id} style={styles.requestCard}>
              <Text style={styles.requestTitle}>{request.requester_email}</Text>
              <Text style={styles.requestBody}>
                {request.existing_player_name
                  ? `Wants to claim ${request.existing_player_name}`
                  : `Proposed new player: ${request.proposed_player_name}`}
              </Text>

              <View style={styles.actionRow}>
                <Pressable
                  disabled={approveMutation.isPending || rejectMutation.isPending}
                  onPress={() => approveMutation.mutate(request.id)}
                  style={styles.approveButton}
                >
                  <Text style={styles.approveButtonText}>Approve</Text>
                </Pressable>
                <Pressable
                  disabled={approveMutation.isPending || rejectMutation.isPending}
                  onPress={() => rejectMutation.mutate(request.id)}
                  style={styles.rejectButton}
                >
                  <Text style={styles.rejectButtonText}>Reject</Text>
                </Pressable>
              </View>
            </View>
          ))
        ) : (
          <Text style={styles.stateText}>No pending requests.</Text>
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
  header: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  backButton: {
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
  headerTitle: {
    color: C.text,
    fontFamily: "Inter_700Bold",
    fontSize: 22,
  },
  headerSubtitle: {
    color: C.textSecondary,
    fontFamily: "Inter_400Regular",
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
  queueColumn: {
    flex: 1.25,
    gap: 12,
    minWidth: 0,
  },
  requestList: {
    gap: 12,
  },
  sidebar: {
    flex: 0.8,
    gap: 12,
    minWidth: 300,
  },
  stateText: {
    color: C.textSecondary,
    fontFamily: "Inter_500Medium",
    fontSize: 14,
    paddingVertical: 20,
  },
  requestCard: {
    backgroundColor: C.backgroundCard,
    borderColor: C.border,
    borderRadius: 18,
    borderWidth: 1,
    gap: 10,
    padding: 16,
  },
  requestTitle: {
    color: C.text,
    fontFamily: "Inter_700Bold",
    fontSize: 16,
  },
  requestBody: {
    color: C.textSecondary,
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    lineHeight: 20,
  },
  actionRow: {
    flexDirection: "row",
    gap: 10,
  },
  approveButton: {
    alignItems: "center",
    backgroundColor: C.success,
    borderRadius: 12,
    flex: 1,
    paddingVertical: 12,
  },
  approveButtonText: {
    color: "#FFFFFF",
    fontFamily: "Inter_700Bold",
    fontSize: 13,
  },
  rejectButton: {
    alignItems: "center",
    backgroundColor: "#FF453A",
    borderRadius: 12,
    flex: 1,
    paddingVertical: 12,
  },
  rejectButtonText: {
    color: "#FFFFFF",
    fontFamily: "Inter_700Bold",
    fontSize: 13,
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
    fontSize: 18,
  },
  summaryBody: {
    color: C.textSecondary,
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    lineHeight: 20,
  },
});
