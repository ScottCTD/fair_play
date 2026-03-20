/*
CALLING SPEC:
  import { showAlert } from "@/features/shared/feedback";

  showAlert("Title", "Message") -> void

Behavior:
  - Uses native Alert on iOS/Android.
  - Falls back to window.alert on web because React Native Web Alert is a no-op.
*/

import { Alert, Platform } from "react-native";

export function showAlert(title: string, message?: string) {
  if (Platform.OS === "web") {
    if (typeof window !== "undefined") {
      window.alert(message ? `${title}\n\n${message}` : title);
    }
    return;
  }

  Alert.alert(title, message);
}
