/*
CALLING SPEC:
  Expo Router fallback screen for unknown routes.
*/

import { Link } from "expo-router";
import { View, Text, StyleSheet } from "react-native";
import Colors from "@/constants/colors";

const C = Colors.light;

export default function NotFoundScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Not Found</Text>
      <Link href="/sign-in">
        <Text style={styles.link}>Go to sign in</Text>
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
    backgroundColor: C.background,
  },
  title: {
    fontSize: 20,
    fontWeight: "700",
    color: C.text,
  },
  link: {
    marginTop: 16,
    fontSize: 16,
    color: C.tint,
  },
});
