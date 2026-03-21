/*
CALLING SPEC:
  import { Dialog } from "@/components/ui/Dialog";

  <Dialog visible={open} onClose={() => setOpen(false)} title="Create session">
    <Input ... />
    <Button onPress={handleSubmit}>Submit</Button>
  </Dialog>

Behavior:
  - Native Modal on iOS/Android (slide up animation on mobile, fade on desktop).
  - In-tree fixed overlay on web (avoids pointer event issues with RN Web modals).
  - Backdrop tap dismisses via onClose.
  - Card is max 90% viewport height with internal scroll.

Props:
  visible:   boolean
  onClose:   () => void
  title:     string
  headerAction?: React.ReactNode
  children:  React.ReactNode
*/

import React from "react";
import {
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  type ViewStyle,
} from "react-native";
import { View, Text, Pressable } from "@/tw";

const WEB_TAB_BAR_HEIGHT = 64;

type DialogProps = {
  children: React.ReactNode;
  contentStyle?: ViewStyle;
  footer?: React.ReactNode;
  headerAction?: React.ReactNode;
  onClose: () => void;
  scrollable?: boolean;
  title: string;
  visible: boolean;
};

const webOverlayStyle: ViewStyle =
  Platform.OS === "web"
    ? { position: "fixed", top: 0, left: 0, right: 0, bottom: 0, zIndex: 9999 }
    : StyleSheet.absoluteFillObject;

function DialogBody({
  children,
  contentStyle,
  footer,
  headerAction,
  onClose,
  scrollable = true,
  title,
}: Omit<DialogProps, "visible">) {
  return (
    <View style={webOverlayStyle}>
      <Pressable
        accessibilityLabel="Dismiss"
        onPress={onClose}
        className="absolute inset-0 bg-black/40"
        style={StyleSheet.absoluteFill}
      />
      <View
        style={[
          StyleSheet.absoluteFill,
          { justifyContent: "flex-end", alignItems: "center" },
        ]}
        className=""
        pointerEvents="box-none"
      >
        <View
          className="bg-surface rounded-t-3xl w-full max-h-[90%] min-h-0"
          style={[
            Platform.OS === "web" ? { marginBottom: WEB_TAB_BAR_HEIGHT } : null,
            contentStyle,
          ]}
        >
          <View className="min-h-0 p-5 gap-4" style={{ flexShrink: 1 }}>
            <View className="flex-row items-center justify-between gap-3">
              <Text className="text-text font-bold text-xl flex-1">{title}</Text>
              {headerAction ? <View>{headerAction}</View> : null}
            </View>
            {scrollable ? (
              <ScrollView
                showsVerticalScrollIndicator={false}
                style={{ flexShrink: 1 }}
                contentContainerStyle={{ gap: 12, paddingBottom: 4 }}
              >
                {children}
              </ScrollView>
            ) : (
              <View className="gap-3">{children}</View>
            )}
            {footer ? <View>{footer}</View> : null}
          </View>
        </View>
      </View>
    </View>
  );
}

export function Dialog({ children, contentStyle, footer, headerAction, onClose, scrollable, title, visible }: DialogProps) {
  if (!visible) return null;

  if (Platform.OS === "web") {
    return (
      <DialogBody
        contentStyle={contentStyle}
        footer={footer}
        headerAction={headerAction}
        onClose={onClose}
        scrollable={scrollable}
        title={title}
      >
        {children}
      </DialogBody>
    );
  }

  return (
    <Modal
      animationType="slide"
      onRequestClose={onClose}
      transparent
      visible
    >
      <DialogBody
        contentStyle={contentStyle}
        footer={footer}
        headerAction={headerAction}
        onClose={onClose}
        scrollable={scrollable}
        title={title}
      >
        {children}
      </DialogBody>
    </Modal>
  );
}
