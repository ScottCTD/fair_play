/*
CALLING SPEC:
  import { SectionHeader } from "@/components/ui/SectionHeader";

  <SectionHeader title="Active sessions" meta="3 live" />
  <SectionHeader title="Players" action={<Button size="sm" ...>Add</Button>} />

Props:
  title:   string
  meta?:   string  — small right-aligned label
  action?: React.ReactNode  — replaces meta when provided
*/

import React from "react";
import { View, Text } from "@/tw";

type SectionHeaderProps = {
  action?: React.ReactNode;
  meta?: string;
  title: string;
};

export function SectionHeader({ action, meta, title }: SectionHeaderProps) {
  return (
    <View className="flex-row items-baseline justify-between gap-3">
      <Text className="text-text font-bold text-lg">{title}</Text>
      {action ?? (meta ? (
        <Text className="text-text-muted text-xs font-medium">{meta}</Text>
      ) : null)}
    </View>
  );
}
