/*
CALLING SPEC:
  Expo Router fallback screen for unknown routes.
*/

import { Link } from "expo-router";
import { View, Text } from "@/tw";

export default function NotFoundScreen() {
  return (
    <View className="flex-1 bg-background items-center justify-center p-5 gap-4">
      <Text className="text-text font-bold text-xl">Page Not Found</Text>
      <Link href="/sessions">
        <Text className="text-brand text-base font-semibold">Go to sessions →</Text>
      </Link>
    </View>
  );
}
