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
  PageHeader:  centered max-width header with title / subtitle / optional action button
  PageScroll:  centered max-width scroll container

Props (PageHeader):
  title:     string
  subtitle?: string
  action?:   React.ReactNode
  backButton? React.ReactNode

Props (PageScroll):
  children:   React.ReactNode
  contentClassName?: string  — extra Tailwind classes for inner content view
*/

import React from "react";
import { ScrollView as RNScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { View, Text, type ScrollViewProps } from "@/tw";

const MAX_WIDTH = 1240;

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
      className="w-full items-center"
      style={{ paddingTop: Math.max(insets.top, 16) }}
    >
      <View
        className="w-full px-5 py-3 gap-1"
        style={{ maxWidth: MAX_WIDTH }}
      >
        {backButton}
        <View className="flex-row items-center gap-3">
          <View className="flex-1 gap-0.5">
            <Text className="text-text font-bold text-2xl">{title}</Text>
            {subtitle && (
              <Text className="text-text-secondary text-sm">{subtitle}</Text>
            )}
          </View>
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
        width: "100%",
        alignItems: "center",
        paddingBottom: insets.bottom + 96,
      }}
    >
      <View
        className={["w-full px-5 gap-3", contentClassName ?? ""].filter(Boolean).join(" ")}
        style={{ maxWidth: MAX_WIDTH }}
      >
        {children}
      </View>
    </RNScrollView>
  );
}
