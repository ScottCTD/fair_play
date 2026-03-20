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
import { View } from "@/tw";

const DEVICE_WIDTH = 430;
const FRAME_BREAKPOINT = 500;

export function DeviceFrame({ children }: { children: React.ReactNode }) {
  const { width } = useWindowDimensions();

  if (Platform.OS !== "web" || width < FRAME_BREAKPOINT) {
    return <>{children}</>;
  }

  return (
    <View style={styles.backdrop as any}>
      <View style={styles.device as any}>{children}</View>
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
    backgroundColor: "#f8fafc",
    paddingBottom: 20,
    boxShadow: "0 25px 50px -12px rgba(0,0,0,0.15), 0 0 0 1px rgba(0,0,0,0.05)",
    transform: [{ translateX: 0 }],
  },
});
