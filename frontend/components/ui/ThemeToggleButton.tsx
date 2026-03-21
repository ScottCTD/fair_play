/*
CALLING SPEC:
  import { ThemeToggleButton } from "@/components/ui/ThemeToggleButton";

  <ThemeToggleButton />

Purpose:
  - Provide a compact light/dark toggle for page headers.
*/

import { Feather } from "@expo/vector-icons";
import React from "react";

import { useTheme } from "@/features/theme/theme-provider";
import { Pressable } from "@/tw";

export function ThemeToggleButton() {
  const { colors, isDark, themeName, toggleTheme } = useTheme();

  return (
    <Pressable
      accessibilityHint={`Switch to ${isDark ? "light" : "dark"} theme`}
      accessibilityLabel={`Theme: ${themeName}`}
      accessibilityRole="button"
      onPress={toggleTheme}
      className="h-10 w-10 items-center justify-center rounded-full border bg-surface active:opacity-80"
      style={{
        borderColor: colors.border,
        boxShadow: isDark
          ? "0 10px 24px -16px rgba(15,23,42,0.55)"
          : "0 10px 24px -18px rgba(15,23,42,0.22)",
      }}
    >
      <Feather
        color={isDark ? colors.brand : colors.muted}
        name={isDark ? "moon" : "sun"}
        size={15}
      />
    </Pressable>
  );
}
