/*
CALLING SPEC:
  Expo Router route for player detail.
*/

import { useLocalSearchParams } from "expo-router";

import { PlayerDetailScreen } from "@/features/players/PlayerDetailScreen";

export default function PlayerDetailRoute() {
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  if (typeof params.id !== "string") {
    return null;
  }

  return <PlayerDetailScreen playerId={params.id} />;
}
