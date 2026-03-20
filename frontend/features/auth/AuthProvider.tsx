/*
CALLING SPEC:
  import { AuthProvider, useAuth } from "@/features/auth/AuthProvider";

  <AuthProvider>{children}</AuthProvider>
  useAuth() -> {
    session,
    profile,
    isLoading,
    signIn(email, password),
    signOut(),
  refreshProfile(),
  canManageClub,
  isAdmin
  }

Side effects:
  - Subscribes to Supabase auth state.
  - Starts and stops auth token auto-refresh with app foreground state.
*/

import { Session } from "@supabase/supabase-js";
import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { AppState } from "react-native";

import { supabase } from "@/lib/supabase";
import { clearCacheByPrefix } from "@/lib/cache";
import type { ProfileRow } from "@/features/shared/types";

type AuthContextValue = {
  session: Session | null;
  profile: ProfileRow | null;
  isLoading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  canManageClub: boolean;
  isAdmin: boolean;
};

const AuthContext = createContext<AuthContextValue | null>(null);

async function wait(milliseconds: number) {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

async function loadProfile(userId: string) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const { data, error } = await supabase
      .from("profiles")
      .select("id, email, display_name, role, created_at")
      .eq("id", userId)
      .single();

    if (!error) {
      return data as ProfileRow;
    }

    if (attempt === 4) {
      throw error;
    }

    await wait(250);
  }

  throw new Error("Profile could not be loaded.");
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        supabase.auth.startAutoRefresh();
        if (session?.user.id) {
          loadProfile(session.user.id)
            .then((nextProfile) => setProfile(nextProfile))
            .catch(() => {
              /* ignore transient foreground refresh errors */
            });
        }
      } else {
        supabase.auth.stopAutoRefresh();
      }
    });

    return () => subscription.remove();
  }, [session?.user.id]);

  useEffect(() => {
    let cancelled = false;

    const bootstrap = async () => {
      try {
        const {
          data: { session: existingSession },
        } = await supabase.auth.getSession();

        if (cancelled) {
          return;
        }

        setSession(existingSession);
        if (existingSession?.user.id) {
          const nextProfile = await loadProfile(existingSession.user.id);
          if (!cancelled) {
            setProfile(nextProfile);
          }
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    void bootstrap();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (!nextSession) {
        setProfile(null);
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      loadProfile(nextSession.user.id)
        .then((nextProfile) => setProfile(nextProfile))
        .finally(() => setIsLoading(false));
    });

    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      profile,
      isLoading,
      async signIn(email, password) {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) {
          throw error;
        }

        if (!data.session?.user.id) {
          throw new Error("Admin session could not be created.");
        }

        const nextProfile = await loadProfile(data.session.user.id);
        if (nextProfile.role !== "admin") {
          await supabase.auth.signOut();
          throw new Error("Admin access only.");
        }

        setProfile(nextProfile);
      },
      async signOut() {
        const { error } = await supabase.auth.signOut();
        if (error) {
          throw error;
        }
        await clearCacheByPrefix();
      },
      async refreshProfile() {
        if (!session?.user.id) {
          setProfile(null);
          return;
        }

        const nextProfile = await loadProfile(session.user.id);
        setProfile(nextProfile);
      },
      canManageClub: profile?.role === "admin",
      isAdmin: profile?.role === "admin",
    }),
    [isLoading, profile, session]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return context;
}
