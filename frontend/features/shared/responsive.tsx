/*
CALLING SPEC:
  import { useResponsiveLayout } from "@/features/shared/responsive";

  const { isDesktop, isWideDesktop, width } = useResponsiveLayout();
*/

import { useWindowDimensions } from "react-native";

export const DESKTOP_BREAKPOINT = 1024;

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
