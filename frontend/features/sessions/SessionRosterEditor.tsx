/*
CALLING SPEC:
  import { SessionRosterEditor } from "@/features/sessions/SessionRosterEditor";

  <SessionRosterEditor
    activePlayerIds={["..."]}
    addablePlayers={players}
    allowsEditing
    isBusy={false}
    onAddPlayer={fn}
    onSetPlayerStatus={fn}
    players={sessionPlayers}
  />

Purpose:
  - Render the live session roster.
  - Expose admin-only add / pause / resume controls.
*/

import React, { useMemo, useState } from "react";

import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { View, Text } from "@/tw";
import type { PlayerRow, SessionRosterPlayerRow, SessionRosterPlayerStatus } from "@/features/shared/types";

function AddSessionPlayerDialog({
  isBusy,
  onAddPlayer,
  onClose,
  players,
  visible,
}: {
  isBusy: boolean;
  onAddPlayer: (playerId: string) => void;
  onClose: () => void;
  players: PlayerRow[];
  visible: boolean;
}) {
  return (
    <Dialog
      visible={visible}
      onClose={onClose}
      title="Add player"
      footer={(
        <Button variant="secondary" fullWidth onPress={onClose}>
          Close
        </Button>
      )}
    >
      {players.length === 0 ? (
        <Text className="text-text-secondary text-sm">
          No other active roster players are available for this session.
        </Text>
      ) : (
        <View className="gap-2">
          {players.map((player) => (
            <View
              key={player.id}
              className="bg-surface border border-border rounded-2xl px-3 py-3 flex-row items-center gap-3"
            >
              <Avatar playerId={player.id} name={player.display_name} size="sm" />
              <View className="flex-1 gap-0.5">
                <Text className="text-text font-semibold text-sm">{player.display_name}</Text>
                <Text className="text-text-muted text-xs">Elo {player.rating}</Text>
              </View>
              <Button size="sm" disabled={isBusy} onPress={() => onAddPlayer(player.id)}>
                Add
              </Button>
            </View>
          ))}
        </View>
      )}
    </Dialog>
  );
}

function rosterBadgeVariant(status: SessionRosterPlayerStatus, isActive: boolean) {
  if (status === "paused") {
    return "warning";
  }

  return isActive ? "live" : "muted";
}

function rosterBadgeLabel(status: SessionRosterPlayerStatus, isActive: boolean) {
  if (status === "paused") {
    return "Paused";
  }

  return isActive ? "On table" : "Available";
}

export function SessionRosterEditor({
  activePlayerIds,
  addablePlayers,
  allowsEditing,
  isBusy,
  onAddPlayer,
  onSetPlayerStatus,
  players,
}: {
  activePlayerIds: string[];
  addablePlayers: PlayerRow[];
  allowsEditing: boolean;
  isBusy: boolean;
  onAddPlayer: (playerId: string) => void;
  onSetPlayerStatus: (playerId: string, status: SessionRosterPlayerStatus) => void;
  players: SessionRosterPlayerRow[];
}) {
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const activePlayerIdSet = useMemo(() => new Set(activePlayerIds), [activePlayerIds]);

  return (
    <>
      <View className="flex-row items-center justify-between gap-3 mt-2">
        <Text className="text-text font-bold text-lg">👥 Players</Text>
        {allowsEditing ? (
          <Button size="sm" disabled={isBusy} onPress={() => setIsAddDialogOpen(true)}>
            Add player
          </Button>
        ) : null}
      </View>

      <View className="bg-surface border border-border rounded-2xl p-4 gap-3">
        <View className="gap-2">
          {players.map((player) => {
            const isActive = activePlayerIdSet.has(player.player_id);
            const nextStatus = player.status === "paused" ? "present" : "paused";
            const actionLabel = player.status === "paused" ? "Resume" : "Pause";

            return (
              <View
                key={player.player_id}
                className="bg-surface-raised border border-border rounded-xl px-3 py-3 gap-2"
              >
                <View className="flex-row items-start gap-3">
                  <Avatar playerId={player.player_id} name={player.display_name} size="sm" />
                  <View className="flex-1 gap-0.5">
                    <Text className="text-text font-bold text-sm">{player.display_name}</Text>
                    <Text className="text-text-muted text-xs">Elo {player.rating}</Text>
                  </View>
                  <Badge variant={rosterBadgeVariant(player.status, isActive)}>
                    {rosterBadgeLabel(player.status, isActive)}
                  </Badge>
                </View>

                {allowsEditing ? (
                  <Button
                    size="sm"
                    variant={player.status === "paused" ? "primary" : "secondary"}
                    disabled={isBusy || isActive}
                    onPress={() => onSetPlayerStatus(player.player_id, nextStatus)}
                  >
                    {actionLabel}
                  </Button>
                ) : null}
              </View>
            );
          })}
        </View>
      </View>

      <AddSessionPlayerDialog
        isBusy={isBusy}
        onAddPlayer={(playerId) => onAddPlayer(playerId)}
        onClose={() => setIsAddDialogOpen(false)}
        players={addablePlayers}
        visible={isAddDialogOpen}
      />
    </>
  );
}
