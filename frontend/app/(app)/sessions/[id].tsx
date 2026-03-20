/*
CALLING SPEC:
  Expo Router route for session detail.
*/

import { useLocalSearchParams } from "expo-router";

import { SessionDetailScreen } from "@/features/sessions/SessionDetailScreen";

export default function SessionDetailRoute() {
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  if (typeof params.id !== "string") {
    return null;
  }

  return <SessionDetailScreen sessionId={params.id} />;
}
