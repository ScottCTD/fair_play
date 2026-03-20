/*
CALLING SPEC:
  import { StatCard } from "@/components/ui/StatCard";

  <StatCard value="42" label="Players" />
  <StatCard value="85%" label="Win rate" accent />

Props:
  value:   string | number
  label:   string
  accent?: boolean  — use brand color for the value
*/

import React from "react";
import { View, Text } from "@/tw";

type StatCardProps = {
  accent?: boolean;
  label: string;
  value: string | number;
};

export function StatCard({ accent = true, label, value }: StatCardProps) {
  return (
    <View className="flex-1 bg-surface-raised border border-border rounded-xl p-3 gap-1">
      <Text className={`font-bold text-xl ${accent ? "text-brand" : "text-text"}`}>
        {value}
      </Text>
      <Text className="text-text-muted text-xs font-medium">{label}</Text>
    </View>
  );
}
