/*
CALLING SPEC:
  Expo Router group layout for signed-out screens.
*/

import { Redirect, Stack } from "expo-router";

import { useAuth } from "@/features/auth/AuthProvider";

export default function AuthLayout() {
  const { isAdmin, isLoading } = useAuth();

  if (isLoading) {
    return null;
  }

  if (isAdmin) {
    return <Redirect href="/sessions" />;
  }

  return <Stack screenOptions={{ headerShown: false }} />;
}
