/*
CALLING SPEC:
  import { fetchWithCache, clearCacheByPrefix } from "@/lib/cache";

  await fetchWithCache({ key: "rankings", fetcher: loadRankings }) -> Promise<T>
  await clearCacheByPrefix("fair-play-cache:") -> void

Side effects:
  - Reads and writes AsyncStorage entries for read-cache-only offline support.
*/

import AsyncStorage from "@react-native-async-storage/async-storage";

const CACHE_PREFIX = "fair-play-cache:";

type CachedPayload<T> = {
  cachedAt: number;
  data: T;
};

export async function fetchWithCache<T>({
  key,
  fetcher,
}: {
  key: string;
  fetcher: () => Promise<T>;
}) {
  const cacheKey = `${CACHE_PREFIX}${key}`;

  try {
    const data = await fetcher();
    const payload: CachedPayload<T> = { cachedAt: Date.now(), data };
    await AsyncStorage.setItem(cacheKey, JSON.stringify(payload));
    return data;
  } catch (error) {
    const raw = await AsyncStorage.getItem(cacheKey);
    if (raw) {
      const parsed = JSON.parse(raw) as CachedPayload<T>;
      return parsed.data;
    }
    throw error;
  }
}

export async function clearCacheByPrefix(prefix = CACHE_PREFIX) {
  const keys = await AsyncStorage.getAllKeys();
  const matchingKeys = keys.filter((key) => key.startsWith(prefix));
  if (matchingKeys.length > 0) {
    await AsyncStorage.multiRemove(matchingKeys);
  }
}
