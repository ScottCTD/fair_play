/*
CALLING SPEC:
  import { Card } from "@/components/ui/Card";

  <Card>
    <Text>Content</Text>
  </Card>

  <Card kicker="SNAPSHOT" title="Club at a glance" className="p-5">
    ...
  </Card>

Props:
  kicker?:    string  — small uppercase label above title
  title?:     string  — card heading
  className?: string  — extra Tailwind classes applied to the outer container
*/

import React from "react";
import { View, Text } from "@/tw";

type CardProps = {
  children: React.ReactNode;
  className?: string;
  kicker?: string;
  title?: string;
};

export function Card({ children, className, kicker, title }: CardProps) {
  return (
    <View
      className={[
        "bg-surface border border-border rounded-2xl p-4 gap-3",
        className ?? "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {(kicker || title) && (
        <View className="gap-1">
          {kicker && (
            <Text className="text-text-muted text-xs font-semibold tracking-widest uppercase">
              {kicker}
            </Text>
          )}
          {title && (
            <Text className="text-text font-bold text-base">{title}</Text>
          )}
        </View>
      )}
      {children}
    </View>
  );
}
