/*
CALLING SPEC:
  import { CreatePlayerModal } from "@/features/players/CreatePlayerModal";

  <CreatePlayerModal isSubmitting={false} onClose={fn} onSubmit={fn} visible />

UI behavior:
  - Lets approved members add an unclaimed active player to the global roster.
  - Resets local form state when the dialog closes.
*/

import React, { useEffect, useState } from "react";

import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { View, Text } from "@/tw";

type Props = {
  isSubmitting: boolean;
  onClose: () => void;
  onSubmit: (name: string) => void;
  visible: boolean;
};

export function CreatePlayerModal({ isSubmitting, onClose, onSubmit, visible }: Props) {
  const [name, setName] = useState("");
  const trimmed = name.trim();
  const canSubmit = !isSubmitting && trimmed.length > 0;

  useEffect(() => {
    if (!visible) setName("");
  }, [visible]);

  return (
    <Dialog visible={visible} onClose={onClose} title="Add player">
      <Text className="text-text-secondary text-sm">
        Add an unclaimed player to the global roster so they can be included in sessions.
      </Text>

      <Input
        value={name}
        onChangeText={setName}
        placeholder="Player name"
      />

      <Text className="text-text-muted text-xs">
        {trimmed.length === 0
          ? "Enter a player name to seed the roster."
          : "Ready to add a new club player."}
      </Text>

      <View className="flex-row gap-3 mt-1">
        <Button variant="secondary" fullWidth onPress={onClose}>
          Cancel
        </Button>
        <Button
          disabled={!canSubmit}
          loading={isSubmitting}
          fullWidth
          onPress={() => canSubmit && onSubmit(trimmed)}
        >
          Add player
        </Button>
      </View>
    </Dialog>
  );
}
