/*
CALLING SPEC:
  import { listRankings } from "@/features/rankings/ranking-service";

  await listRankings() -> RankingRow[]

Side effects:
  - Reads Supabase `rankings`.
  - Falls back to cached data when the network is unavailable.
*/

import { fetchWithCache } from "@/lib/cache";
import { supabase } from "@/lib/supabase";
import type { RankingRow } from "@/features/shared/types";

export async function listRankings() {
  return fetchWithCache({
    key: "rankings",
    fetcher: async () => {
      const { data, error } = await supabase
        .from("rankings")
        .select("player_id, display_name, claimed_by_user_id, current_rating, wins_count, losses_count, played_count")
        .order("current_rating", { ascending: false })
        .order("wins_count", { ascending: false });

      if (error) {
        throw error;
      }

      return (data ?? []).map((row) => ({
        player_id: row.player_id,
        display_name: row.display_name,
        claimed_by_user_id: row.claimed_by_user_id,
        rating: Number(row.current_rating),
        wins: row.wins_count,
        losses: row.losses_count,
        played: row.played_count,
      })) as RankingRow[];
    },
  });
}
