/*
CALLING SPEC:
  import { supabase, requireSupabaseEnv } from "@/lib/supabase";

  requireSupabaseEnv() -> void
  supabase.auth.signInWithPassword(...) -> Supabase auth response

Side effects:
  - Installs the React Native URL polyfill.
  - Configures Supabase auth session persistence for native and web.
  - On web, uses localStorage when available; falls back to in-memory storage when
    Safari (e.g. Private Browsing) blocks or throws on localStorage.
*/

import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient, type SupportedStorage } from "@supabase/supabase-js";
import { Platform } from "react-native";

if (Platform.OS !== "web") {
  require("react-native-url-polyfill/auto");
}

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

function canUseBrowserStorage() {
  return Platform.OS === "web" && typeof window !== "undefined";
}

/** Safari Private Browsing and strict modes can make localStorage throw or reject writes. */
function createWebAuthStorage(): SupportedStorage {
  const memory = new Map<string, string>();
  return {
    getItem(key) {
      try {
        const fromLs = window.localStorage.getItem(key);
        if (fromLs !== null) {
          return fromLs;
        }
      } catch {
        /* use memory */
      }
      return memory.get(key) ?? null;
    },
    removeItem(key) {
      memory.delete(key);
      try {
        window.localStorage.removeItem(key);
      } catch {
        /* ignore */
      }
    },
    setItem(key, value) {
      try {
        window.localStorage.setItem(key, value);
        memory.delete(key);
      } catch {
        memory.set(key, value);
      }
    },
  };
}

let webAuthStorage: SupportedStorage | null = null;

function getWebAuthStorage(): SupportedStorage | null {
  if (!canUseBrowserStorage()) {
    return null;
  }
  if (!webAuthStorage) {
    webAuthStorage = createWebAuthStorage();
  }
  return webAuthStorage;
}

const supabaseStorage: SupportedStorage = {
  getItem(key) {
    const web = getWebAuthStorage();
    if (web) {
      return web.getItem(key);
    }
    if (Platform.OS === "web") {
      return null;
    }
    return AsyncStorage.getItem(key);
  },
  removeItem(key) {
    const web = getWebAuthStorage();
    if (web) {
      web.removeItem(key);
      return;
    }
    if (Platform.OS === "web") {
      return;
    }
    return AsyncStorage.removeItem(key);
  },
  setItem(key, value) {
    const web = getWebAuthStorage();
    if (web) {
      web.setItem(key, value);
      return;
    }
    if (Platform.OS === "web") {
      return;
    }
    return AsyncStorage.setItem(key, value);
  },
};

export function requireSupabaseEnv() {
  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error(
      "Missing Supabase environment. Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY."
    );
  }
}

requireSupabaseEnv();

export const supabase = createClient(supabaseUrl!, supabaseAnonKey!, {
  auth: {
    storage: supabaseStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
