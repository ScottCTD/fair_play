import React from "react";
import { StyleSheet, Text, View } from "react-native";
import Colors from "@/constants/colors";

type Props = {
  playerId: string;
  name: string;
  size?: "sm" | "md" | "lg";
};

const COLORS = Colors.light.playerColors;
const IDS = ["A", "B", "C", "D", "E", "F", "G", "H"];

export function getPlayerColor(id: string): string {
  const idx = IDS.indexOf(id);
  return COLORS[idx >= 0 ? idx : 0];
}

export function PlayerTag({ playerId, name, size = "md" }: Props) {
  const color = getPlayerColor(playerId);
  const avatarSize = size === "lg" ? 48 : size === "sm" ? 28 : 36;
  const fontSize = size === "lg" ? 20 : size === "sm" ? 12 : 15;
  const nameFontSize = size === "lg" ? 16 : size === "sm" ? 11 : 13;

  return (
    <View style={styles.container}>
      <View
        style={[
          styles.avatar,
          {
            width: avatarSize,
            height: avatarSize,
            borderRadius: avatarSize / 2,
            backgroundColor: color + "22",
            borderColor: color + "55",
          },
        ]}
      >
        <Text style={[styles.avatarText, { fontSize, color }]}>
          {playerId}
        </Text>
      </View>
      <Text
        style={[styles.name, { fontSize: nameFontSize }]}
        numberOfLines={1}
      >
        {name}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    gap: 6,
  },
  avatar: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
  },
  avatarText: {
    fontFamily: "Inter_700Bold",
  },
  name: {
    color: Colors.light.textSecondary,
    fontFamily: "Inter_500Medium",
    maxWidth: 80,
    textAlign: "center",
  },
});
