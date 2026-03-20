/*
CALLING SPEC:
  import { AuthScreen } from "@/features/auth/AuthScreen";

  <AuthScreen />

UI behavior:
  - Lets users sign in or sign up with email/password.
  - Explains that player claim and match permissions are approved after login.
*/

import React, { useState } from "react";
import { KeyboardAvoidingView, Platform } from "react-native";

import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { StatCard } from "@/components/ui/StatCard";
import { useAuth } from "@/features/auth/AuthProvider";
import { showAlert } from "@/features/shared/feedback";
import { View, Text, Pressable } from "@/tw";

type Mode = "sign-in" | "sign-up";

export function AuthScreen() {
  const { signIn, signUp } = useAuth();
  const [mode, setMode] = useState<Mode>("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (!email.trim() || !password.trim()) {
      showAlert("Missing fields", "Enter both email and password.");
      return;
    }
    setIsSubmitting(true);
    try {
      if (mode === "sign-in") {
        await signIn(email.trim(), password);
      } else {
        await signUp(email.trim(), password);
        showAlert(
          "Account created",
          "You can now browse the club data. Request a player claim after you sign in."
        );
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Something went wrong.";
      showAlert("Auth failed", message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <View className="flex-1 bg-background font-sans items-center justify-center p-5">
      <View className="w-full max-w-xl gap-6">
        <View className="gap-2">
          <Text className="text-brand font-bold text-sm uppercase tracking-widest">Fair Play</Text>
          <Text className="text-text font-bold text-3xl leading-tight">
            Club ladder, weekly sessions, one shared record.
          </Text>
          <Text className="text-text-secondary text-sm leading-relaxed">
            Sign in first. Player claims and match permissions are reviewed by an admin after login.
          </Text>
        </View>

        <View className="flex-row gap-3">
          <StatCard value="Global" label="Rankings & history" />
          <StatCard value="1" label="Claimed player per user" />
          <StatCard value="Admin" label="Reviews requests" />
        </View>

        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <View className="bg-surface border border-border rounded-3xl p-5 gap-4">
            <View className="flex-row gap-2.5">
              {(["sign-in", "sign-up"] as Mode[]).map((value) => (
                <Pressable
                  key={value}
                  onPress={() => setMode(value)}
                  className={[
                    "px-4 py-2 rounded-full border",
                    mode === value ? "bg-brand border-brand" : "bg-background border-border",
                  ].join(" ")}
                >
                  <Text
                    className={[
                      "font-semibold text-sm",
                      mode === value ? "text-white" : "text-text-secondary",
                    ].join(" ")}
                  >
                    {value === "sign-in" ? "Sign In" : "Create Account"}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Input
              label="Email"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              onChangeText={setEmail}
              placeholder="you@club.com"
              value={email}
            />

            <Input
              label="Password"
              autoCapitalize="none"
              onChangeText={setPassword}
              placeholder="At least 6 characters"
              secureTextEntry
              value={password}
            />

            <Button disabled={isSubmitting} loading={isSubmitting} fullWidth onPress={handleSubmit}>
              {mode === "sign-in" ? "Sign In" : "Create Account"}
            </Button>
          </View>
        </KeyboardAvoidingView>
      </View>
    </View>
  );
}
