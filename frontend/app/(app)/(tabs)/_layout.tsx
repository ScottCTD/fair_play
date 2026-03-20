/*
CALLING SPEC:
  Expo Router tab layout for the signed-in app shell.
*/

import { Feather } from "@expo/vector-icons";
import { Tabs } from "expo-router";

import Colors from "@/constants/colors";
import { useResponsiveLayout } from "@/features/shared/responsive";

const C = Colors.light;

export default function TabLayout() {
  const { isDesktop } = useResponsiveLayout();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: {
          backgroundColor: C.background,
        },
        tabBarActiveTintColor: C.tint,
        tabBarInactiveTintColor: C.textMuted,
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
              backgroundColor: C.backgroundCard,
              borderRightColor: C.border,
              borderRightWidth: 1,
              borderTopWidth: 0,
              paddingTop: 20,
              paddingBottom: 20,
              width: 232,
            }
          : {
              backgroundColor: C.backgroundCard,
              borderTopColor: C.border,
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
