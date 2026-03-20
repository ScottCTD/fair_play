/*
CALLING SPEC:
  import { Input } from "@/components/ui/Input";

  <Input
    label="Email"
    value={email}
    onChangeText={setEmail}
    placeholder="you@club.com"
    keyboardType="email-address"
    autoCapitalize="none"
  />

  <Input label="Session name" error="Required" value={v} onChangeText={set} />

Props:
  label?:   string
  error?:   string
  All standard TextInput props are forwarded.
*/

import React from "react";
import { View, Text, TextInput, type TextInputProps } from "@/tw";

type InputProps = TextInputProps & {
  error?: string;
  label?: string;
};

export function Input({ error, label, ...rest }: InputProps) {
  return (
    <View className="gap-1.5">
      {label && (
        <Text className="text-text-secondary text-xs font-semibold uppercase tracking-wide">
          {label}
        </Text>
      )}
      <TextInput
        placeholderTextColor="#94a3b8"
        {...rest}
        className={[
          "bg-surface-raised border rounded-xl px-4 py-3 text-text text-base",
          error ? "border-danger" : "border-border",
        ].join(" ")}
      />
      {error && (
        <Text className="text-danger text-xs font-medium">{error}</Text>
      )}
    </View>
  );
}
