/*
CALLING SPEC:
  import { CreateSessionModal } from "@/features/sessions/CreateSessionModal";

  <CreateSessionModal
    visible={open}
    onClose={() => setOpen(false)}
    onSubmit={(title, playerIds) => mutate({ title, playerIds })}
    players={activePlayers}
    isSubmitting={isPending}
  />

UI behavior:
  - Session title text input.
  - Scrollable player checklist (3–8 required).
  - Submit disabled until title + valid roster.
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
  isSubmitting: boolean;
  onClose: () => void;
  onSubmit: (title: string, playerIds: string[]) => void;
  players: PlayerRow[];
  visible: boolean;
};

export function CreateSessionModal({ isSubmitting, onClose, onSubmit, players, visible }: Props) {
  const [title, setTitle] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const trimmedTitle = title.trim();
  const hasValidRoster = selectedIds.length >= 3 && selectedIds.length <= 8;
  const canSubmit = !isSubmitting && trimmedTitle.length > 0 && hasValidRoster;

  useEffect(() => {
    if (!visible) {
      setTitle("");
      setSelectedIds([]);
    }
  }, [visible]);

  const togglePlayer = (id: string) => {
    setSelectedIds((current) =>
      current.includes(id) ? current.filter((v) => v !== id) : [...current, id]
    );
  };

  const hint =
    trimmedTitle.length === 0
      ? "Enter a session title."
      : !hasValidRoster
        ? `Select ${selectedIds.length < 3 ? "at least 3" : "at most 8"} players.`
        : "Ready to create.";

  return (
    <Dialog visible={visible} onClose={onClose} title="New session">
      <Input
        label="Session title"
        value={title}
        onChangeText={setTitle}
        placeholder="Friday Night Ladder"
      />

      <Text className="text-text-muted text-xs font-semibold uppercase tracking-wide mt-1">
        Select players ({selectedIds.length}/8)
      </Text>

      <ScrollView style={{ maxHeight: 300 }} nestedScrollEnabled>
        {players.length === 0 ? (
          <Text className="text-text-secondary text-sm py-3">
            No active players available. Add players from the Players tab first.
          </Text>
        ) : (
          players.map((player) => {
            const selected = selectedIds.includes(player.id);
            return (
              <Pressable
                key={player.id}
                onPress={() => togglePlayer(player.id)}
                className={[
                  "flex-row items-center gap-3 p-3 rounded-xl mb-2 border",
                  selected
                    ? "bg-brand-soft border-brand"
                    : "bg-surface border-border",
                ].join(" ")}
              >
                <Avatar playerId={player.id} name={player.display_name} size="sm" />
                <View className="flex-1">
                  <Text className="text-text font-semibold text-sm">
                    {player.display_name}
                  </Text>
                  <Text className="text-text-muted text-xs">Elo {player.rating}</Text>
                </View>
                <View
                  className={[
                    "w-5 h-5 rounded-full border-2 items-center justify-center",
                    selected ? "bg-brand border-brand" : "border-border",
                  ].join(" ")}
                >
                  {selected && (
                    <Text className="text-white text-xs font-bold">✓</Text>
                  )}
                </View>
              </Pressable>
            );
          })
        )}
      </ScrollView>

      <Text className="text-text-muted text-xs">{hint}</Text>

      <View className="flex-row gap-3 mt-1">
        <Button variant="secondary" fullWidth onPress={onClose}>
          Cancel
        </Button>
        <Button
          disabled={!canSubmit}
          loading={isSubmitting}
          fullWidth
          onPress={() => canSubmit && onSubmit(trimmedTitle, selectedIds)}
        >
          Create
        </Button>
      </View>
    </Dialog>
  );
}
