/*
CALLING SPEC:
  import { AuthScreen } from "@/features/auth/AuthScreen";

  <AuthScreen />

UI behavior:
  - Lets users sign in or sign up with email/password.
  - Explains that player claim and match permissions are approved after login.
*/

import React, { useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import Colors from "@/constants/colors";
import { useAuth } from "@/features/auth/AuthProvider";
import { showAlert } from "@/features/shared/feedback";
import { ResponsiveView, useResponsiveLayout } from "@/features/shared/responsive";

const C = Colors.light;

type Mode = "sign-in" | "sign-up";

export function AuthScreen() {
  const { signIn, signUp } = useAuth();
  const { isDesktop } = useResponsiveLayout();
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
    <View style={styles.screen}>
      <ResponsiveView
        contentStyle={[styles.pageContent, isDesktop && styles.pageContentDesktop]}
        maxWidth={isDesktop ? 1120 : 520}
      >
        <View style={[styles.layout, isDesktop && styles.layoutDesktop]}>
          <View style={styles.hero}>
            <Text style={styles.kicker}>Fair Play</Text>
            <Text style={styles.title}>Club ladder, weekly sessions, one shared record.</Text>
            <Text style={styles.subtitle}>
              Sign in first. Player claims and match permissions are reviewed by an admin after login.
            </Text>

            <View style={styles.featureGrid}>
              <View style={styles.featureCard}>
                <Text style={styles.featureValue}>Global</Text>
                <Text style={styles.featureLabel}>rankings and history</Text>
              </View>
              <View style={styles.featureCard}>
                <Text style={styles.featureValue}>1</Text>
                <Text style={styles.featureLabel}>claimed player per user</Text>
              </View>
              <View style={styles.featureCard}>
                <Text style={styles.featureValue}>Admin</Text>
                <Text style={styles.featureLabel}>reviews requests</Text>
              </View>
            </View>
          </View>

          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : undefined}
            style={styles.cardWrap}
          >
            <View style={styles.card}>
              <View style={styles.modeRow}>
                {(["sign-in", "sign-up"] as Mode[]).map((value) => (
                  <Pressable
                    key={value}
                    onPress={() => setMode(value)}
                    style={[styles.modeChip, mode === value && styles.modeChipActive]}
                  >
                    <Text style={[styles.modeChipText, mode === value && styles.modeChipTextActive]}>
                      {value === "sign-in" ? "Sign In" : "Create Account"}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.label}>Email</Text>
              <TextInput
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                onChangeText={setEmail}
                placeholder="you@club.com"
                placeholderTextColor={C.textMuted}
                style={styles.input}
                value={email}
              />

              <Text style={styles.label}>Password</Text>
              <TextInput
                autoCapitalize="none"
                onChangeText={setPassword}
                placeholder="At least 6 characters"
                placeholderTextColor={C.textMuted}
                secureTextEntry
                style={styles.input}
                value={password}
              />

              <Pressable disabled={isSubmitting} onPress={handleSubmit} style={styles.submitButton}>
                <Text style={styles.submitButtonText}>
                  {isSubmitting
                    ? "Working..."
                    : mode === "sign-in"
                      ? "Sign In"
                      : "Create Account"}
                </Text>
              </Pressable>
            </View>
          </KeyboardAvoidingView>
        </View>
      </ResponsiveView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: C.background,
  },
  pageContent: {
    justifyContent: "center",
    paddingVertical: 24,
  },
  pageContentDesktop: {
    paddingVertical: 40,
  },
  layout: {
    gap: 24,
  },
  layoutDesktop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 32,
  },
  hero: {
    gap: 10,
    flex: 1,
  },
  kicker: {
    color: C.tint,
    fontFamily: "Inter_700Bold",
    fontSize: 14,
    letterSpacing: 1.2,
    textTransform: "uppercase",
  },
  title: {
    color: C.text,
    fontFamily: "Inter_700Bold",
    fontSize: 32,
    lineHeight: 38,
  },
  subtitle: {
    color: C.textSecondary,
    fontFamily: "Inter_400Regular",
    fontSize: 15,
    lineHeight: 22,
  },
  featureGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    marginTop: 8,
  },
  featureCard: {
    backgroundColor: C.backgroundCard,
    borderColor: C.border,
    borderRadius: 18,
    borderWidth: 1,
    flexGrow: 1,
    flexBasis: 140,
    gap: 4,
    padding: 14,
  },
  featureValue: {
    color: C.text,
    fontFamily: "Inter_700Bold",
    fontSize: 18,
  },
  featureLabel: {
    color: C.textMuted,
    fontFamily: "Inter_500Medium",
    fontSize: 12,
  },
  cardWrap: {
    flex: 1,
  },
  card: {
    backgroundColor: C.backgroundCard,
    borderColor: C.border,
    borderRadius: 24,
    borderWidth: 1,
    gap: 14,
    padding: 20,
  },
  modeRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 4,
  },
  modeChip: {
    backgroundColor: C.background,
    borderColor: C.border,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  modeChipActive: {
    backgroundColor: C.tint,
    borderColor: C.tint,
  },
  modeChipText: {
    color: C.textSecondary,
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
  },
  modeChipTextActive: {
    color: "#FFFFFF",
  },
  label: {
    color: C.textSecondary,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0.5,
    textTransform: "uppercase",
  },
  input: {
    backgroundColor: C.background,
    borderColor: C.border,
    borderRadius: 16,
    borderWidth: 1,
    color: C.text,
    fontFamily: "Inter_500Medium",
    fontSize: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  submitButton: {
    alignItems: "center",
    backgroundColor: C.tint,
    borderRadius: 16,
    paddingVertical: 15,
    marginTop: 8,
  },
  submitButtonText: {
    color: "#FFFFFF",
    fontFamily: "Inter_700Bold",
    fontSize: 15,
  },
});
