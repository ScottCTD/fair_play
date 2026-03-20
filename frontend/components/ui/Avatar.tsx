/*
CALLING SPEC:
  import { Avatar, getPlayerColor } from "@/components/ui/Avatar";

  <Avatar playerId={player.id} name="Alice" size="md" />

  getPlayerColor(playerId) -> CSS color string for a player

Props:
  playerId: string  — stable ID used to generate a player accent color
  name:     string  — display name; first letter is shown
  size?:    "xs" | "sm" | "md" | "lg"  default "md"
  showName? boolean  — renders name beside the avatar
*/

import React from "react";
import { View, Text } from "@/tw";

function hashPlayerId(playerId: string) {
  let hash = 0;
  for (let i = 0; i < playerId.length; i += 1) {
    hash = Math.imul(31, hash) + playerId.charCodeAt(i);
  }
  return hash >>> 0;
}

function hslToHex(hue: number, saturation: number, lightness: number) {
  const s = saturation / 100;
  const l = lightness / 100;
  const chroma = (1 - Math.abs(2 * l - 1)) * s;
  const scaledHue = hue / 60;
  const x = chroma * (1 - Math.abs((scaledHue % 2) - 1));

  let red = 0;
  let green = 0;
  let blue = 0;

  if (scaledHue >= 0 && scaledHue < 1) {
    red = chroma;
    green = x;
  } else if (scaledHue < 2) {
    red = x;
    green = chroma;
  } else if (scaledHue < 3) {
    green = chroma;
    blue = x;
  } else if (scaledHue < 4) {
    green = x;
    blue = chroma;
  } else if (scaledHue < 5) {
    red = x;
    blue = chroma;
  } else {
    red = chroma;
    blue = x;
  }

  const match = l - chroma / 2;
  const toHex = (value: number) =>
    Math.round((value + match) * 255)
      .toString(16)
      .padStart(2, "0");

  return `#${toHex(red)}${toHex(green)}${toHex(blue)}`;
}

export function getPlayerColor(playerId: string): string {
  const hash = hashPlayerId(playerId);
  const hue = hash % 360;
  const saturation = 62 + ((hash >> 9) % 14);
  const lightness = 46 + ((hash >> 17) % 10);
  return hslToHex(hue, saturation, lightness);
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
