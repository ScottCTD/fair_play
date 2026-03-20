/*
CALLING SPEC:
  import { CreatePlayerModal } from "@/features/players/CreatePlayerModal";

  <CreatePlayerModal isSubmitting={false} onClose={fn} onSubmit={fn} visible />

UI behavior:
  - Lets approved members add an unclaimed active player to the global roster.
  - Resets local form state when the dialog closes.
*/

import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import Colors from "@/constants/colors";
import { OverlayDialog } from "@/features/shared/OverlayDialog";
import { useResponsiveLayout } from "@/features/shared/responsive";

const C = Colors.light;

export function CreatePlayerModal({
  isSubmitting,
  onClose,
  onSubmit,
  visible,
}: {
  isSubmitting: boolean;
  onClose: () => void;
  onSubmit: (name: string) => void;
  visible: boolean;
}) {
  const { isDesktop } = useResponsiveLayout();
  const [name, setName] = useState("");
  const trimmedName = name.trim();
  const canSubmit = !isSubmitting && trimmedName.length > 0;

  useEffect(() => {
    if (!visible) {
      setName("");
    }
  }, [visible]);

  return (
    <OverlayDialog isDesktop={isDesktop} onRequestClose={onClose} visible={visible}>
      <Text style={styles.title}>Add player</Text>
      <Text style={styles.subtitle}>
        Add an unclaimed player to the global roster so they can be included in sessions.
      </Text>

      <TextInput
        onChangeText={setName}
        placeholder="Player name"
        placeholderTextColor={C.textMuted}
        style={styles.input}
        value={name}
      />

      <View style={styles.actions}>
        <Pressable onPress={onClose} style={styles.secondaryButton}>
          <Text style={styles.secondaryButtonText}>Cancel</Text>
        </Pressable>
        <Pressable
          disabled={!canSubmit}
          onPress={() => onSubmit(trimmedName)}
          style={[styles.primaryButton, !canSubmit && styles.primaryButtonDisabled]}
        >
          <Text style={styles.primaryButtonText}>{isSubmitting ? "Adding..." : "Add player"}</Text>
        </Pressable>
      </View>

      <Text style={styles.hint}>
        {trimmedName.length === 0 ? "Enter a player name to seed the roster." : "Ready to add a new club player."}
      </Text>
    </OverlayDialog>
  );
}

const styles = StyleSheet.create({
  title: {
    color: C.text,
    fontFamily: "Inter_700Bold",
    fontSize: 22,
  },
  subtitle: {
    color: C.textSecondary,
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    lineHeight: 20,
  },
  input: {
    backgroundColor: C.backgroundCard,
    borderColor: C.border,
    borderRadius: 16,
    borderWidth: 1,
    color: C.text,
    fontFamily: "Inter_500Medium",
    fontSize: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  actions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 4,
  },
  primaryButton: {
    alignItems: "center",
    backgroundColor: C.tint,
    borderRadius: 14,
    flex: 1,
    paddingVertical: 14,
  },
  primaryButtonDisabled: {
    backgroundColor: C.textMuted,
  },
  primaryButtonText: {
    color: "#FFFFFF",
    fontFamily: "Inter_700Bold",
    fontSize: 14,
  },
  secondaryButton: {
    alignItems: "center",
    backgroundColor: C.backgroundCard,
    borderColor: C.border,
    borderRadius: 14,
    borderWidth: 1,
    flex: 1,
    paddingVertical: 14,
  },
  secondaryButtonText: {
    color: C.textSecondary,
    fontFamily: "Inter_700Bold",
    fontSize: 14,
  },
  hint: {
    color: C.textMuted,
    fontFamily: "Inter_500Medium",
    fontSize: 12,
    lineHeight: 18,
  },
});
