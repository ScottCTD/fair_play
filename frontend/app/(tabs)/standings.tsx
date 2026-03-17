import React from "react";
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  Pressable,
  Alert,
  Platform,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather, Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import Animated, { FadeInDown } from "react-native-reanimated";

import Colors from "@/constants/colors";
import { useSchedule } from "@/context/ScheduleContext";
import { getPlayerColor } from "@/components/PlayerTag";

const C = Colors.light;

type StandingRow = {
  id: string;
  name: string;
  played: number;
  wins: number;
  losses: number;
  color: string;
};

export default function StandingsScreen() {
  const insets = useSafeAreaInsets();
  const { players, getPlayerStats, matches, resetStats, totalMatchesCompleted } = useSchedule();

  const rows: StandingRow[] = players
    .map((p) => {
      const stats = getPlayerStats(p.id);
      return {
        id: p.id,
        name: p.name,
        ...stats,
        color: getPlayerColor(p.id),
      };
    })
    .sort((a, b) => {
      if (b.wins !== a.wins) return b.wins - a.wins;
      if (a.losses !== b.losses) return a.losses - b.losses;
      return 0;
    });

  const topPad = Platform.OS === "web" ? 20 : Math.max(insets.top, 16);
  const bottomPad = Platform.OS === "web" ? 34 : insets.bottom;

  const handleReset = () => {
    Alert.alert("Clear Standings", "Are you sure you want to clear all cumulative stats? Current tournament progress will be kept.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Clear",
        style: "destructive",
        onPress: () => {
          if (Platform.OS !== "web") {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
          }
          resetStats();
        },
      },
    ]);
  };

  return (
    <View style={[styles.screen, { paddingTop: topPad }]}>
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Leaderboard</Text>
          <Text style={styles.headerSub}>Total {totalMatchesCompleted} matches done</Text>
        </View>
        <Pressable style={styles.resetBtn} onPress={handleReset} hitSlop={8}>
          <Feather name="trash-2" size={17} color={C.textMuted} />
          <Text style={styles.resetBtnText}>Reset</Text>
        </Pressable>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomPad + 100 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Table Header */}
        <View style={styles.tableHeader}>
          <Text style={[styles.tableHeaderCell, { flex: 0.3 }]}>#</Text>
          <Text style={[styles.tableHeaderCell, { flex: 2 }]}>Player</Text>
          <Text style={[styles.tableHeaderCell, { flex: 1, textAlign: "center" }]}>Played</Text>
          <Text style={[styles.tableHeaderCell, { flex: 1, textAlign: "center" }]}>Wins</Text>
          <Text style={[styles.tableHeaderCell, { flex: 1, textAlign: "center" }]}>Losses</Text>
          <Text style={[styles.tableHeaderCell, { flex: 1, textAlign: "center" }]}>Win %</Text>
        </View>

        {rows.map((row, idx) => {
          const pct = row.played === 0 ? 0 : Math.round((row.wins / row.played) * 100);
          return (
            <Animated.View
              key={row.id}
              entering={FadeInDown.delay(idx * 60).duration(300)}
              style={[
                styles.tableRow,
                idx === 0 && totalMatchesCompleted > 0 && styles.tableRowFirst,
              ]}
            >
              <View style={[styles.rankCell, { flex: 0.3 }]}>
                {idx === 0 && totalMatchesCompleted > 0 ? (
                  <Ionicons name="trophy" size={16} color="#FFD60A" />
                ) : (
                  <Text style={styles.rankText}>{idx + 1}</Text>
                )}
              </View>

              <View style={{ flex: 2, flexDirection: "row", alignItems: "center", gap: 10 }}>
                <View
                  style={[
                    styles.avatar,
                    { backgroundColor: row.color + "22", borderColor: row.color + "66" },
                  ]}
                >
                  <Text style={[styles.avatarText, { color: row.color }]}>{row.id}</Text>
                </View>
                <Text style={styles.nameText} numberOfLines={1}>{row.name}</Text>
              </View>

              <Text style={[styles.statCell, { flex: 1 }]}>{row.played}</Text>
              <Text style={[styles.statCell, { flex: 1, color: C.success }]}>{row.wins}</Text>
              <Text style={[styles.statCell, { flex: 1, color: "#FF453A" }]}>{row.losses}</Text>
              <Text style={[styles.statCell, { flex: 1 }]}>{pct}%</Text>
            </Animated.View>
          );
        })}
      </ScrollView>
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
    paddingVertical: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  headerTitle: {
    color: C.text,
    fontSize: 22,
    fontFamily: "Inter_700Bold",
  },
  headerSub: {
    color: C.textMuted,
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    marginTop: 2,
  },
  resetBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: C.backgroundCard,
    borderWidth: 1,
    borderColor: C.border,
  },
  resetBtnText: {
    color: C.textMuted,
    fontSize: 13,
    fontFamily: "Inter_500Medium",
  },
  scrollContent: {
    paddingHorizontal: 16,
    gap: 10,
  },
  tableHeader: {
    flexDirection: "row",
    paddingHorizontal: 14,
    paddingBottom: 8,
  },
  tableHeaderCell: {
    color: C.textMuted,
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: 0.5,
    textTransform: "uppercase",
  },
  tableRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: C.backgroundCard,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: C.border,
  },
  tableRowFirst: {
    borderColor: "#FFD60A44",
    backgroundColor: "#FFD60A0A",
  },
  rankCell: {
    alignItems: "center",
  },
  rankText: {
    color: C.textMuted,
    fontSize: 14,
    fontFamily: "Inter_500Medium",
  },
  rankGold: {
    color: "#FFD60A",
    fontSize: 15,
    fontFamily: "Inter_700Bold",
  },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
  },
  avatarText: {
    fontSize: 14,
    fontFamily: "Inter_700Bold",
  },
  nameText: {
    color: C.text,
    fontSize: 14,
    fontFamily: "Inter_600SemiBold",
    flex: 1,
  },
  statCell: {
    color: C.text,
    fontSize: 14,
    fontFamily: "Inter_500Medium",
    textAlign: "center",
  },
  sectionTitle: {
    color: C.textMuted,
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: 1,
    textTransform: "uppercase",
    marginTop: 8,
  },
  playerDetail: {
    backgroundColor: C.backgroundCard,
    borderRadius: 14,
    padding: 14,
    gap: 10,
    borderWidth: 1,
    borderColor: C.border,
  },
  playerDetailHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderLeftWidth: 3,
    paddingLeft: 8,
  },
  avatarSm: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
  },
  avatarSmText: {
    fontSize: 12,
    fontFamily: "Inter_700Bold",
  },
  playerDetailName: {
    color: C.text,
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
  },
  matchChips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  chip: {
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
    alignItems: "center",
  },
  chipNum: {
    color: C.textMuted,
    fontSize: 10,
    fontFamily: "Inter_400Regular",
  },
  chipOpp: {
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
  },
});
