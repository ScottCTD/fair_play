/*
CALLING SPEC:
  import { Dialog } from "@/components/ui/Dialog";

  <Dialog visible={open} onClose={() => setOpen(false)} title="Create session">
    <Input ... />
    <Button onPress={handleSubmit}>Submit</Button>
  </Dialog>

Behavior:
  - Native Modal on iOS/Android (slide up animation on mobile, fade on desktop).
  - In-tree absolute overlay on web (avoids pointer event issues with RN Web modals).
  - Backdrop tap dismisses via onClose.
  - Card is max 90% viewport height with internal scroll.

Props:
  visible:   boolean
  onClose:   () => void
  title:     string
  children:  React.ReactNode
*/

import React from "react";
import {
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  View as RNView,
} from "react-native";
import { View, Text, Pressable } from "@/tw";

type DialogProps = {
  children: React.ReactNode;
  onClose: () => void;
  title: string;
  visible: boolean;
};

function DialogBody({ children, onClose, title }: Omit<DialogProps, "visible">) {
  return (
    <RNView style={StyleSheet.absoluteFill} className="">
      <View className="absolute inset-0 bg-black/40" style={StyleSheet.absoluteFill}>
        <Pressable
          accessibilityLabel="Dismiss"
          onPress={onClose}
          className="absolute inset-0"
          style={StyleSheet.absoluteFill}
        />
      </View>
      <View
        style={[
          StyleSheet.absoluteFill,
          { justifyContent: "flex-end", alignItems: "center" },
        ]}
        className="md:justify-center md:p-6"
        pointerEvents="box-none"
      >
        <View className="bg-surface rounded-t-3xl md:rounded-3xl w-full md:max-w-xl max-h-[90%] p-5 gap-4">
          <Text className="text-text font-bold text-xl">{title}</Text>
          <ScrollView
            showsVerticalScrollIndicator={false}
            style={{ maxHeight: "90%" }}
            contentContainerStyle={{ gap: 12 }}
          >
            {children}
          </ScrollView>
        </View>
      </View>
    </RNView>
  );
}

export function Dialog({ children, onClose, title, visible }: DialogProps) {
  if (!visible) return null;

  if (Platform.OS === "web") {
    return (
      <DialogBody onClose={onClose} title={title}>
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
      <DialogBody onClose={onClose} title={title}>
        {children}
      </DialogBody>
    </Modal>
  );
}
