/*
CALLING SPEC:
  import {
    PAGE_MAX_WIDTH,
    ResponsiveInset,
    ResponsiveScrollView,
    ResponsiveView,
    useResponsiveLayout,
  } from "@/features/shared/responsive";

Responsive layout helpers:
  - Provide a centered max-width page frame for wide-screen web.
  - Expose a simple desktop breakpoint for layout branching.
*/

import type { ReactNode } from "react";
import type {
  ScrollViewProps,
  StyleProp,
  ViewStyle,
} from "react-native";
import { ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";

export const DESKTOP_BREAKPOINT = 1024;
export const PAGE_MAX_WIDTH = 1240;
export const NARROW_PAGE_MAX_WIDTH = 960;
export const PAGE_HORIZONTAL_PADDING = 20;

export function useResponsiveLayout() {
  const { width } = useWindowDimensions();
  const isDesktop = width >= DESKTOP_BREAKPOINT;
  const isWideDesktop = width >= 1280;

  return {
    isDesktop,
    isWideDesktop,
    width,
  };
}

type ResponsiveFrameProps = {
  children: ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
  maxWidth?: number;
  style?: StyleProp<ViewStyle>;
};

type ResponsiveScrollProps = ScrollViewProps & ResponsiveFrameProps;

export function ResponsiveView({
  children,
  contentStyle,
  maxWidth = PAGE_MAX_WIDTH,
  style,
}: ResponsiveFrameProps) {
  return (
    <View style={[styles.page, style]}>
      <View style={[styles.inner, { maxWidth }, contentStyle]}>{children}</View>
    </View>
  );
}

export function ResponsiveInset({
  children,
  contentStyle,
  maxWidth = PAGE_MAX_WIDTH,
  style,
}: ResponsiveFrameProps) {
  return (
    <View style={[styles.inset, style]}>
      <View style={[styles.inner, { maxWidth }, contentStyle]}>{children}</View>
    </View>
  );
}

export function ResponsiveScrollView({
  children,
  contentContainerStyle,
  contentStyle,
  maxWidth = PAGE_MAX_WIDTH,
  style,
  ...rest
}: ResponsiveScrollProps) {
  return (
    <ScrollView
      {...rest}
      contentContainerStyle={[styles.scrollContent, contentContainerStyle]}
      style={style}
    >
      <View style={[styles.inner, { maxWidth }, contentStyle]}>{children}</View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    width: "100%",
    alignItems: "center",
  },
  inset: {
    width: "100%",
    alignItems: "center",
  },
  scrollContent: {
    flexGrow: 1,
    width: "100%",
    alignItems: "center",
  },
  inner: {
    width: "100%",
    paddingHorizontal: PAGE_HORIZONTAL_PADDING,
  },
});
