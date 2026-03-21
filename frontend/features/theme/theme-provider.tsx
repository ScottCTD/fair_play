/*
CALLING SPEC:
  import { ThemeProvider, useTheme } from "@/features/theme/theme-provider";

  <ThemeProvider>{children}</ThemeProvider>
  const { colors, themeName, toggleTheme } = useTheme();

Purpose:
  - Hold the app-wide light/dark override.
  - Persist the selected theme.
  - Expose shared theme colors for shell components.
*/

import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { Appearance, Platform, useColorScheme } from "react-native";

import { View } from "@/tw";

export type ThemeName = "light" | "dark";

type ThemeColors = {
  backdrop: string;
  background: string;
  border: string;
  brand: string;
  muted: string;
  surface: string;
};

type ThemeContextValue = {
  colors: ThemeColors;
  isDark: boolean;
  themeName: ThemeName;
  toggleTheme: () => void;
};

const STORAGE_KEY = "fair-play-theme";

const THEME_COLORS: Record<ThemeName, ThemeColors> = {
  dark: {
    backdrop: "#020617",
    background: "#0f172a",
    border: "#334155",
    brand: "#818cf8",
    muted: "#64748b",
    surface: "#1e293b",
  },
  light: {
    backdrop: "#e2e8f0",
    background: "#f8fafc",
    border: "#e2e8f0",
    brand: "#6366f1",
    muted: "#94a3b8",
    surface: "#ffffff",
  },
};

const THEME_VARIABLES: Record<ThemeName, Record<string, string>> = {
  dark: {
    "--color-background": "#0f172a",
    "--color-border": "#334155",
    "--color-border-focus": "#818cf8",
    "--color-brand": "#818cf8",
    "--color-brand-soft": "#1e1b4b",
    "--color-danger": "#fb7185",
    "--color-danger-soft": "#4c0519",
    "--color-success": "#34d399",
    "--color-success-soft": "#064e3b",
    "--color-surface": "#1e293b",
    "--color-surface-raised": "#334155",
    "--color-text": "#f1f5f9",
    "--color-text-muted": "#64748b",
    "--color-text-secondary": "#94a3b8",
    "--color-warning": "#fbbf24",
    "--color-warning-soft": "#451a03",
  },
  light: {
    "--color-background": "#f8fafc",
    "--color-border": "#e2e8f0",
    "--color-border-focus": "#6366f1",
    "--color-brand": "#6366f1",
    "--color-brand-soft": "#e0e7ff",
    "--color-danger": "#f43f5e",
    "--color-danger-soft": "#ffe4e6",
    "--color-success": "#10b981",
    "--color-success-soft": "#d1fae5",
    "--color-surface": "#ffffff",
    "--color-surface-raised": "#f1f5f9",
    "--color-text": "#0f172a",
    "--color-text-muted": "#94a3b8",
    "--color-text-secondary": "#475569",
    "--color-warning": "#f59e0b",
    "--color-warning-soft": "#fef3c7",
  },
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemColorScheme = useColorScheme();
  const [storedTheme, setStoredTheme] = useState<ThemeName | null>(null);
  const themeName = storedTheme ?? (systemColorScheme === "dark" ? "dark" : "light");

  useEffect(() => {
    let isMounted = true;

    AsyncStorage.getItem(STORAGE_KEY)
      .then((value) => {
        if (!isMounted) {
          return;
        }

        if (value === "light" || value === "dark") {
          setStoredTheme(value);
        }
      })
      .catch(() => {
        // Ignore storage failures and fall back to the system theme.
      });

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (typeof Appearance.setColorScheme === "function") {
      Appearance.setColorScheme(themeName);
    }

    if (Platform.OS !== "web" || typeof document === "undefined") {
      return;
    }

    document.documentElement.dataset.theme = themeName;
    document.documentElement.style.colorScheme = themeName;
  }, [themeName]);

  const themeRootStyle = useMemo(
    () => ({
      ...(THEME_VARIABLES[themeName] as Record<string, string>),
      colorScheme: themeName,
      flex: 1,
    }),
    [themeName]
  );

  const contextValue = useMemo(
    () => ({
      colors: THEME_COLORS[themeName],
      isDark: themeName === "dark",
      themeName,
      toggleTheme: () => {
        const nextTheme = themeName === "dark" ? "light" : "dark";
        setStoredTheme(nextTheme);
        AsyncStorage.setItem(STORAGE_KEY, nextTheme).catch(() => {
          // Ignore storage failures; the in-memory toggle still applies.
        });
      },
    }),
    [themeName]
  );

  return (
    <ThemeContext.Provider value={contextValue}>
      <View className="flex-1" style={themeRootStyle as any}>
        {children}
      </View>
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);

  if (!context) {
    throw new Error("useTheme must be used inside ThemeProvider");
  }

  return context;
}
