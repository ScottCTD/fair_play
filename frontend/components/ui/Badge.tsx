/*
CALLING SPEC:
  import { Badge } from "@/components/ui/Badge";

  <Badge variant="live">Live</Badge>
  <Badge variant="archived">Archived</Badge>
  <Badge variant="muted">Void</Badge>

Props:
  variant: "live" | "archived" | "muted" | "warning"  default "muted"
*/

import React from "react";
import { View, Text } from "@/tw";

type BadgeVariant = "live" | "archived" | "muted" | "warning" | "danger";

type BadgeProps = {
  children: React.ReactNode;
  variant?: BadgeVariant;
};

const variantClasses: Record<BadgeVariant, { container: string; text: string }> = {
  live: {
    container: "bg-success-soft",
    text: "text-success",
  },
  archived: {
    container: "bg-surface-raised",
    text: "text-text-muted",
  },
  muted: {
    container: "bg-surface-raised",
    text: "text-text-muted",
  },
  warning: {
    container: "bg-warning-soft",
    text: "text-warning",
  },
  danger: {
    container: "bg-danger-soft",
    text: "text-danger",
  },
};

export function Badge({ children, variant = "muted" }: BadgeProps) {
  const { container, text } = variantClasses[variant];
  return (
    <View className={`${container} px-2.5 py-1 rounded-full`}>
      <Text className={`${text} text-xs font-bold uppercase tracking-wide`}>
        {children}
      </Text>
    </View>
  );
}
