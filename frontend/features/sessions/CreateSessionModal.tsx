/*
CALLING SPEC:
  import { CreateSessionModal } from "@/features/sessions/CreateSessionModal";

  <CreateSessionModal
    visible={open}
    onClose={() => setOpen(false)}
    onSubmit={(payload) => mutate(payload)}
    players={activePlayers}
    isSubmitting={isPending}
  />

UI behavior:
  - Session title input.
  - Table-count chooser.
  - Default format preset selector.
  - Scrollable player checklist (3+ required).
*/

import React, { useEffect, useMemo, useState } from "react";

import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { formatSeriesFormat } from "@/features/shared/format";
import { View, Text, Pressable, ScrollView } from "@/tw";
import type { PlayerRow } from "@/features/shared/types";

const FORMAT_OPTIONS = [
  { label: "BO1", targetWins: 1, maxGames: 1 },
  { label: "BO3", targetWins: 2, maxGames: 3 },
  { label: "BO5", targetWins: 3, maxGames: 5 },
] as const;

const TABLE_COUNT_OPTIONS = [1, 2, 3, 4, 5] as const;

function defaultSessionTitle() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

type Props = {
  isSubmitting: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    defaultMaxGames: number;
    defaultTargetWins: number;
    eloAwareScheduling: boolean;
    playerIds: string[];
    tableCount: number;
    title: string;
  }) => void;
  players: PlayerRow[];
  visible: boolean;
};

