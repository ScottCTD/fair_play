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
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import Colors from "@/constants/colors";
import { formatRatingDelta, formatRelativeDate } from "@/features/shared/format";
import {
  PAGE_MAX_WIDTH,
  ResponsiveInset,
  ResponsiveScrollView,
  useResponsiveLayout,
} from "@/features/shared/responsive";
import { getPlayer, getPlayerHistory } from "@/features/players/player-service";

const C = Colors.light;

export function PlayerDetailScreen({ playerId }: { playerId: string }) {
  const insets = useSafeAreaInsets();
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

  return (
    <View style={[styles.screen, { paddingTop: Math.max(insets.top, 16) }]}>
      <ResponsiveInset maxWidth={PAGE_MAX_WIDTH}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} style={styles.backButton}>
            <Text style={styles.backButtonText}>Back</Text>
          </Pressable>
        </View>
      </ResponsiveInset>

      <ResponsiveScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 48 }}
        contentStyle={[styles.content, isDesktop && styles.contentDesktop]}
        showsVerticalScrollIndicator={false}
      >
        {playerQuery.isLoading ? (
          <Text style={styles.stateText}>Loading player...</Text>
        ) : playerQuery.isError || !playerQuery.data ? (
          <Text style={styles.stateText}>Could not load this player.</Text>
        ) : isDesktop ? (
          <View style={styles.desktopGrid}>
            <View style={styles.leftColumn}>
              <View style={styles.heroCard}>
                <Text style={styles.playerName}>{playerQuery.data.display_name}</Text>
                <Text style={styles.playerMeta}>
                  {playerQuery.data.claimed_by_user_id ? "Claimed" : "Unclaimed"} profile
                </Text>

                <View style={styles.heroStats}>
                  <View style={styles.statPill}>
                    <Text style={styles.statPillValue}>{playerQuery.data.rating}</Text>
                    <Text style={styles.statPillLabel}>Elo</Text>
                  </View>
                  <View style={styles.statPill}>
                    <Text style={styles.statPillValue}>{stats.wins}</Text>
                    <Text style={styles.statPillLabel}>Wins</Text>
                  </View>
                  <View style={styles.statPill}>
                    <Text style={styles.statPillValue}>{stats.losses}</Text>
                    <Text style={styles.statPillLabel}>Losses</Text>
                  </View>
                </View>
              </View>

              <View style={styles.summaryCard}>
                <Text style={styles.summaryKicker}>Snapshot</Text>
                <View style={styles.summaryGrid}>
                  <View style={styles.summaryMetric}>
                    <Text style={styles.summaryValue}>{stats.wins}</Text>
                    <Text style={styles.summaryLabel}>Wins</Text>
                  </View>
                  <View style={styles.summaryMetric}>
                    <Text style={styles.summaryValue}>{stats.losses}</Text>
                    <Text style={styles.summaryLabel}>Losses</Text>
                  </View>
                  <View style={styles.summaryMetric}>
                    <Text style={styles.summaryValue}>{stats.voids}</Text>
                    <Text style={styles.summaryLabel}>Voids</Text>
                  </View>
                </View>
              </View>
            </View>

            <View style={styles.rightColumn}>
              <View style={styles.summaryCard}>
                <Text style={styles.summaryKicker}>Battle history</Text>
                {historyQuery.isLoading ? (
                  <Text style={styles.stateText}>Loading history...</Text>
                ) : history.length === 0 ? (
                  <Text style={styles.stateText}>No recorded matches yet.</Text>
                ) : (
                  <View style={styles.historyList}>
                    {history.map((item) => (
                      <View key={item.match_id} style={styles.historyRow}>
                        <View style={{ flex: 1, gap: 3 }}>
                          <Text style={styles.historyTitle}>vs {item.opponent_name}</Text>
                          <Text style={styles.historyMeta}>
                            {item.session_title} · {formatRelativeDate(item.completed_at)}
                          </Text>
                        </View>
                        <View style={styles.historyRight}>
                          <Text
                            style={[
                              styles.historyDelta,
                              (item.rating_delta ?? 0) >= 0 ? styles.deltaPositive : styles.deltaNegative,
                            ]}
                          >
                            {formatRatingDelta(item.rating_delta)}
                          </Text>
                          <Text style={styles.historyMeta}>{item.outcome.replace("_", " ")}</Text>
                        </View>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            </View>
          </View>
        ) : (
          <>
            <View style={styles.heroCard}>
              <Text style={styles.playerName}>{playerQuery.data.display_name}</Text>
              <Text style={styles.playerMeta}>
                {playerQuery.data.claimed_by_user_id ? "Claimed" : "Unclaimed"} profile
              </Text>

              <View style={styles.heroStats}>
                <View style={styles.statPill}>
                  <Text style={styles.statPillValue}>{playerQuery.data.rating}</Text>
                  <Text style={styles.statPillLabel}>Elo</Text>
                </View>
                <View style={styles.statPill}>
                  <Text style={styles.statPillValue}>{stats.wins}</Text>
                  <Text style={styles.statPillLabel}>Wins</Text>
                </View>
                <View style={styles.statPill}>
                  <Text style={styles.statPillValue}>{stats.losses}</Text>
                  <Text style={styles.statPillLabel}>Losses</Text>
                </View>
              </View>
            </View>

            <Text style={styles.sectionTitle}>Battle history</Text>
            {historyQuery.isLoading ? (
              <Text style={styles.stateText}>Loading history...</Text>
            ) : history.length === 0 ? (
              <Text style={styles.stateText}>No recorded matches yet.</Text>
            ) : (
              history.map((item) => (
                <View key={item.match_id} style={styles.historyRow}>
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text style={styles.historyTitle}>vs {item.opponent_name}</Text>
                    <Text style={styles.historyMeta}>
                      {item.session_title} · {formatRelativeDate(item.completed_at)}
                    </Text>
                  </View>
                  <View style={styles.historyRight}>
                    <Text
                      style={[
                        styles.historyDelta,
                        (item.rating_delta ?? 0) >= 0 ? styles.deltaPositive : styles.deltaNegative,
                      ]}
                    >
                      {formatRatingDelta(item.rating_delta)}
                    </Text>
                    <Text style={styles.historyMeta}>{item.outcome.replace("_", " ")}</Text>
                  </View>
                </View>
              ))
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
    paddingHorizontal: 20,
    paddingVertical: 8,
  },
  backButton: {
    alignSelf: "flex-start",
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
  content: {
    gap: 14,
  },
  contentDesktop: {
    flexDirection: "row",
    gap: 16,
  },
  desktopGrid: {
    flexDirection: "row",
    gap: 16,
  },
  leftColumn: {
    flex: 0.85,
    gap: 12,
    minWidth: 0,
  },
  rightColumn: {
    flex: 1.15,
    minWidth: 0,
  },
  stateText: {
    color: C.textSecondary,
    fontFamily: "Inter_500Medium",
    fontSize: 14,
    paddingVertical: 20,
  },
  heroCard: {
    backgroundColor: C.backgroundCard,
    borderColor: C.border,
    borderRadius: 22,
    borderWidth: 1,
    gap: 8,
    padding: 20,
  },
  summaryCard: {
    backgroundColor: C.backgroundCard,
    borderColor: C.border,
    borderRadius: 22,
    borderWidth: 1,
    gap: 14,
    padding: 20,
  },
  summaryKicker: {
    color: C.textMuted,
    fontFamily: "Inter_600SemiBold",
    fontSize: 11,
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  summaryGrid: {
    flexDirection: "row",
    gap: 10,
  },
  summaryMetric: {
    backgroundColor: C.background,
    borderColor: C.border,
    borderRadius: 16,
    borderWidth: 1,
    flex: 1,
    gap: 4,
    padding: 14,
  },
  summaryValue: {
    color: C.tint,
    fontFamily: "Inter_700Bold",
    fontSize: 20,
  },
  summaryLabel: {
    color: C.textMuted,
    fontFamily: "Inter_500Medium",
    fontSize: 11,
    textTransform: "uppercase",
  },
  playerName: {
    color: C.text,
    fontFamily: "Inter_700Bold",
    fontSize: 28,
  },
  playerMeta: {
    color: C.textSecondary,
    fontFamily: "Inter_400Regular",
    fontSize: 14,
  },
  heroStats: {
    flexDirection: "row",
    gap: 10,
    marginTop: 8,
  },
  statPill: {
    backgroundColor: C.background,
    borderColor: C.border,
    borderRadius: 16,
    borderWidth: 1,
    flex: 1,
    padding: 14,
  },
  statPillValue: {
    color: C.tint,
    fontFamily: "Inter_700Bold",
    fontSize: 20,
  },
  statPillLabel: {
    color: C.textMuted,
    fontFamily: "Inter_500Medium",
    fontSize: 11,
    marginTop: 4,
    textTransform: "uppercase",
  },
  sectionTitle: {
    color: C.text,
    fontFamily: "Inter_700Bold",
    fontSize: 18,
    marginTop: 4,
  },
  historyList: {
    gap: 12,
  },
  historyRow: {
    alignItems: "center",
    backgroundColor: C.backgroundCard,
    borderColor: C.border,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: "row",
    gap: 12,
    padding: 16,
  },
  historyTitle: {
    color: C.text,
    fontFamily: "Inter_700Bold",
    fontSize: 15,
  },
  historyMeta: {
    color: C.textMuted,
    fontFamily: "Inter_500Medium",
    fontSize: 12,
  },
  historyRight: {
    alignItems: "flex-end",
    gap: 2,
  },
  historyDelta: {
    fontFamily: "Inter_700Bold",
    fontSize: 16,
  },
  deltaPositive: {
    color: C.success,
  },
  deltaNegative: {
    color: "#FF453A",
  },
});
