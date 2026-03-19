import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

export type Player = {
  id: string;
  name: string;
};

export type Match = {
  id: number;
  player1: string;
  player2: string;
  completed: boolean;
  winner?: string;
};

type PlayerTally = { wins: number; losses: number; played: number };

export type ScheduleState = {
  numPlayers: number;
  players: Player[];
  matches: Match[];
  currentMatchIndex: number;
  sessionStarted: boolean;
  cumulativeStats: Record<string, PlayerTally>;
  completedRoundsCount: number;
};

const API_BASE = process.env.EXPO_PUBLIC_API_URL || "http://localhost:8000/api";

// ── Round-robin schedule generator ──────────────────────────────────────────

export const PLAYER_IDS = ["A", "B", "C", "D", "E", "F", "G", "H"];

function generateAllPairs(n: number): [number, number][] {
  const hasBye = n % 2 === 1;
  const count = hasBye ? n + 1 : n;
  const rounds = count - 1;
  const half = count / 2;
  const pairs: [number, number][] = [];

  const arr = Array.from({ length: count }, (_, i) => i);

  for (let r = 0; r < rounds; r++) {
    for (let i = 0; i < half; i++) {
      const p1 = arr[i];
      const p2 = arr[count - 1 - i];
      if (!hasBye || (p1 !== n && p2 !== n)) {
        pairs.push(p1 < p2 ? [p1, p2] : [p2, p1]);
      }
    }
    // Rotate
    const last = arr.pop()!;
    arr.splice(1, 0, last);
  }

  return pairs;
}

function greedyOrder(pairs: [number, number][], n: number): [number, number][] {
  const result: [number, number][] = [];
  const remaining = [...pairs];
  const lastSeen = new Array(n).fill(-100);

  while (remaining.length > 0) {
    let bestIdx = 0;
    let maxWait = -1;

    for (let i = 0; i < remaining.length; i++) {
      const [p1, p2] = remaining[i];
      const wait = Math.min(result.length - lastSeen[p1], result.length - lastSeen[p2]);
      if (wait > maxWait) {
        maxWait = wait;
        bestIdx = i;
      }
    }

    const [p1, p2] = remaining.splice(bestIdx, 1)[0];
    result.push([p1, p2]);
    lastSeen[p1] = result.length - 1;
    lastSeen[p2] = result.length - 1;
  }

  return result;
}

export function generateSchedule(numPlayers: number): Match[] {
  const pairs = generateAllPairs(numPlayers);
  const ordered = greedyOrder(pairs, numPlayers);
  return ordered.map(([p1, p2], i) => ({
    id: i + 1,
    player1: PLAYER_IDS[p1],
    player2: PLAYER_IDS[p2],
    completed: false,
  }));
}

export function buildDefaultPlayers(n: number): Player[] {
  return Array.from({ length: n }, (_, i) => ({
    id: PLAYER_IDS[i],
    name: `选手${PLAYER_IDS[i]}`,
  }));
}

function emptyTally(): PlayerTally {
  return { wins: 0, losses: 0, played: 0 };
}

function tallyMatches(
  matches: Match[],
  base: Record<string, PlayerTally>
): Record<string, PlayerTally> {
  const next: Record<string, PlayerTally> = {};
  for (const id of PLAYER_IDS) {
    next[id] = { ...(base[id] ?? emptyTally()) };
  }
  for (const m of matches) {
    if (!m.completed || !m.winner) continue; // Skip if not completed or no winner (skipped)
    const { player1, player2, winner } = m;
    next[player1].played++;
    next[player2].played++;
    if (winner === player1) {
      next[player1].wins++;
      next[player2].losses++;
    } else if (winner === player2) {
      next[player2].wins++;
      next[player1].losses++;
    }
  }
  return next;
}

// ── Context ──────────────────────────────────────────────────────────────────

type ScheduleContextType = {
  numPlayers: number;
  players: Player[];
  matches: Match[];
  currentMatchIndex: number;
  sessionStarted: boolean;
  cumulativeStats: Record<string, PlayerTally>;
  completedRoundsCount: number;
  isLoading: boolean;
  totalMatchesCompleted: number;
  startSession: (numPlayers: number, playerNames: string[]) => void;
  advanceMatch: (winner?: string) => void;
  resetSession: () => void;
  resetStats: () => void;
  getPlayerById: (id: string) => Player;
  getPlayerStats: (id: string) => PlayerTally;
};

const ScheduleContext = createContext<ScheduleContextType | null>(null);

const STORAGE_KEY = "@tt_schedule_state_v4";
const DEFAULT_N = 5;

