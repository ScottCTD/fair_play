/*
CALLING SPEC:
  Expo Router group layout for signed-in screens.
*/

import { Redirect, Stack } from "expo-router";

import { useAuth } from "@/features/auth/AuthProvider";

export default function AppLayout() {
  const { isLoading, session } = useAuth();

  if (isLoading) {
    return null;
  }

  if (!session) {
    return <Redirect href="/sign-in" />;
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="players/[id]" options={{ headerShown: false }} />
      <Stack.Screen name="sessions/[id]" options={{ headerShown: false }} />
      <Stack.Screen name="admin/requests" options={{ headerShown: false, presentation: "modal" }} />
    </Stack>
  );
}
