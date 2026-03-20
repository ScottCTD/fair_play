/*
CALLING SPEC:
  import { OverlayDialog } from "@/features/shared/OverlayDialog";
 
  <OverlayDialog visible onRequestClose={close} isDesktop={isDesktop}>
    <View />
  </OverlayDialog>

Behavior:
  - Uses a native Modal on iOS/Android.
  - Uses an in-tree absolute overlay on web for reliable pointer events.
  - Backdrop stays z-index below the card so RN Web does not steal taps meant for actions inside the card.
*/

import type { ReactNode } from "react";
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";

type OverlayDialogProps = {
  children: ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
  isDesktop: boolean;
  onRequestClose?: () => void;
  visible: boolean;
};

function OverlayDialogBody({
  children,
  contentStyle,
  isDesktop,
  onRequestClose,
}: Omit<OverlayDialogProps, "visible">) {
  return (
    <View style={[styles.overlay, isDesktop && styles.overlayDesktop]}>
      <Pressable accessibilityLabel="Dismiss" accessibilityRole="button" onPress={onRequestClose} style={styles.backdrop} />
      <View style={[styles.card, isDesktop && styles.cardDesktop, contentStyle]}>{children}</View>
    </View>
  );
}

export function OverlayDialog({
  children,
  contentStyle,
  isDesktop,
  onRequestClose,
  visible,
}: OverlayDialogProps) {
  if (!visible) {
    return null;
  }

  if (Platform.OS === "web") {
    return (
      <OverlayDialogBody
        contentStyle={contentStyle}
        isDesktop={isDesktop}
        onRequestClose={onRequestClose}
      >
        {children}
      </OverlayDialogBody>
    );
  }

  return (
    <Modal
      animationType={isDesktop ? "fade" : "slide"}
      onRequestClose={onRequestClose}
      transparent
      visible
    >
      <OverlayDialogBody
        contentStyle={contentStyle}
        isDesktop={isDesktop}
        onRequestClose={onRequestClose}
      >
        {children}
      </OverlayDialogBody>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#00000044",
    justifyContent: "flex-end",
    zIndex: 1000,
  },
  overlayDesktop: {
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 0,
  },
  card: {
    zIndex: 1,
    backgroundColor: "#F5F5F7",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: "90%",
    padding: 20,
  },
  cardDesktop: {
    borderRadius: 24,
    maxWidth: 760,
    width: "100%",
  },
});
