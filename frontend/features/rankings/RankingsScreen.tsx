/*
CALLING SPEC:
  import { RankingsScreen } from "@/features/rankings/RankingsScreen";

  <RankingsScreen />

UI behavior:
  - Reads the global Elo ladder from Supabase via React Query.
  - Lets users jump into player detail screens.
*/

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import React, { useMemo } from "react";

import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader, PageLayout, PageScroll } from "@/components/ui/PageLayout";
import { SkeletonCard } from "@/components/ui/Skeleton";
import { StatCard } from "@/components/ui/StatCard";
import { listRankings } from "@/features/rankings/ranking-service";
import { useResponsiveLayout } from "@/features/shared/responsive";
import { View, Text, Pressable } from "@/tw";

export function RankingsScreen() {
  const router = useRouter();
  const { isDesktop } = useResponsiveLayout();
  const rankingsQuery = useQuery({ queryKey: ["rankings"], queryFn: listRankings });

  const rows = rankingsQuery.data ?? [];
  const summary = useMemo(() => {
    const playedRows = rows.filter((r) => r.played > 0);
    const bestWinRate = playedRows.reduce<{ name: string; winRate: number } | null>((best, r) => {
      const wr = Math.round((r.wins / r.played) * 100);
      if (!best || wr > best.winRate) return { name: r.display_name, winRate: wr };
      return best;
    }, null);
    return { activePlayers: playedRows.length, bestWinRate, topRated: rows[0] ?? null };
  }, [rows]);

  const openPlayer = (id: string) =>
    router.push({ pathname: "/players/[id]", params: { id } } as const);

  const renderRow = (row: (typeof rows)[number], index: number) => {
    const winRate = row.played === 0 ? 0 : Math.round((row.wins / row.played) * 100);
    const isTop = index === 0;
    return (
      <Pressable
        key={row.player_id}
        onPress={() => openPlayer(row.player_id)}
        className={[
          "flex-row items-center gap-3 p-4 rounded-2xl border active:opacity-75",
          isTop ? "bg-amber-50 border-amber-200" : "bg-surface border-border",
        ].join(" ")}
      >
        <View className="w-7 items-center">
          {isTop ? (
            <Ionicons name="trophy" color="#F59E0B" size={18} />
          ) : (
            <Text className="text-text-muted font-bold text-base">{index + 1}</Text>
          )}
        </View>

        <View className="flex-1 gap-0.5">
          <Text className="text-text font-bold text-sm" numberOfLines={1}>
            {row.display_name}
          </Text>
          <Text className="text-text-muted text-xs">
            {row.claimed_by_user_id ? "Claimed" : "Unclaimed"}
          </Text>
        </View>

        <View className="items-end" style={{ width: 72 }}>
          <Text className="text-brand font-bold text-lg">{row.rating}</Text>
          <Text className="text-text-muted text-xs">{winRate}% WR</Text>
        </View>

        <View className="items-end" style={{ width: 64 }}>
          <Text className="text-text font-bold text-sm">
            {row.wins}-{row.losses}
          </Text>
          <Text className="text-text-muted text-xs">{row.played} played</Text>
        </View>
      </Pressable>
    );
  };

  return (
    <PageLayout>
      <PageHeader
        title="Global Ladder"
        subtitle="Elo-based ranking across every recorded club match."
      />

      <PageScroll>
        <View style={isDesktop ? { flexDirection: "row", gap: 16 } : { gap: 12 }}>
          {/* Table */}
          <View style={isDesktop ? { flex: 1.5, gap: 12 } : { gap: 10 }}>
            {rankingsQuery.isLoading ? (
              <><SkeletonCard /><SkeletonCard /><SkeletonCard /></>
            ) : rankingsQuery.isError ? (
              <EmptyState message="Could not load rankings right now." />
            ) : rows.length === 0 ? (
              <EmptyState message="No players yet." />
            ) : (
              rows.map(renderRow)
            )}
          </View>

          {/* Sidebar */}
          {isDesktop && (
            <View style={{ width: 288, gap: 12 }}>
              <View className="bg-surface border border-border rounded-2xl p-4 gap-3">
                <Text className="text-text-muted text-xs font-semibold uppercase tracking-widest">
                  Snapshot
                </Text>
                <Text className="text-text font-bold text-base">Club ladder at a glance</Text>
                <View className="flex-row flex-wrap gap-2">
                  <StatCard value={rows.length} label="Players" />
                  <StatCard value={summary.activePlayers} label="Active" />
                  <StatCard value={summary.topRated?.rating ?? "—"} label="Top rating" />
                  <StatCard
                    value={summary.bestWinRate ? `${summary.bestWinRate.winRate}%` : "—"}
                    label="Best WR"
                  />
                </View>
              </View>

              <View className="bg-surface border border-border rounded-2xl p-4 gap-2">
                <Text className="text-text-muted text-xs font-semibold uppercase tracking-widest">
                  Top ranked
                </Text>
                {rows.slice(0, 5).map((row, index) => (
                  <Pressable
                    key={row.player_id}
                    onPress={() => openPlayer(row.player_id)}
                    className="flex-row items-center gap-3 bg-surface-raised border border-border rounded-xl p-3 active:opacity-75"
                  >
                    <Text className="text-text-muted font-bold text-sm" style={{ width: 20 }}>
                      {index + 1}
                    </Text>
                    <View className="flex-1">
                      <Text className="text-text font-bold text-sm" numberOfLines={1}>
                        {row.display_name}
                      </Text>
                      <Text className="text-text-muted text-xs">{row.played} played</Text>
                    </View>
                    <Text className="text-brand font-bold text-base">{row.rating}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          )}
        </View>
      </PageScroll>
    </PageLayout>
  );
}