export function ScheduleProvider({ children }: { children: React.ReactNode }) {
  const [numPlayers, setNumPlayers] = useState(DEFAULT_N);
  const [players, setPlayers] = useState<Player[]>(buildDefaultPlayers(DEFAULT_N));
  const [matches, setMatches] = useState<Match[]>(generateSchedule(DEFAULT_N));
  const [currentMatchIndex, setCurrentMatchIndex] = useState(0);
  const [sessionStarted, setSessionStarted] = useState(false);
  const [cumulativeStats, setCumulativeStats] = useState<Record<string, PlayerTally>>({});
  const [completedRoundsCount, setCompletedRoundsCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);

  const totalMatchesCompleted = useMemo(() => {
    const base = Object.values(cumulativeStats).reduce((acc, s) => acc + s.played, 0) / 2;
    const current = matches.filter(m => m.completed).length;
    return Math.floor(base + current);
  }, [cumulativeStats, matches]);

  // ── Load persisted state ─────────────────────────────────────────────────
  useEffect(() => {
    const loadState = async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (raw) {
          const saved: ScheduleState = JSON.parse(raw);
          setNumPlayers(saved.numPlayers ?? DEFAULT_N);
          setPlayers(saved.players);
          setMatches(saved.matches);
          setCurrentMatchIndex(saved.currentMatchIndex);
          setSessionStarted(saved.sessionStarted);
          setCumulativeStats(saved.cumulativeStats ?? {});
          setCompletedRoundsCount(saved.completedRoundsCount ?? 0);
        }
      } catch (e) {
        console.warn("Failed to load local state", e);
      } finally {
        setIsLoading(false);
      }
    };
    loadState();
  }, []);

  // ── Persist helper ───────────────────────────────────────────────────────
  const persist = useCallback(
    async (
      n: number,
      p: Player[],
      m: Match[],
      idx: number,
      started: boolean,
      cumul: Record<string, PlayerTally>,
      roundsCompleted: number
    ) => {
      const state: ScheduleState = {
        numPlayers: n,
        players: p,
        matches: m,
        currentMatchIndex: idx,
        sessionStarted: started,
        cumulativeStats: cumul,
        completedRoundsCount: roundsCompleted,
      };
      
      try {
        await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        
        // Sync to backend if session is active
        fetch(`${API_BASE}/tournament/save`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(state),
        }).catch(err => console.debug("Sync to backend failed:", err.message));
        
      } catch (e) {
        console.warn("Failed to persist state", e);
      }
    },
    []
  );

  // ── Actions ──────────────────────────────────────────────────────────────
  const startSession = useCallback(
    (n: number, playerNames: string[]) => {
      const newPlayers: Player[] = Array.from({ length: n }, (_, i) => ({
        id: PLAYER_IDS[i],
        name: playerNames[i]?.trim() || `选手${PLAYER_IDS[i]}`,
      }));
      const newMatches = generateSchedule(n);
      setNumPlayers(n);
      setPlayers(newPlayers);
      setMatches(newMatches);
      setCurrentMatchIndex(0);
      setSessionStarted(true);
      setCumulativeStats({});
      setCompletedRoundsCount(0);
      persist(n, newPlayers, newMatches, 0, true, {}, 0);
    },
    [persist]
  );

  const advanceMatch = useCallback(
    (winner?: string) => {
      const updatedMatches = matches.map((m, i) =>
        i === currentMatchIndex ? { ...m, completed: true, winner } : m
      );
      const nextIdx = currentMatchIndex + 1;

      if (nextIdx >= matches.length) {
        // Seamlessly start next batch
        const newCumul = tallyMatches(updatedMatches, cumulativeStats);
        const freshMatches = generateSchedule(numPlayers);
        const newRoundsCount = completedRoundsCount + 1;
        
        setMatches(freshMatches);
        setCurrentMatchIndex(0);
        setCumulativeStats(newCumul);
        setCompletedRoundsCount(newRoundsCount);
        persist(numPlayers, players, freshMatches, 0, sessionStarted, newCumul, newRoundsCount);
      } else {
        setMatches(updatedMatches);
        setCurrentMatchIndex(nextIdx);
        persist(numPlayers, players, updatedMatches, nextIdx, sessionStarted, cumulativeStats, completedRoundsCount);
      }
    },
    [currentMatchIndex, matches, numPlayers, players, sessionStarted, cumulativeStats, completedRoundsCount, persist]
  );

  const resetSession = useCallback(() => {
    const fresh = generateSchedule(numPlayers);
    setMatches(fresh);
    setCurrentMatchIndex(0);
    setSessionStarted(false);
    setCumulativeStats({});
    setCompletedRoundsCount(0);
    persist(numPlayers, players, fresh, 0, false, {}, 0);
  }, [numPlayers, players, persist]);

  const resetStats = useCallback(() => {
    setCumulativeStats({});
    persist(numPlayers, players, matches, currentMatchIndex, sessionStarted, {}, completedRoundsCount);
  }, [numPlayers, players, matches, currentMatchIndex, sessionStarted, completedRoundsCount, persist]);

  const getPlayerById = useCallback(
    (id: string) => players.find((p) => p.id === id) ?? { id, name: id },
    [players]
  );

  const getPlayerStats = useCallback(
    (id: string): PlayerTally => {
      const base = cumulativeStats[id] ?? emptyTally();
      const inProgress = matches.filter(
        (m) => m.completed && m.winner && (m.player1 === id || m.player2 === id)
      );
      const wins = inProgress.filter((m) => m.winner === id).length;
      return {
        wins: base.wins + wins,
        losses: base.losses + (inProgress.length - wins),
        played: base.played + inProgress.length,
      };
    },
    [matches, cumulativeStats]
  );

  return (
    <ScheduleContext.Provider
      value={{
        numPlayers,
        players,
        matches,
        currentMatchIndex,
        sessionStarted,
        cumulativeStats,
        completedRoundsCount,
        isLoading,
        totalMatchesCompleted,
        startSession,
        advanceMatch,
        resetSession,
        resetStats,
        getPlayerById,
        getPlayerStats,
      }}
    >
      {children}
    </ScheduleContext.Provider>
  );
}

export function useSchedule() {
  const context = useContext(ScheduleContext);
  if (!context) throw new Error("useSchedule must be used within ScheduleProvider");
  return context;
}
