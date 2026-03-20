/*
CALLING SPEC:
  import { EmptyState } from "@/components/ui/EmptyState";

  <EmptyState message="No sessions yet." />

  <EmptyState
    message="No players in the roster yet."
    action={<Button onPress={openModal}>Add first player</Button>}
  />

Props:
  message: string
  action?: React.ReactNode  — optional action rendered below message
*/

import React from "react";
import { View, Text } from "@/tw";

type EmptyStateProps = {
  action?: React.ReactNode;
  message: string;
};

export function EmptyState({ action, message }: EmptyStateProps) {
  return (
    <View className="items-center gap-4 py-10">
      <Text className="text-text-muted text-sm font-medium text-center">{message}</Text>
      {action}
    </View>
  );
}
