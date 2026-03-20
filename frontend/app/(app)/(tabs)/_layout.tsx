/*
CALLING SPEC:
  Expo Router tab layout for the signed-in app shell.
*/

import { Feather } from "@expo/vector-icons";
import { Tabs } from "expo-router";
import { useColorScheme } from "react-native";

import { useResponsiveLayout } from "@/features/shared/responsive";

export default function TabLayout() {
  const { isDesktop } = useResponsiveLayout();
  const scheme = useColorScheme();
  const dark = scheme === "dark";

  const colors = {
    background: dark ? "#0f172a" : "#f8fafc",
    surface: dark ? "#1e293b" : "#ffffff",
    brand: dark ? "#818cf8" : "#6366f1",
    muted: dark ? "#64748b" : "#94a3b8",
    border: dark ? "#334155" : "#e2e8f0",
  };

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: {
          backgroundColor: colors.background,
        },
        tabBarActiveTintColor: colors.brand,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: {
          fontFamily: "Inter_600SemiBold",
          fontSize: 13,
        },
        tabBarPosition: isDesktop ? "left" : "bottom",
        tabBarLabelPosition: isDesktop ? "beside-icon" : "below-icon",
        tabBarVariant: isDesktop ? "material" : "uikit",
        tabBarItemStyle: isDesktop
          ? {
              borderRadius: 16,
              justifyContent: "center",
              marginHorizontal: 12,
              marginVertical: 4,
              minHeight: 52,
            }
          : undefined,
        tabBarStyle: isDesktop
          ? {
              backgroundColor: colors.surface,
              borderRightColor: colors.border,
              borderRightWidth: 1,
              borderTopWidth: 0,
              paddingTop: 20,
              paddingBottom: 20,
              width: 232,
            }
          : {
              backgroundColor: colors.surface,
              borderTopColor: colors.border,
              alignSelf: "center",
              maxWidth: 560,
              width: "100%",
            },
      }}
    >
      <Tabs.Screen
        name="sessions"
        options={{
          title: "Sessions",
          tabBarIcon: ({ color, size }) => <Feather color={color} name="activity" size={size} />,
        }}
      />
      <Tabs.Screen
        name="rankings"
        options={{
          title: "Rankings",
          tabBarIcon: ({ color, size }) => <Feather color={color} name="bar-chart-2" size={size} />,
        }}
      />
      <Tabs.Screen
        name="players"
        options={{
          title: "Players",
          tabBarIcon: ({ color, size }) => <Feather color={color} name="users" size={size} />,
        }}
      />
    </Tabs>
  );
}
