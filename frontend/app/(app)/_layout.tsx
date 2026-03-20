/*
CALLING SPEC:
  Expo Router group layout for the public app shell.
*/

import { Stack } from "expo-router";

export default function AppLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="players/[id]" options={{ headerShown: false }} />
      <Stack.Screen name="sessions/[id]" options={{ headerShown: false }} />
    </Stack>
  );
}
