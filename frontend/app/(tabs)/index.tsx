import React, { useState } from "react";
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  Pressable,
  Modal,
  TextInput,
  Platform,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  FadeIn,
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { Ionicons, Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";

import Colors from "@/constants/colors";
import { useSchedule, PLAYER_IDS } from "@/context/ScheduleContext";
import { Match } from "@/context/ScheduleContext";
import { getPlayerColor } from "@/components/PlayerTag";

const C = Colors.light;

// ── MatchRow ─────────────────────────────────────────────────────────────────
function MatchRow({
  match,
  index,
  isActive,
  isCompleted,
  getPlayerById,
}: {
  match: Match;
  index: number;
  isActive: boolean;
  isCompleted: boolean;
  getPlayerById: (id: string) => any;
}) {
  const p1 = getPlayerById(match.player1);
  const p2 = getPlayerById(match.player2);
  const c1 = getPlayerColor(match.player1);
  const c2 = getPlayerColor(match.player2);

  return (
    <View
      style={[
        styles.matchRow,
        isActive && styles.matchRowCurrent,
        isCompleted && styles.matchRowCompleted,
      ]}
    >
      <View style={styles.matchNumber}>
        <Text style={styles.matchNumberText}>{index + 1}</Text>
      </View>

      <View style={styles.matchPlayers}>
        <View style={[styles.playerPill, { borderColor: c1 + "33" }]}>
          <Text style={[styles.playerPillLetter, { color: c1 }]}>{match.player1}</Text>
          <Text style={styles.playerPillName} numberOfLines={1}>
            {p1.name}
          </Text>
        </View>

        <Text style={styles.vsTextSmall}>VS</Text>

        <View style={[styles.playerPill, { borderColor: c2 + "33" }]}>
          <Text style={[styles.playerPillLetter, { color: c2 }]}>{match.player2}</Text>
          <Text style={styles.playerPillName} numberOfLines={1}>
            {p2.name}
          </Text>
        </View>
      </View>

      <View style={styles.matchStatus}>
        {isActive && <View style={styles.activeDot} />}
        {isCompleted && match.winner && (
          <View
            style={[
              styles.winnerBadge,
              { backgroundColor: getPlayerColor(match.winner) + "22" },
            ]}
          >
            <Text
              style={[
                styles.winnerBadgeText,
                { color: getPlayerColor(match.winner) },
              ]}
            >
              {match.winner} WON
            </Text>
          </View>
        )}
      </View>
    </View>
  );
}

// ── SetupModal ────────────────────────────────────────────────────────────────
function SetupModal({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const { numPlayers, players, startSession, matches } = useSchedule();

  // Local state — initialise from current context
  const [count, setCount] = useState(numPlayers);
  const [names, setNames] = useState<string[]>(
    PLAYER_IDS.slice(0, 8).map(
      (id) => players.find((p) => p.id === id)?.name ?? `Player ${id}`
    )
  );

  const handleCountChange = (delta: number) => {
    if (Platform.OS !== "web") {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    setCount((c) => Math.min(8, Math.max(3, c + delta)));
  };

  const handleSave = () => {
    if (Platform.OS !== "web") {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }
    startSession(count, names.slice(0, count));
    onClose();
  };

  // Stats for the current count
  const totalMatches = (count * (count - 1)) / 2;
  const matchesEach = count - 1;

  return (
    <Modal visible={visible} animationType="slide" transparent>
      <View style={styles.modalOverlay}>
        <View style={styles.modalCard}>
          {/* Header */}
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Setup Tournament</Text>
            <Pressable onPress={onClose} hitSlop={12}>
              <Feather name="x" size={22} color={C.textMuted} />
            </Pressable>
          </View>

          {/* Player count picker */}
          <View style={styles.countSection}>
            <Text style={styles.countLabel}>Number of Players</Text>
            <View style={styles.countRow}>
              <Pressable
                style={[
                  styles.countBtn,
                  count <= 3 && styles.countBtnDisabled,
                ]}
                onPress={() => handleCountChange(-1)}
                disabled={count <= 3}
              >
                <Feather
                  name="minus"
                  size={18}
                  color={count <= 3 ? C.textMuted : C.text}
                />
              </Pressable>

              <View style={styles.countDisplay}>
                <Text style={styles.countNumber}>{count}</Text>
                <Text style={styles.countUnit}>Players</Text>
              </View>

              <Pressable
                style={[
                  styles.countBtn,
                  count >= 8 && styles.countBtnDisabled,
                ]}
                onPress={() => handleCountChange(1)}
                disabled={count >= 8}
              >
                <Feather
                  name="plus"
                  size={18}
                  color={count >= 8 ? C.textMuted : C.text}
                />
              </Pressable>
            </View>

            {/* Info pills */}
            <View style={styles.infoPills}>
              <View style={styles.infoPill}>
                <Feather name="layers" size={11} color={C.tint} />
                <Text style={styles.infoPillText}>
                  Total {totalMatches}
                </Text>
              </View>
              <View style={styles.infoPill}>
                <Feather name="user" size={11} color={C.tint} />
                <Text style={styles.infoPillText}>{matchesEach} each</Text>
              </View>
              <View style={styles.infoPill}>
                <Feather name="clock" size={11} color={C.tint} />
                <Text style={styles.infoPillText}>Optimal Order</Text>
              </View>
            </View>
          </View>

          {/* Player names */}
          <Text style={styles.namesLabel}>Player Names (Optional)</Text>
          <ScrollView
            style={{ maxHeight: 260 }}
            showsVerticalScrollIndicator={false}
          >
            {Array.from({ length: count }, (_, i) => {
              const id = PLAYER_IDS[i];
              const color = getPlayerColor(id);
              return (
                <View key={id} style={styles.playerInput}>
                  <View
                    style={[
                      styles.playerInputAvatar,
                      {
                        backgroundColor: color + "22",
                        borderColor: color + "55",
                      },
                    ]}
                  >
                    <Text style={[styles.playerInputLetter, { color }]}>
                      {id}
                    </Text>
                  </View>
                  <TextInput
                    style={styles.textInput}
                    value={names[i]}
                    onChangeText={(v) =>
                      setNames((prev) => {
                        const next = [...prev];
                        next[i] = v;
                        return next;
                      })
                    }
                    placeholder={`Player ${id}`}
                    placeholderTextColor={C.textMuted}
                    maxLength={10}
                  />
                </View>
              );
            })}
          </ScrollView>

          <Pressable style={styles.startBtn} onPress={handleSave}>
            <Text style={styles.startBtnText}>Start Tournament</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

// ── CurrentMatchCard ──────────────────────────────────────────────────────────
function CurrentMatchCard() {
  const {
    matches,
    currentMatchIndex,
    advanceMatch,
    getPlayerById,
    totalMatchesCompleted,
  } = useSchedule();

  const scale = useSharedValue(1);

  const handleAdvance = (winner?: string) => {
    scale.value = withSpring(0.95, { damping: 10 }, (finished) => {
      if (finished) scale.value = withSpring(1);
    });
    if (Platform.OS !== "web") {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }
    advanceMatch(winner);
  };

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const current = matches[currentMatchIndex];
  if (!current) return null;

  const p1 = getPlayerById(current.player1);
  const p2 = getPlayerById(current.player2);
  const c1 = getPlayerColor(current.player1);
  const c2 = getPlayerColor(current.player2);

  return (
    <Animated.View entering={FadeInDown.duration(300)} style={animStyle}>
      <View style={styles.currentCard}>
        <View style={styles.badgeRow}>
          <View style={styles.currentCardBadge}>
            <Text style={styles.currentCardBadgeText}>
              Current Match: {totalMatchesCompleted + 1}
            </Text>
          </View>
        </View>

        <View style={styles.matchupRow}>
          <Pressable
            style={[styles.playerBlock, { borderColor: c1 + "44" }]}
            onPress={() => handleAdvance(current.player1)}
          >
            <View
              style={[
                styles.bigAvatar,
                { backgroundColor: c1 + "22", borderColor: c1 },
              ]}
            >
              <Text style={[styles.bigAvatarText, { color: c1 }]}>
                {current.player1}
              </Text>
            </View>
            <Text style={styles.playerName} numberOfLines={1}>
              {p1.name}
            </Text>
            <View style={[styles.winBtn, { backgroundColor: c1 }]}>
              <Text style={styles.winBtnText}>WIN</Text>
            </View>
          </Pressable>

          <View style={styles.vsBlock}>
            <Text style={styles.vsText}>VS</Text>
          </View>

          <Pressable
            style={[styles.playerBlock, { borderColor: c2 + "44" }]}
            onPress={() => handleAdvance(current.player2)}
          >
            <View
              style={[
                styles.bigAvatar,
                { backgroundColor: c2 + "22", borderColor: c2 },
              ]}
            >
              <Text style={[styles.bigAvatarText, { color: c2 }]}>
                {current.player2}
              </Text>
            </View>
            <Text style={styles.playerName} numberOfLines={1}>
              {p2.name}
            </Text>
            <View style={[styles.winBtn, { backgroundColor: c2 }]}>
              <Text style={styles.winBtnText}>WIN</Text>
            </View>
          </Pressable>
        </View>

        <Pressable
          style={styles.skipBtn}
          onPress={() => handleAdvance(undefined)}
        >
          <Feather name="skip-forward" size={14} color={C.textMuted} />
          <Text style={styles.skipBtnText}>Skip (Draw)</Text>
        </Pressable>
      </View>
    </Animated.View>
  );
}

// ── Progress Bar ──────────────────────────────────────────────────────────────
function ProgressBar({ totalCompleted }: { totalCompleted: number }) {
  return (
    <View style={styles.progressBar}>
      <Text style={styles.progressText}>
        Total {totalCompleted} Matches Completed
      </Text>
    </View>
  );
}

// ── Main Screen ───────────────────────────────────────────────────────────────
export default function ScheduleScreen() {
  const insets = useSafeAreaInsets();
  const {
    matches,
    currentMatchIndex,
    sessionStarted,
    numPlayers,
    getPlayerById,
    totalMatchesCompleted,
    completedRoundsCount,
  } = useSchedule();

  const [setupVisible, setSetupVisible] = useState(false);

  const topPad = Platform.OS === "web" ? 20 : Math.max(insets.top, 16);

  return (
    <View style={[styles.screen, { paddingTop: topPad }]}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Ping Pong Schedule</Text>
          <Text style={styles.headerSub}>
            {numPlayers} Players Round Robin
          </Text>
        </View>
        <View style={styles.headerActions}>
          <Pressable
            style={styles.headerBtn}
            onPress={() => setSetupVisible(true)}
            hitSlop={8}
          >
            <Feather name="settings" size={20} color={C.textSecondary} />
          </Pressable>
        </View>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: insets.bottom + 100 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <ProgressBar totalCompleted={totalMatchesCompleted} />

        {sessionStarted ? (
          <CurrentMatchCard />
        ) : (
          <Pressable
            style={styles.startPrompt}
            onPress={() => setSetupVisible(true)}
          >
            <Ionicons name="play-circle" size={40} color={C.tint} />
            <Text style={styles.startPromptText}>Tap to Setup and Start</Text>
            <Text style={styles.startPromptSub}>
              Supports 3–8 players, automated fair scheduling
            </Text>
          </Pressable>
        )}

        {/* Match list */}
        <Text style={styles.sectionTitle}>Upcoming Matches</Text>
        {(() => {
          const matchesPerRound = (numPlayers * (numPlayers - 1)) / 2;
          const roundBase = completedRoundsCount * matchesPerRound;
          
          // Queue logic: Upcoming first, then Completed
          const upcoming = matches.map((m, i) => ({ ...m, originalIdx: i })).filter(m => !m.completed);
          const done = matches.map((m, i) => ({ ...m, originalIdx: i })).filter(m => m.completed);
          const queue = [...upcoming, ...done];

          return queue.map((match) => (
            <MatchRow
              key={match.id}
              match={match}
              index={roundBase + match.originalIdx}
              isActive={
                sessionStarted && match.originalIdx === currentMatchIndex && !match.completed
              }
              isCompleted={match.completed}
              getPlayerById={getPlayerById}
            />
          ));
        })()}
      </ScrollView>

      <SetupModal
        visible={setupVisible}
        onClose={() => setSetupVisible(false)}
      />
    </View>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: C.background,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 16,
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
  headerActions: {
    flexDirection: "row",
    gap: 12,
  },
  headerBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: C.backgroundCard,
    alignItems: "center",
    justifyContent: "center",
  },
  scrollContent: {
    paddingHorizontal: 16,
    gap: 12,
  },
  progressBar: {
    height: 36,
    backgroundColor: C.backgroundCard,
    borderRadius: 12,
    overflow: "hidden",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: C.border,
  },
  progressFill: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: C.tint + "33",
    borderRadius: 10,
  },
  progressText: {
    color: C.textSecondary,
    fontSize: 13,
    fontFamily: "Inter_500Medium",
  },
  startPrompt: {
    backgroundColor: C.backgroundCard,
    borderRadius: 16,
    padding: 32,
    alignItems: "center",
    gap: 12,
    borderWidth: 2,
    borderColor: C.tint + "33",
    borderStyle: "dashed",
  },
  startPromptText: {
    color: C.text,
    fontSize: 18,
    fontFamily: "Inter_600SemiBold",
  },
  startPromptSub: {
    color: C.textMuted,
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    textAlign: "center",
  },
  currentCard: {
    backgroundColor: C.backgroundCard,
    borderRadius: 20,
    padding: 20,
    gap: 20,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 5,
    borderWidth: 1,
    borderColor: C.border,
  },
  currentCardBadge: {
    backgroundColor: C.tint + "11",
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  currentCardBadgeText: {
    color: C.tint,
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: 0.5,
  },
  matchupRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  playerBlock: {
    flex: 1,
    alignItems: "center",
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 10,
    backgroundColor: C.backgroundElevated,
  },
  bigAvatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
  },
  bigAvatarText: {
    fontSize: 26,
    fontFamily: "Inter_700Bold",
  },
  playerName: {
    color: C.text,
    fontSize: 14,
    fontFamily: "Inter_600SemiBold",
    textAlign: "center",
    maxWidth: 90,
  },
  winBtn: {
    borderRadius: 8,
    paddingHorizontal: 20,
    paddingVertical: 8,
    alignItems: "center",
  },
  winBtnText: {
    color: "#fff",
    fontSize: 14,
    fontFamily: "Inter_700Bold",
  },
  vsBlock: {
    width: 40,
    alignItems: "center",
  },
  vsText: {
    color: C.textMuted,
    fontSize: 14,
    fontFamily: "Inter_700Bold",
    letterSpacing: 1,
  },
  skipBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 8,
  },
  skipBtnText: {
    color: C.textMuted,
    fontSize: 13,
    fontFamily: "Inter_400Regular",
  },
  finishedCard: {
    backgroundColor: C.backgroundCard,
    borderRadius: 20,
    padding: 40,
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderColor: "#FFD60A33",
  },
  finishedTitle: {
    color: C.text,
    fontSize: 24,
    fontFamily: "Inter_700Bold",
  },
  finishedSub: {
    color: C.textMuted,
    fontSize: 14,
    fontFamily: "Inter_400Regular",
  },
  sectionTitle: {
    color: C.textMuted,
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: 1,
    textTransform: "uppercase",
    marginTop: 8,
    marginLeft: 4,
  },
  matchRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: C.backgroundCard,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: "transparent",
  },
  matchRowCurrent: {
    borderColor: C.tint + "44",
    backgroundColor: C.tint + "11",
  },
  matchRowCompleted: {
    opacity: 0.5,
  },
  matchNumber: {
    width: 28,
    alignItems: "center",
  },
  matchNumberText: {
    color: C.textMuted,
    fontSize: 13,
    fontFamily: "Inter_500Medium",
  },
  matchPlayers: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  playerPill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 5,
    gap: 6,
  },
  playerPillLetter: {
    fontSize: 13,
    fontFamily: "Inter_700Bold",
  },
  playerPillName: {
    color: C.textSecondary,
    fontSize: 11,
    fontFamily: "Inter_500Medium",
    flex: 1,
  },
  vsTextSmall: {
    color: C.textMuted,
    fontSize: 10,
    fontFamily: "Inter_600SemiBold",
  },
  matchStatus: {
    width: 70,
    alignItems: "flex-end",
  },
  activeDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: C.tint,
  },
  winnerBadge: {
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 3,
    maxWidth: 68,
  },
  winnerBadgeText: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
    textAlign: "center",
  },
  // ── Round complete ────────────────────────────────────────────────────────
  roundCompleteCard: {
    backgroundColor: C.backgroundCard,
    borderRadius: 20,
    padding: 24,
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderColor: "#FFD60A33",
  },
  roundCompleteTitle: {
    color: C.text,
    fontSize: 22,
    fontFamily: "Inter_700Bold",
  },
  roundCompleteSub: {
    color: C.textMuted,
    fontSize: 13,
    fontFamily: "Inter_400Regular",
  },
  podiumRow: {
    flexDirection: "row",
    gap: 12,
    marginTop: 4,
    justifyContent: "center",
  },
  podiumItem: {
    alignItems: "center",
    gap: 4,
    minWidth: 70,
  },
  podiumMedal: {
    fontSize: 22,
  },
  podiumAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
  },
  podiumAvatarText: {
    fontSize: 17,
    fontFamily: "Inter_700Bold",
  },
  podiumName: {
    color: C.textSecondary,
    fontSize: 12,
    fontFamily: "Inter_500Medium",
    maxWidth: 70,
    textAlign: "center",
  },
  podiumWins: {
    color: C.success,
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
  },
  nextRoundBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: C.tint,
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 28,
    marginTop: 4,
  },
  nextRoundBtnText: {
    color: "#fff",
    fontSize: 15,
    fontFamily: "Inter_700Bold",
  },
  // ── Badge row ─────────────────────────────────────────────────────────────
  badgeRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  roundBadge: {
    backgroundColor: C.backgroundElevated,
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: C.border,
  },
  roundBadgeText: {
    color: C.textSecondary,
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
  },
  // ── Modal ──────────────────────────────────────────────────────────────────
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.7)",
    justifyContent: "flex-end",
  },
  modalCard: {
    backgroundColor: C.backgroundCard,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    paddingBottom: 40,
    gap: 14,
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  modalTitle: {
    color: C.text,
    fontSize: 20,
    fontFamily: "Inter_700Bold",
  },
  // Count picker
  countSection: {
    backgroundColor: C.backgroundElevated,
    borderRadius: 14,
    padding: 16,
    gap: 12,
  },
  countLabel: {
    color: C.textMuted,
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: 1,
    textTransform: "uppercase",
  },
  countRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 20,
  },
  countBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: C.backgroundCard,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: C.border,
  },
  countBtnDisabled: {
    opacity: 0.3,
  },
  countDisplay: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 4,
    minWidth: 60,
    justifyContent: "center",
  },
  countNumber: {
    color: C.text,
    fontSize: 40,
    fontFamily: "Inter_700Bold",
    lineHeight: 48,
  },
  countUnit: {
    color: C.textMuted,
    fontSize: 16,
    fontFamily: "Inter_500Medium",
  },
  infoPills: {
    flexDirection: "row",
    gap: 8,
    flexWrap: "wrap",
  },
  infoPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: C.tint + "11",
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  infoPillText: {
    color: C.tint,
    fontSize: 12,
    fontFamily: "Inter_500Medium",
  },
  // Player names
  namesLabel: {
    color: C.textMuted,
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: 1,
    textTransform: "uppercase",
  },
  playerInput: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 10,
  },
  playerInputAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
  },
  playerInputLetter: {
    fontSize: 15,
    fontFamily: "Inter_700Bold",
  },
  textInput: {
    flex: 1,
    backgroundColor: C.backgroundElevated,
    color: C.text,
    fontFamily: "Inter_500Medium",
    fontSize: 15,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: C.border,
  },
  startBtn: {
    backgroundColor: C.tint,
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: "center",
    marginTop: 4,
  },
  startBtnText: {
    color: "#fff",
    fontSize: 16,
    fontFamily: "Inter_700Bold",
  },
});
