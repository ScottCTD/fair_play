/*
CALLING SPEC:
  import { Skeleton, SkeletonCard } from "@/components/ui/Skeleton";

  <Skeleton width="60%" height={20} />
  <SkeletonCard />          — generic list item placeholder
  <SkeletonCard lines={3} /> — card with 3 content lines

Props (Skeleton):
  width:   number | string  default "100%"
  height:  number           default 16
  rounded? boolean          default false (rounded-full when true)

Props (SkeletonCard):
  lines?: number  default 2
*/

import React, { useEffect, useRef } from "react";
import { Animated } from "react-native";
import { View } from "@/tw";

type SkeletonProps = {
  height?: number;
  rounded?: boolean;
  width?: number | string;
};

export function Skeleton({ height = 16, rounded, width = "100%" }: SkeletonProps) {
  const opacity = useRef(new Animated.Value(0.4)).current;

  useEffect(() => {
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 800, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.4, duration: 800, useNativeDriver: true }),
      ])
    );
    pulse.start();
    return () => pulse.stop();
  }, [opacity]);

  const resolvedWidth: number | `${number}%` | "auto" =
    typeof width === "number" ? width : (width as `${number}%` | "auto");

  return (
    <Animated.View
      style={{
        width: resolvedWidth,
        height,
        borderRadius: rounded ? 999 : 8,
        backgroundColor: "#94a3b8",
        opacity,
      }}
    />
  );
}

type SkeletonCardProps = {
  lines?: number;
};

export function SkeletonCard({ lines = 2 }: SkeletonCardProps) {
  return (
    <View className="bg-surface border border-border rounded-2xl p-4 gap-3">
      <Skeleton height={18} width="55%" />
      {Array.from({ length: lines - 1 }).map((_, i) => (
        <Skeleton key={i} height={13} width={`${65 - i * 15}%`} />
      ))}
    </View>
  );
}
