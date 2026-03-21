/*
CALLING SPEC:
  import { DeviceFrame } from "@/components/ui/DeviceFrame";

  <DeviceFrame>{children}</DeviceFrame>

Behavior:
  - Native: passthrough, children fill the screen.
  - Web with narrow viewport (< 500px): passthrough.
  - Web with wide viewport (desktop): centers content in a 430px column
    that simulates a mobile device, with a subtle border and shadow.
    Uses transform to create a containing block so position:fixed
    children stay within the frame.
*/

import React from "react";
import { Platform, StyleSheet, useWindowDimensions } from "react-native";

import { useTheme } from "@/features/theme/theme-provider";
import { View } from "@/tw";

const DEVICE_WIDTH = 430;
const FRAME_BREAKPOINT = 500;

export function DeviceFrame({ children }: { children: React.ReactNode }) {
  const { width } = useWindowDimensions();
  const { colors, isDark } = useTheme();

  if (Platform.OS !== "web" || width < FRAME_BREAKPOINT) {
    return <>{children}</>;
  }

  return (
    <View
      style={[
        styles.backdrop as any,
        { backgroundColor: colors.backdrop },
      ]}
    >
      <View
        style={[
          styles.device as any,
          {
            backgroundColor: colors.background,
            boxShadow: isDark
              ? "0 30px 70px -28px rgba(2,6,23,0.75), 0 0 0 1px rgba(148,163,184,0.12)"
              : "0 25px 50px -12px rgba(15,23,42,0.15), 0 0 0 1px rgba(15,23,42,0.05)",
          },
        ]}
      >
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "#e2e8f0",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  device: {
    width: DEVICE_WIDTH,
    maxWidth: "100%",
    flex: 1,
    maxHeight: 932,
    borderRadius: 24,
    overflow: "hidden",
    paddingBottom: 20,
    transform: [{ translateX: 0 }],
  },
});
