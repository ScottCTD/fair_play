/*
CALLING SPEC:
  import { RequestAccessModal } from "@/features/players/RequestAccessModal";

  <RequestAccessModal
    visible={open}
    onClose={() => setOpen(false)}
    onSubmitExisting={(playerId) => mutate({ existingPlayerId: playerId })}
    onSubmitNew={(name) => mutate({ proposedPlayerName: name })}
    claimablePlayers={claimablePlayers}
    isSubmitting={isPending}
  />

UI behavior:
  - Lets pending users claim an existing player or propose a new one.
*/

import React, { useEffect, useState } from "react";
import { ScrollView } from "react-native";

import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { View, Text, Pressable } from "@/tw";
import type { PlayerRow } from "@/features/shared/types";

type Props = {
  claimablePlayers: PlayerRow[];
  isSubmitting: boolean;
  onClose: () => void;
  onSubmitExisting: (playerId: string) => void;
  onSubmitNew: (name: string) => void;
  visible: boolean;
};

export function RequestAccessModal({
  claimablePlayers,
  isSubmitting,
  onClose,
  onSubmitExisting,
  onSubmitNew,
  visible,
}: Props) {
  const [newName, setNewName] = useState("");
  const trimmed = newName.trim();

  useEffect(() => {
    if (!visible) setNewName("");
  }, [visible]);

  return (
    <Dialog visible={visible} onClose={onClose} title="Request player access">
      <Text className="text-text-secondary text-sm">
        Claim an existing player or propose a new one for yourself.
      </Text>

      <Text className="text-text-muted text-xs font-semibold uppercase tracking-wide mt-1">
        Claim existing player
      </Text>

      <ScrollView style={{ maxHeight: 220 }} nestedScrollEnabled>
        {claimablePlayers.length === 0 ? (
          <Text className="text-text-secondary text-sm py-3">
            No unclaimed players are available right now.
          </Text>
        ) : (
          claimablePlayers.map((player) => (
            <Pressable
              key={player.id}
              disabled={isSubmitting}
              onPress={() => onSubmitExisting(player.id)}
              className="flex-row items-center gap-3 p-3 bg-surface border border-border rounded-xl mb-2 active:opacity-70"
            >
              <Avatar playerId={player.id} name={player.display_name} size="sm" />
              <View className="flex-1">
                <Text className="text-text font-semibold text-sm">{player.display_name}</Text>
                <Text className="text-text-muted text-xs">Rating {player.rating}</Text>
              </View>
              <Text className="text-brand font-semibold text-xs">Claim →</Text>
            </Pressable>
          ))
        )}
      </ScrollView>

      <Text className="text-text-muted text-xs font-semibold uppercase tracking-wide mt-1">
        Or propose a new player
      </Text>

      <Input
        value={newName}
        onChangeText={setNewName}
        placeholder="Player name"
      />

      <View className="flex-row gap-3 mt-1">
        <Button variant="secondary" fullWidth onPress={onClose}>
          Close
        </Button>
        <Button
          disabled={!trimmed || isSubmitting}
          loading={isSubmitting}
          fullWidth
          onPress={() => trimmed && onSubmitNew(trimmed)}
        >
          Submit request
        </Button>
      </View>
    </Dialog>
  );
}