export function CreateSessionModal({ isSubmitting, onClose, onSubmit, players, visible }: Props) {
  const [title, setTitle] = useState(defaultSessionTitle);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [tableCount, setTableCount] = useState<(typeof TABLE_COUNT_OPTIONS)[number]>(1);
  const [selectedFormatLabel, setSelectedFormatLabel] = useState<(typeof FORMAT_OPTIONS)[number]["label"]>("BO1");
  const [eloAwareScheduling, setEloAwareScheduling] = useState(false);

  const trimmedTitle = title.trim();
  const selectedFormat = useMemo(
    () => FORMAT_OPTIONS.find((option) => option.label === selectedFormatLabel) ?? FORMAT_OPTIONS[0],
    [selectedFormatLabel]
  );
  const hasValidRoster = selectedIds.length >= 3;
  const canSubmit = !isSubmitting && trimmedTitle.length > 0 && hasValidRoster;

  useEffect(() => {
    if (!visible) {
      setTitle(defaultSessionTitle());
      setSelectedIds([]);
      setTableCount(1);
      setSelectedFormatLabel("BO1");
      setEloAwareScheduling(false);
    }
  }, [visible]);

  const togglePlayer = (id: string) => {
    setSelectedIds((current) =>
      current.includes(id) ? current.filter((value) => value !== id) : [...current, id]
    );
  };

  const hint =
    trimmedTitle.length === 0
      ? "Enter a session title."
      : !hasValidRoster
        ? "Select at least 3 players."
        : `Ready with ${selectedIds.length} players, ${tableCount} table(s), ${formatSeriesFormat(selectedFormat.targetWins, selectedFormat.maxGames)} default, Elo-aware ${eloAwareScheduling ? "on" : "off"}.`;

  return (
    <Dialog
      visible={visible}
      onClose={onClose}
      title="New live session"
      contentStyle={{ maxHeight: "92%" }}
      headerAction={
          <Button
            size="sm"
            disabled={!canSubmit}
            loading={isSubmitting}
            onPress={() =>
              canSubmit &&
              onSubmit({
                defaultMaxGames: selectedFormat.maxGames,
                defaultTargetWins: selectedFormat.targetWins,
                eloAwareScheduling,
                playerIds: selectedIds,
                tableCount,
                title: trimmedTitle,
              })
            }
          >
            Create
          </Button>
      }
    >
      <Input
        label="Session title"
        value={title}
        onChangeText={setTitle}
        placeholder="YYYY-MM-DD"
      />

      <View className="gap-1.5">
        <Text className="text-text-muted text-xs font-semibold uppercase tracking-wide">
          Table count
        </Text>
        <View className="flex-row flex-wrap gap-1.5">
          {TABLE_COUNT_OPTIONS.map((option) => {
            const selected = option === tableCount;
            return (
              <Pressable
                key={option}
                onPress={() => setTableCount(option)}
                className={[
                  "min-w-10 px-3 py-1.5 rounded-xl border items-center",
                  selected ? "bg-brand-soft border-brand" : "bg-surface border-border",
                ].join(" ")}
              >
                <Text className={selected ? "text-brand font-bold text-sm" : "text-text-secondary font-semibold text-sm"}>
                  {option}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View className="gap-1.5">
        <Text className="text-text-muted text-xs font-semibold uppercase tracking-wide">
          Default format
        </Text>
        <View className="flex-row flex-wrap gap-1.5">
          {FORMAT_OPTIONS.map((option) => {
            const selected = option.label === selectedFormatLabel;
            return (
              <Pressable
                key={option.label}
                onPress={() => setSelectedFormatLabel(option.label)}
                className={[
                  "px-3 py-1.5 rounded-xl border",
                  selected ? "bg-brand-soft border-brand" : "bg-surface border-border",
                ].join(" ")}
              >
                <Text className={selected ? "text-brand font-bold text-sm" : "text-text-secondary font-semibold text-sm"}>
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View className="gap-1.5">
        <Text className="text-text-muted text-xs font-semibold uppercase tracking-wide">
          Scheduling
        </Text>
        <View className="bg-surface border border-border rounded-2xl px-3 py-2.5 flex-row items-center justify-between gap-3">
          <View className="flex-1 gap-0.5">
            <Text className="text-text font-semibold text-sm">Elo-aware pairing</Text>
            <Text className="text-text-muted text-xs">
              After fairness ties, prefer smaller Elo gaps.
            </Text>
          </View>
          <Pressable
            onPress={() => setEloAwareScheduling((current) => !current)}
            className={[
              "px-3 py-1.5 rounded-xl border",
              eloAwareScheduling ? "bg-brand-soft border-brand" : "bg-surface-raised border-border",
            ].join(" ")}
          >
            <Text className={eloAwareScheduling ? "text-brand font-bold text-sm" : "text-text-secondary font-semibold text-sm"}>
              {eloAwareScheduling ? "On" : "Off"}
            </Text>
          </Pressable>
        </View>
      </View>

      <View className="gap-1.5">
        <Text className="text-text-muted text-xs font-semibold uppercase tracking-wide">
          Select players ({selectedIds.length})
        </Text>

        <ScrollView
          style={{ maxHeight: 220 }}
          contentContainerStyle={{ paddingBottom: 4 }}
          nestedScrollEnabled
          showsVerticalScrollIndicator={false}
        >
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
                    "flex-row items-center gap-3 px-3 py-2.5 rounded-xl mb-2 border",
                    selected ? "bg-brand-soft border-brand" : "bg-surface border-border",
                  ].join(" ")}
                >
                  <Avatar playerId={player.id} name={player.display_name} size="sm" />
                  <View className="flex-1">
                    <Text className="text-text font-semibold text-sm">{player.display_name}</Text>
                    <Text className="text-text-muted text-xs">Elo {player.rating}</Text>
                  </View>
                  <View
                    className={[
                      "w-5 h-5 rounded-full border-2 items-center justify-center",
                      selected ? "bg-brand border-brand" : "border-border",
                    ].join(" ")}
                  >
                    {selected && <Text className="text-white text-xs font-bold">✓</Text>}
                  </View>
                </Pressable>
              );
            })
          )}
        </ScrollView>
      </View>

      <Text className="text-text-muted text-xs">{hint}</Text>
    </Dialog>
  );
}
