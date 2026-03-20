/*
CALLING SPEC:
  import { View, Text, Pressable, ScrollView, TextInput } from "@/tw";

  <View className="flex-1 bg-background p-4">
    <Text className="text-text font-bold text-lg">Hello</Text>
  </View>

  CSS-wrapped React Native primitives that accept className props.
  Use these instead of the bare RN components to get Tailwind classes.
*/

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyProps = any;

import { useCssElement, useNativeVariable as useFunctionalVariable } from "react-native-css";
import { Link as RouterLink } from "expo-router";
import React from "react";
import {
  View as RNView,
  Text as RNText,
  Pressable as RNPressable,
  ScrollView as RNScrollView,
  TextInput as RNTextInput,
} from "react-native";

export const useCSSVariable =
  process.env.EXPO_OS !== "web"
    ? useFunctionalVariable
    : (variable: string) => `var(${variable})`;

const cssWrap =
  <C extends React.ComponentType<AnyProps>>(Component: C) =>
  (props: React.ComponentProps<C> & { className?: string }) =>
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (useCssElement as any)(Component, props, { className: "style" });

export type ViewProps = React.ComponentProps<typeof RNView> & { className?: string };
export const View: React.FC<ViewProps> = cssWrap(RNView);

export type TextProps = React.ComponentProps<typeof RNText> & { className?: string };
export const Text: React.FC<TextProps> = cssWrap(RNText);

export type PressableProps = React.ComponentProps<typeof RNPressable> & { className?: string };
export const Pressable: React.FC<PressableProps> = cssWrap(RNPressable as React.ComponentType<AnyProps>);

export type TextInputProps = React.ComponentProps<typeof RNTextInput> & { className?: string };
export const TextInput: React.FC<TextInputProps> = cssWrap(RNTextInput);

export type ScrollViewProps = React.ComponentProps<typeof RNScrollView> & {
  className?: string;
  contentContainerClassName?: string;
};
export const ScrollView = (props: ScrollViewProps) =>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (useCssElement as any)(RNScrollView, props, {
    className: "style",
    contentContainerClassName: "contentContainerStyle",
  });
ScrollView.displayName = "CSS(ScrollView)";

export type LinkProps = React.ComponentProps<typeof RouterLink> & { className?: string };
export const Link = cssWrap(RouterLink as React.ComponentType<AnyProps>);
