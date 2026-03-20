/*
CALLING SPEC:
  import { Button } from "@/components/ui/Button";

  <Button onPress={fn}>Label</Button>
  <Button variant="secondary" size="sm" onPress={fn}>Cancel</Button>
  <Button variant="destructive" disabled={isPending} onPress={fn}>Delete</Button>

Props:
  variant: "primary" | "secondary" | "ghost" | "destructive"  default "primary"
  size:    "sm" | "md" | "lg"                                  default "md"
  disabled: boolean
  loading:  boolean  (shows "..." label, disables interaction)
  fullWidth: boolean
*/

import React from "react";
import { ActivityIndicator } from "react-native";
import { Pressable, Text, View } from "@/tw";

type Variant = "primary" | "secondary" | "ghost" | "destructive";
type Size = "sm" | "md" | "lg";

type ButtonProps = {
  children: React.ReactNode;
  disabled?: boolean;
  fullWidth?: boolean;
  loading?: boolean;
  onPress?: () => void;
  size?: Size;
  variant?: Variant;
};

const variantClasses: Record<Variant, { press: string; text: string }> = {
  primary: {
    press: "bg-brand active:opacity-80",
    text: "text-white font-bold",
  },
  secondary: {
    press: "bg-surface border border-border active:bg-surface-raised",
    text: "text-text-secondary font-semibold",
  },
  ghost: {
    press: "active:bg-surface-raised",
    text: "text-brand font-semibold",
  },
  destructive: {
    press: "bg-danger active:opacity-80",
    text: "text-white font-bold",
  },
};

const sizeClasses: Record<Size, { press: string; text: string }> = {
  sm: { press: "px-3 py-2 rounded-xl", text: "text-sm" },
  md: { press: "px-4 py-3 rounded-2xl", text: "text-sm" },
  lg: { press: "px-5 py-4 rounded-2xl", text: "text-base" },
};

export function Button({
  children,
  disabled,
  fullWidth,
  loading,
  onPress,
  size = "md",
  variant = "primary",
}: ButtonProps) {
  const isDisabled = disabled || loading;
  const v = variantClasses[variant];
  const s = sizeClasses[size];

  return (
    <Pressable
      disabled={isDisabled}
      onPress={onPress}
      className={[
        "items-center justify-center flex-row gap-2",
        v.press,
        s.press,
        fullWidth ? "self-stretch" : "self-start",
        isDisabled ? "opacity-40" : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {loading && (
        <ActivityIndicator
          size="small"
          color={variant === "primary" || variant === "destructive" ? "#fff" : undefined}
        />
      )}
      <Text className={`${v.text} ${s.text}`}>{children}</Text>
    </Pressable>
  );
}
