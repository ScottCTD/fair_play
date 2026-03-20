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
import { View, Text, Pressable } from "@/tw";

export function RankingsScreen() {
  const router = useRouter();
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
          isTop ? "bg-warning-soft border-warning/30" : "bg-surface border-border",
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
            {row.wins}W-{row.losses}L-{row.ties}T · {winRate}%
          </Text>
        </View>

        <View className="items-end">
          <Text className="text-brand font-bold text-lg">{row.rating}</Text>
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
        <View className="flex-row flex-wrap gap-2">
          <StatCard value={rows.length} label="Players" />
          <StatCard value={summary.activePlayers} label="Active" />
          <StatCard value={summary.topRated?.rating ?? "—"} label="Top Elo" />
          <StatCard
            value={summary.bestWinRate ? `${summary.bestWinRate.winRate}%` : "—"}
            label="Best WR"
          />
        </View>

        {rankingsQuery.isLoading ? (
          <><SkeletonCard /><SkeletonCard /><SkeletonCard /></>
        ) : rankingsQuery.isError ? (
          <EmptyState message="Could not load rankings right now." />
        ) : rows.length === 0 ? (
          <EmptyState message="No players yet." />
        ) : (
          rows.map(renderRow)
        )}
      </PageScroll>
    </PageLayout>
  );
}
