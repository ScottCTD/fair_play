/*
CALLING SPEC:
  import { AuthScreen } from "@/features/auth/AuthScreen";

  <AuthScreen />

UI behavior:
  - Lets admins sign in with email/password.
  - Sends everyone else back to the public session floor.
*/

import { useRouter } from "expo-router";
import React, { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useAuth } from "@/features/auth/AuthProvider";
import { showAlert } from "@/features/shared/feedback";
import { View, Text, Pressable } from "@/tw";

export function AuthScreen() {
  const router = useRouter();
  const { signIn } = useAuth();
  const insets = useSafeAreaInsets();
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
      await signIn(email.trim(), password);
      router.replace("/sessions");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Something went wrong.";
      showAlert("Auth failed", message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <View className="flex-1 bg-background font-sans">
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: "center",
          paddingHorizontal: 20,
          paddingTop: Math.max(insets.top, 24),
          paddingBottom: insets.bottom + 24,
        }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <View className="gap-6">
            <View className="gap-2">
              <Text className="text-brand font-bold text-sm uppercase tracking-widest">Fair Play</Text>
              <Text className="text-text font-bold text-2xl leading-tight">
                Admin sign-in only.
              </Text>
              <Text className="text-text-secondary text-sm leading-relaxed">
                The live floor is public. Use this screen only for admin actions like creating
                sessions, managing the roster, and resetting history.
              </Text>
            </View>

            <View className="bg-surface border border-border rounded-3xl p-5 gap-4">
              <Input
                label="Email"
                autoCapitalize="none"
                autoComplete="email"
                autoCorrect={false}
                inputMode="email"
                keyboardType="email-address"
                onChangeText={setEmail}
                placeholder="you@club.com"
                textContentType="emailAddress"
                value={email}
              />

              <Input
                label="Password"
                autoCapitalize="none"
                autoComplete="current-password"
                autoCorrect={false}
                onChangeText={setPassword}
                placeholder="Admin password"
                secureTextEntry
                textContentType="password"
                value={password}
              />

              <Button disabled={isSubmitting} loading={isSubmitting} fullWidth onPress={handleSubmit}>
                Admin sign in
              </Button>

              <Pressable onPress={() => router.replace("/sessions")} className="self-center px-2 py-1">
                <Text className="text-brand font-semibold text-sm">Back to sessions</Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </ScrollView>
    </View>
  );
}
