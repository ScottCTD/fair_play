/*
CALLING SPEC:
  import { AdminRequestsScreen } from "@/features/admin/AdminRequestsScreen";

  <AdminRequestsScreen />

UI behavior:
  - Lists pending player claim requests for admin review.
  - Supports approve and reject actions.
*/

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import React, { useMemo } from "react";

import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader, PageLayout, PageScroll } from "@/components/ui/PageLayout";
import { SkeletonCard } from "@/components/ui/Skeleton";
import { StatCard } from "@/components/ui/StatCard";
import { useAuth } from "@/features/auth/AuthProvider";
import { approveClaimRequest, listPendingClaimRequests, rejectClaimRequest } from "@/features/players/player-service";
import { showAlert } from "@/features/shared/feedback";
import { useResponsiveLayout } from "@/features/shared/responsive";
import { clearCacheByPrefix } from "@/lib/cache";
import { View, Text, Pressable } from "@/tw";

export function AdminRequestsScreen() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const { isAdmin } = useAuth();
  const { isDesktop } = useResponsiveLayout();

  const requestsQuery = useQuery({
    queryKey: ["admin-requests"],
    queryFn: listPendingClaimRequests,
  });

  const requests = requestsQuery.data ?? [];
  const pendingCount = useMemo(() => requests.length, [requests.length]);

  const approveMutation = useMutation({
    mutationFn: approveClaimRequest,
    onSuccess: async () => {
      await clearCacheByPrefix();
      await queryClient.invalidateQueries();
    },
    onError: (error) => {
      showAlert(
        "Could not approve request",
        error instanceof Error ? error.message : "Approve failed."
      );
    },
  });

  const rejectMutation = useMutation({
    mutationFn: rejectClaimRequest,
    onSuccess: async () => {
      await clearCacheByPrefix();
      await queryClient.invalidateQueries();
    },
    onError: (error) => {
      showAlert(
        "Could not reject request",
        error instanceof Error ? error.message : "Reject failed."
      );
    },
  });

  const isMutating = approveMutation.isPending || rejectMutation.isPending;

  const backButton = (
    <Pressable
      onPress={() => router.back()}
      className="self-start bg-surface border border-border rounded-xl px-3 py-2 mb-2"
    >
      <Text className="text-text-secondary font-semibold text-sm">← Back</Text>
    </Pressable>
  );

  const renderRequest = (request: (typeof requests)[number]) => (
    <View key={request.id} className="bg-surface border border-border rounded-2xl p-4 gap-3">
      <View className="gap-1">
        <Text className="text-text font-bold text-base">{request.requester_email}</Text>
        <Text className="text-text-secondary text-sm leading-relaxed">
          {request.existing_player_name
            ? `Wants to claim ${request.existing_player_name}`
            : `Proposed new player: ${request.proposed_player_name}`}
        </Text>
      </View>
      <View className="flex-row gap-2">
        <Button
          variant="primary"
          size="sm"
          fullWidth
          disabled={isMutating}
          onPress={() => approveMutation.mutate(request.id)}
        >
          Approve
        </Button>
        <Button
          variant="destructive"
          size="sm"
          fullWidth
          disabled={isMutating}
          onPress={() => rejectMutation.mutate(request.id)}
        >
          Reject
        </Button>
      </View>
    </View>
  );

  return (
    <PageLayout>
      <PageHeader
        title="Claim requests"
        subtitle="Approve player ownership and member access."
        backButton={backButton}
      />

      <PageScroll>
        {!isAdmin ? (
          <EmptyState message="Admin access is required for this screen." />
        ) : (
          <View style={isDesktop ? { flexDirection: "row", gap: 16 } : { gap: 12 }}>
            {/* Queue */}
            <View style={isDesktop ? { flex: 1.25, gap: 12 } : { gap: 12 }}>
              {requestsQuery.isLoading ? (
                <><SkeletonCard /><SkeletonCard /></>
              ) : requests.length === 0 ? (
                <EmptyState message="No pending requests. The queue is clear." />
              ) : (
                requests.map(renderRequest)
              )}
            </View>

            {/* Desktop sidebar */}
            {isDesktop && (
              <View style={{ width: 288, gap: 12 }}>
                <View className="bg-surface border border-border rounded-2xl p-4 gap-3">
                  <Text className="text-text-muted text-xs font-semibold uppercase tracking-widest">
                    Review queue
                  </Text>
                  <StatCard value={pendingCount} label="Pending requests" />
                  <Text className="text-text-secondary text-sm leading-relaxed">
                    Each approval links a user to a player profile and unlocks session creation plus
                    match entry for that account.
                  </Text>
                </View>

                <View className="bg-surface border border-border rounded-2xl p-4 gap-2">
                  <Text className="text-text-muted text-xs font-semibold uppercase tracking-widest">
                    Workflow
                  </Text>
                  <Text className="text-text-secondary text-sm leading-relaxed">
                    Use the queue on the left to approve or reject claim requests. The roster and
                    ranking views update globally after each change.
                  </Text>
                </View>
              </View>
            )}
          </View>
        )}
      </PageScroll>
    </PageLayout>
  );
}
