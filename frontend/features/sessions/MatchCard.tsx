/*
CALLING SPEC:
  import { MatchCard } from "@/features/sessions/MatchCard";

  <MatchCard
    match={match}
    allowsResults={canManageClub && session.status === "active"}
    isMutationPending={isPending}
    onRecord={(outcome, winnerPlayerId) => mutate({ matchId, outcome, winnerPlayerId })}
  />

UI behavior:
  - Shows two players with optional Elo delta after result.
  - When pending + allowed: shows three action buttons (player1 won, player2 won, void).
  - Pending matches have a brand accent border; finished matches are muted.
*/

import React from "react";
import { View, Text, Pressable } from "@/tw";
import { formatMatchResultStatus, formatRatingDelta } from "@/features/shared/format";
import type { MatchOutcome, SessionMatchRow } from "@/features/shared/types";

type Props = {
  allowsResults: boolean;
  isMutationPending: boolean;
  match: SessionMatchRow;
  onRecord: (outcome: MatchOutcome, winnerPlayerId?: string) => void;
};

export function MatchCard({ allowsResults, isMutationPending, match, onRecord }: Props) {
  const p1Delta =
    match.player1_rating_before !== null && match.player1_rating_after !== null
      ? match.player1_rating_after - match.player1_rating_before
      : null;
  const p2Delta =
    match.player2_rating_before !== null && match.player2_rating_after !== null
      ? match.player2_rating_after - match.player2_rating_before
      : null;

  const isPending = !match.outcome;

  return (
    <View
      className={[
        "bg-surface border rounded-2xl p-4 gap-3",
        isPending ? "border-brand/30" : "border-border",
      ].join(" ")}
    >
      {/* Header */}
      <View className="flex-row justify-between items-center">
        <Text className="text-text-muted text-xs font-semibold uppercase tracking-wide">
          R{match.round_number} · Match {match.sequence_number}
        </Text>
        <Text
          className={[
            "text-xs font-bold uppercase",
            isPending ? "text-brand" : "text-text-muted",
          ].join(" ")}
        >
          {isPending ? "Pending" : formatMatchResultStatus(match)}
        </Text>
      </View>

      {/* Players */}
      <View className="gap-1.5">
        {[
          { name: match.player1_name, delta: p1Delta, id: match.player1_id, outcome: "player1_win" as MatchOutcome },
          { name: match.player2_name, delta: p2Delta, id: match.player2_id, outcome: "player2_win" as MatchOutcome },
        ].map((player, i) => {
          const isWinner = match.winner_player_id === player.id;
          return (
            <View key={i} className="flex-row justify-between items-center">
              <Text
                className={[
                  "text-base font-semibold flex-1",
                  isWinner ? "text-success" : "text-text",
                ].join(" ")}
              >
                {player.name}
                {isWinner ? " ✓" : ""}
              </Text>
              {player.delta !== null && (
                <Text
                  className={[
                    "font-bold text-sm",
                    player.delta > 0 ? "text-success" : player.delta < 0 ? "text-danger" : "text-text-muted",
                  ].join(" ")}
                >
                  {formatRatingDelta(player.delta)}
                </Text>
              )}
            </View>
          );
        })}
      </View>

      {/* Action buttons */}
      {isPending && allowsResults && (
        <View className="flex-row flex-wrap gap-2 mt-1">
          <Pressable
            disabled={isMutationPending}
            onPress={() => onRecord("player1_win", match.player1_id)}
            className="bg-brand px-3 py-2 rounded-xl active:opacity-70 disabled:opacity-40"
          >
            <Text className="text-white font-bold text-xs">{match.player1_name} won</Text>
          </Pressable>
          <Pressable
            disabled={isMutationPending}
            onPress={() => onRecord("player2_win", match.player2_id)}
            className="bg-brand px-3 py-2 rounded-xl active:opacity-70 disabled:opacity-40"
          >
            <Text className="text-white font-bold text-xs">{match.player2_name} won</Text>
          </Pressable>
          <Pressable
            disabled={isMutationPending}
            onPress={() => onRecord("void")}
            className="bg-surface-raised border border-border px-3 py-2 rounded-xl active:opacity-70 disabled:opacity-40"
          >
            <Text className="text-text-secondary font-bold text-xs">Void</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}
