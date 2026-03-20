/*
CALLING SPEC:
  Expo Router group layout for signed-out screens.
*/

import { Redirect, Stack } from "expo-router";

import { useAuth } from "@/features/auth/AuthProvider";

export default function AuthLayout() {
  const { isLoading, session } = useAuth();

  if (isLoading) {
    return null;
  }

  if (session) {
    return <Redirect href="/sessions" />;
  }

  return <Stack screenOptions={{ headerShown: false }} />;
}
