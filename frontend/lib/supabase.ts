/*
CALLING SPEC:
  import { supabase, requireSupabaseEnv } from "@/lib/supabase";

  requireSupabaseEnv() -> void
  supabase.auth.signInWithPassword(...) -> Supabase auth response

Side effects:
  - Installs the React Native URL polyfill.
  - Configures Supabase auth session persistence for native and web.
*/

import "react-native-url-polyfill/auto";

import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient, type SupportedStorage } from "@supabase/supabase-js";
import { Platform } from "react-native";

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

function canUseBrowserStorage() {
  return Platform.OS === "web" && typeof window !== "undefined";
}

const supabaseStorage: SupportedStorage = {
  getItem(key) {
    if (canUseBrowserStorage()) {
      return window.localStorage.getItem(key);
    }
    if (Platform.OS === "web") {
      return null;
    }
    return AsyncStorage.getItem(key);
  },
  removeItem(key) {
    if (canUseBrowserStorage()) {
      window.localStorage.removeItem(key);
      return;
    }
    if (Platform.OS === "web") {
      return;
    }
    return AsyncStorage.removeItem(key);
  },
  setItem(key, value) {
    if (canUseBrowserStorage()) {
      window.localStorage.setItem(key, value);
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
