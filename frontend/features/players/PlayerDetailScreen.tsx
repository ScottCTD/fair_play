/*
CALLING SPEC:
  import { PlayerDetailScreen } from "@/features/players/PlayerDetailScreen";

  <PlayerDetailScreen playerId="..." />

UI behavior:
  - Shows the player profile plus chronological battle history.
  - Reads from players and player_history.
*/

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import React, { useMemo } from "react";

import { Avatar } from "@/components/ui/Avatar";
import { PageHeader, PageLayout, PageScroll } from "@/components/ui/PageLayout";
import { SkeletonCard } from "@/components/ui/Skeleton";
import { StatCard } from "@/components/ui/StatCard";
import { formatRatingDelta, formatRelativeDate } from "@/features/shared/format";
import { getPlayer, getPlayerHistory } from "@/features/players/player-service";
import { useResponsiveLayout } from "@/features/shared/responsive";
import { View, Text, Pressable } from "@/tw";

export function PlayerDetailScreen({ playerId }: { playerId: string }) {
  const router = useRouter();
  const { isDesktop } = useResponsiveLayout();
  const playerQuery = useQuery({
    queryKey: ["player", playerId],
    queryFn: () => getPlayer(playerId),
  });
  const historyQuery = useQuery({
    queryKey: ["player-history", playerId],
    queryFn: () => getPlayerHistory(playerId),
  });

  const history = historyQuery.data ?? [];
  const stats = useMemo(() => {
    const wins = history.filter((item) => (item.rating_delta ?? 0) > 0).length;
    const losses = history.filter((item) => (item.rating_delta ?? 0) < 0).length;
    const voids = history.filter((item) => item.outcome === "void").length;
    return { wins, losses, voids };
  }, [history]);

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
        title={playerQuery.data?.display_name ?? "Player"}
        subtitle={
          playerQuery.data
            ? `${playerQuery.data.claimed_by_user_id ? "Claimed" : "Unclaimed"} profile`
            : undefined
        }
        backButton={backButton}
      />

      <PageScroll>
        {playerQuery.isLoading ? (
          <><SkeletonCard lines={3} /><SkeletonCard /></>
        ) : playerQuery.isError || !playerQuery.data ? (
          <Text className="text-text-secondary text-sm py-5">Could not load this player.</Text>
        ) : (
          <View style={isDesktop ? { flexDirection: "row", gap: 16 } : { gap: 12 }}>
            {/* Left column: hero + stats */}
            <View style={isDesktop ? { flex: 0.85, gap: 12 } : { gap: 12 }}>
              <View className="bg-surface border border-border rounded-2xl p-5 gap-4">
                <Avatar
                  playerId={playerQuery.data.id}
                  name={playerQuery.data.display_name}
                  size="lg"
                  showName
                />
                <View className="flex-row gap-2">
                  <StatCard value={playerQuery.data.rating} label="Elo rating" />
                  <StatCard value={stats.wins} label="Wins" />
                  <StatCard value={stats.losses} label="Losses" />
                  <StatCard value={stats.voids} label="Voids" accent={false} />
                </View>
              </View>
            </View>

            {/* Right column: match history */}
            <View style={isDesktop ? { flex: 1.15, gap: 12 } : { gap: 10 }}>
              <Text className="text-text font-bold text-lg mt-1">Battle history</Text>
              {historyQuery.isLoading ? (
                <><SkeletonCard /><SkeletonCard /></>
              ) : history.length === 0 ? (
                <Text className="text-text-muted text-sm py-2">No recorded matches yet.</Text>
              ) : (
                history.map((item) => {
                  const delta = item.rating_delta ?? 0;
                  return (
                    <View
                      key={item.match_id}
                      className="bg-surface border border-border rounded-2xl p-4 flex-row items-center gap-3"
                    >
                      <View className="flex-1 gap-0.5">
                        <Text className="text-text font-bold text-sm">vs {item.opponent_name}</Text>
                        <Text className="text-text-muted text-xs">
                          {item.session_title} · {formatRelativeDate(item.completed_at)}
                        </Text>
                      </View>
                      <View className="items-end gap-0.5">
                        <Text
                          className={[
                            "font-bold text-base",
                            delta > 0
                              ? "text-success"
                              : delta < 0
                                ? "text-danger"
                                : "text-text-muted",
                          ].join(" ")}
                        >
                          {formatRatingDelta(item.rating_delta)}
                        </Text>
                        <Text className="text-text-muted text-xs">
                          {item.outcome.replace("_", " ")}
                        </Text>
                      </View>
                    </View>
                  );
                })
              )}
            </View>
          </View>
        )}
      </PageScroll>
    </PageLayout>
  );
}
