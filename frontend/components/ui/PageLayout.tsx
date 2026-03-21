/*
CALLING SPEC:
  import { PageLayout, PageHeader, PageScroll } from "@/components/ui/PageLayout";

  <PageLayout>
    <PageHeader title="Sessions" subtitle="Weekly round robins." action={<Button>New</Button>} />
    <PageScroll>
      ...content...
    </PageScroll>
  </PageLayout>

  PageLayout:  full-screen flex container, sets background color
  PageHeader:  title / subtitle / optional action button
  PageScroll:  scroll container with bottom inset

Props (PageHeader):
  title:     string
  subtitle?: string
  action?:   React.ReactNode
  backButton? React.ReactNode

Props (PageScroll):
  children:   React.ReactNode
  contentClassName?: string
*/

import React from "react";
import { ScrollView as RNScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ThemeToggleButton } from "@/components/ui/ThemeToggleButton";
import { View, Text, type ScrollViewProps } from "@/tw";

export function PageLayout({ children }: { children: React.ReactNode }) {
  return (
    <View className="flex-1 bg-background font-sans">{children}</View>
  );
}

type PageHeaderProps = {
  action?: React.ReactNode;
  backButton?: React.ReactNode;
  subtitle?: string;
  title: string;
};

export function PageHeader({ action, backButton, subtitle, title }: PageHeaderProps) {
  const insets = useSafeAreaInsets();
  return (
    <View
      className="w-full px-5 py-3 gap-1"
      style={{ paddingTop: Math.max(insets.top, 16) }}
    >
      {backButton}
      <View className="flex-row items-center gap-3">
        <View className="flex-1 gap-0.5">
          <Text className="text-text font-bold text-2xl">{title}</Text>
          {subtitle && (
            <Text className="text-text-secondary text-sm">{subtitle}</Text>
          )}
        </View>
        <View className="flex-row items-center gap-2 shrink-0">
          <ThemeToggleButton />
          {action}
        </View>
      </View>
    </View>
  );
}

type PageScrollProps = ScrollViewProps & {
  children: React.ReactNode;
  contentClassName?: string;
};

export function PageScroll({ children, contentClassName, ...rest }: PageScrollProps) {
  const insets = useSafeAreaInsets();
  return (
    <RNScrollView
      {...(rest as any)}
      showsVerticalScrollIndicator={false}
      contentContainerStyle={{
        flexGrow: 1,
        paddingBottom: insets.bottom + 96,
      }}
    >
      <View
        className={["w-full px-5 gap-3", contentClassName ?? ""].filter(Boolean).join(" ")}
      >
        {children}
      </View>
    </RNScrollView>
  );
}
