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
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import Colors from "@/constants/colors";
import { listRankings } from "@/features/rankings/ranking-service";
import {
  PAGE_MAX_WIDTH,
  ResponsiveInset,
  ResponsiveScrollView,
  useResponsiveLayout,
} from "@/features/shared/responsive";

const C = Colors.light;

export function RankingsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { isDesktop } = useResponsiveLayout();
  const rankingsQuery = useQuery({
    queryKey: ["rankings"],
    queryFn: listRankings,
  });

  const rows = rankingsQuery.data ?? [];
  const summary = useMemo(() => {
    const playedRows = rows.filter((row) => row.played > 0);
    const bestWinRate = playedRows.reduce<{ name: string; winRate: number } | null>((best, row) => {
      const winRate = Math.round((row.wins / row.played) * 100);
      if (!best || winRate > best.winRate) {
        return { name: row.display_name, winRate };
      }
      return best;
    }, null);

    return {
      activePlayers: playedRows.length,
      bestWinRate,
      topRated: rows[0] ?? null,
    };
  }, [rows]);

  return (
    <View style={[styles.screen, { paddingTop: Math.max(insets.top, 16) }]}>
      <ResponsiveInset maxWidth={PAGE_MAX_WIDTH}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Global Ladder</Text>
          <Text style={styles.headerSubtitle}>
            Elo-based ranking across every recorded club match.
          </Text>
        </View>
      </ResponsiveInset>

      <ResponsiveScrollView
        contentStyle={styles.page}
        contentContainerStyle={{ paddingBottom: insets.bottom + 96 }}
        maxWidth={PAGE_MAX_WIDTH}
        showsVerticalScrollIndicator={false}
      >

        {isDesktop ? (
          <View style={styles.desktopGrid}>
            <View style={styles.tableColumn}>
              {rankingsQuery.isLoading ? (
                <Text style={styles.stateText}>Loading rankings...</Text>
              ) : rankingsQuery.isError ? (
                <Text style={styles.stateText}>Could not load rankings right now.</Text>
              ) : rows.length === 0 ? (
                <Text style={styles.stateText}>No players yet.</Text>
              ) : (
                rows.map((row, index) => {
                  const winRate = row.played === 0 ? 0 : Math.round((row.wins / row.played) * 100);
                  return (
                    <Pressable
                      key={row.player_id}
                      onPress={() =>
                        router.push({
                          pathname: "/players/[id]",
                          params: { id: row.player_id },
                        } as const)
                      }
                      style={[styles.row, index === 0 && styles.rowTop]}
                    >
                      <View style={styles.rankCell}>
                        {index === 0 ? (
                          <Ionicons name="trophy" color="#FFD60A" size={18} />
                        ) : (
                          <Text style={styles.rankText}>{index + 1}</Text>
                        )}
                      </View>

                      <View style={styles.nameCell}>
                        <Text numberOfLines={1} style={styles.nameText}>
                          {row.display_name}
                        </Text>
                        <Text style={styles.metaText}>
                          {row.claimed_by_user_id ? "Claimed" : "Unclaimed"}
                        </Text>
                      </View>

                      <View style={styles.statCell}>
                        <Text style={styles.ratingText}>{row.rating}</Text>
                        <Text style={styles.metaText}>{winRate}% WR</Text>
                      </View>

                      <View style={styles.recordCell}>
                        <Text style={styles.recordText}>
                          {row.wins}-{row.losses}
                        </Text>
                        <Text style={styles.metaText}>{row.played} played</Text>
                      </View>
                    </Pressable>
                  );
                })
              )}
            </View>

            <View style={styles.sidebar}>
              <View style={styles.summaryCard}>
                <Text style={styles.summaryKicker}>Snapshot</Text>
                <Text style={styles.summaryTitle}>Club ladder at a glance</Text>
                <View style={styles.summaryGrid}>
                  <View style={styles.summaryMetric}>
                    <Text style={styles.summaryValue}>{rows.length}</Text>
                    <Text style={styles.summaryLabel}>Players</Text>
                  </View>
                  <View style={styles.summaryMetric}>
                    <Text style={styles.summaryValue}>{summary.activePlayers}</Text>
                    <Text style={styles.summaryLabel}>Active</Text>
                  </View>
                  <View style={styles.summaryMetric}>
                    <Text style={styles.summaryValue}>{summary.topRated?.rating ?? "—"}</Text>
                    <Text style={styles.summaryLabel}>Top rating</Text>
                  </View>
                  <View style={styles.summaryMetric}>
                    <Text style={styles.summaryValue}>
                      {summary.bestWinRate ? `${summary.bestWinRate.winRate}%` : "—"}
                    </Text>
                    <Text style={styles.summaryLabel}>Best WR</Text>
                  </View>
                </View>
              </View>

              <View style={styles.summaryCard}>
                <Text style={styles.summaryKicker}>Top ranked</Text>
                <View style={styles.topList}>
                  {rows.slice(0, 5).map((row, index) => (
                    <Pressable
                      key={row.player_id}
                      onPress={() =>
                        router.push({
                          pathname: "/players/[id]",
                          params: { id: row.player_id },
                        } as const)
                      }
                      style={styles.topRow}
                    >
                      <Text style={styles.topIndex}>{index + 1}</Text>
                      <View style={{ flex: 1 }}>
                        <Text numberOfLines={1} style={styles.topName}>
                          {row.display_name}
                        </Text>
                        <Text style={styles.metaText}>{row.played} played</Text>
                      </View>
                      <Text style={styles.topRating}>{row.rating}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            </View>
          </View>
        ) : (
          <>
            {rankingsQuery.isLoading ? (
              <Text style={styles.stateText}>Loading rankings...</Text>
            ) : rankingsQuery.isError ? (
              <Text style={styles.stateText}>Could not load rankings right now.</Text>
            ) : rows.length === 0 ? (
              <Text style={styles.stateText}>No players yet.</Text>
            ) : (
              rows.map((row, index) => {
                const winRate = row.played === 0 ? 0 : Math.round((row.wins / row.played) * 100);
                return (
                  <Pressable
                    key={row.player_id}
                    onPress={() =>
                      router.push({
                        pathname: "/players/[id]",
                        params: { id: row.player_id },
                      } as const)
                    }
                    style={[styles.row, index === 0 && styles.rowTop]}
                  >
                    <View style={styles.rankCell}>
                      {index === 0 ? (
                        <Ionicons name="trophy" color="#FFD60A" size={18} />
                      ) : (
                        <Text style={styles.rankText}>{index + 1}</Text>
                      )}
                    </View>

                    <View style={styles.nameCell}>
                      <Text numberOfLines={1} style={styles.nameText}>
                        {row.display_name}
                      </Text>
                      <Text style={styles.metaText}>
                        {row.claimed_by_user_id ? "Claimed" : "Unclaimed"}
                      </Text>
                    </View>

                    <View style={styles.statCell}>
                      <Text style={styles.ratingText}>{row.rating}</Text>
                      <Text style={styles.metaText}>{winRate}% WR</Text>
                    </View>

                    <View style={styles.recordCell}>
                      <Text style={styles.recordText}>
                        {row.wins}-{row.losses}
                      </Text>
                      <Text style={styles.metaText}>{row.played} played</Text>
                    </View>
                  </Pressable>
                );
              })
            )}
          </>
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
    gap: 4,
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
  content: {
    gap: 12,
  },
  page: {
    gap: 16,
    paddingBottom: 8,
  },
  stateText: {
    color: C.textSecondary,
    fontFamily: "Inter_500Medium",
    fontSize: 14,
    paddingHorizontal: 4,
    paddingVertical: 20,
  },
  row: {
    alignItems: "center",
    backgroundColor: C.backgroundCard,
    borderColor: C.border,
    borderRadius: 18,
    borderWidth: 1,
    flexDirection: "row",
    gap: 12,
    padding: 16,
  },
  rowTop: {
    backgroundColor: "#FFF6E7",
    borderColor: "#FFD60A55",
  },
  rankCell: {
    width: 28,
    alignItems: "center",
  },
  rankText: {
    color: C.textMuted,
    fontFamily: "Inter_700Bold",
    fontSize: 16,
  },
  nameCell: {
    flex: 1,
    gap: 2,
  },
  nameText: {
    color: C.text,
    fontFamily: "Inter_700Bold",
    fontSize: 15,
  },
  statCell: {
    alignItems: "flex-end",
    width: 72,
  },
  recordCell: {
    alignItems: "flex-end",
    width: 70,
  },
  ratingText: {
    color: C.tint,
    fontFamily: "Inter_700Bold",
    fontSize: 18,
  },
  recordText: {
    color: C.text,
    fontFamily: "Inter_700Bold",
    fontSize: 14,
  },
  metaText: {
    color: C.textMuted,
    fontFamily: "Inter_500Medium",
    fontSize: 11,
  },
  desktopGrid: {
    flexDirection: "row",
    gap: 16,
  },
  tableColumn: {
    flex: 1.5,
    gap: 12,
    minWidth: 0,
  },
  sidebar: {
    flex: 0.85,
    gap: 16,
    minWidth: 320,
  },
  summaryCard: {
    backgroundColor: C.backgroundCard,
    borderColor: C.border,
    borderRadius: 18,
    borderWidth: 1,
    gap: 14,
    padding: 18,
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
  summaryGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  summaryMetric: {
    backgroundColor: C.background,
    borderColor: C.border,
    borderRadius: 16,
    borderWidth: 1,
    flexBasis: "46%",
    flexGrow: 1,
    gap: 4,
    padding: 14,
  },
  summaryValue: {
    color: C.tint,
    fontFamily: "Inter_700Bold",
    fontSize: 22,
  },
  summaryLabel: {
    color: C.textMuted,
    fontFamily: "Inter_500Medium",
    fontSize: 12,
  },
  topList: {
    gap: 10,
  },
  topRow: {
    alignItems: "center",
    backgroundColor: C.background,
    borderColor: C.border,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: "row",
    gap: 10,
    padding: 14,
  },
  topIndex: {
    color: C.textMuted,
    fontFamily: "Inter_700Bold",
    fontSize: 14,
    width: 20,
  },
  topName: {
    color: C.text,
    fontFamily: "Inter_700Bold",
    fontSize: 14,
  },
  topRating: {
    color: C.tint,
    fontFamily: "Inter_700Bold",
    fontSize: 16,
  },
});
