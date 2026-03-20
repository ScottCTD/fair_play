/*
CALLING SPEC:
  import { Avatar, getPlayerColor } from "@/components/ui/Avatar";

  <Avatar playerId={player.id} name="Alice" size="md" />

  getPlayerColor(playerId) -> CSS color string for a player

Props:
  playerId: string  — stable ID used to pick a color from the palette
  name:     string  — display name; first letter is shown
  size?:    "xs" | "sm" | "md" | "lg"  default "md"
  showName? boolean  — renders name beside the avatar
*/

import React from "react";
import { View, Text } from "@/tw";

const PLAYER_COLORS = [
  "#6366f1", // indigo
  "#0ea5e9", // sky
  "#10b981", // emerald
  "#f59e0b", // amber
  "#a855f7", // purple
  "#f43f5e", // rose
  "#14b8a6", // teal
  "#3b82f6", // blue
];

export function getPlayerColor(playerId: string): string {
  let hash = 0;
  for (let i = 0; i < playerId.length; i++) {
    hash = playerId.charCodeAt(i) + ((hash << 5) - hash);
  }
  return PLAYER_COLORS[Math.abs(hash) % PLAYER_COLORS.length];
}

type AvatarSize = "xs" | "sm" | "md" | "lg";

const sizeMap: Record<AvatarSize, { container: number; text: number }> = {
  xs: { container: 24, text: 10 },
  sm: { container: 32, text: 13 },
  md: { container: 40, text: 16 },
  lg: { container: 52, text: 20 },
};

type AvatarProps = {
  name: string;
  playerId: string;
  showName?: boolean;
  size?: AvatarSize;
};

export function Avatar({ name, playerId, showName, size = "md" }: AvatarProps) {
  const color = getPlayerColor(playerId);
  const { container, text } = sizeMap[size];
  const letter = name.charAt(0).toUpperCase();

  return (
    <View className="flex-row items-center gap-2">
      <View
        style={{
          width: container,
          height: container,
          borderRadius: container / 2,
          backgroundColor: `${color}22`,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Text
          style={{ color, fontSize: text, fontFamily: "Inter_700Bold" }}
        >
          {letter}
        </Text>
      </View>
      {showName && (
        <Text className="text-text font-semibold text-sm">{name}</Text>
      )}
    </View>
  );
}
