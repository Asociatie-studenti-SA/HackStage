import React, { useEffect, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import * as Linking from "expo-linking";
import { Stack, usePathname, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { JustInTimeTicketSheet } from "../src/components/ui/JustInTimeTicketSheet";
import { AppStateProvider, useAppState } from "../src/state/AppStateContext";
import { evaluateDeepLinkGuard } from "../src/state/navigation.mjs";

function RootNavigator(): React.ReactElement {
  const router = useRouter();
  const pathname = usePathname();
  const { enabledTiers, themeMode, tokens } = useAppState();

  const styles = useMemo(
    () =>
      StyleSheet.create({
        container: {
          flex: 1,
          backgroundColor: tokens.bg.canvas,
        },
      }),
    [tokens],
  );

  useEffect(() => {
    const guard = evaluateDeepLinkGuard(pathname, enabledTiers);
    if (!guard.allowed && guard.redirectTo) {
      router.replace(guard.redirectTo);
    }
  }, [enabledTiers, pathname, router]);

  useEffect(() => {
    const handleIncomingUrl = (rawUrl: string | null) => {
      if (!rawUrl) {
        return;
      }
      const guard = evaluateDeepLinkGuard(rawUrl, enabledTiers);
      if (!guard.allowed && guard.redirectTo) {
        router.replace(guard.redirectTo);
        return;
      }
      if (guard.normalizedPath === "/create") {
        router.replace({
          pathname: "/",
          params: guard.sanitizedParams.campaign_id
            ? { mode: "create", campaign_id: guard.sanitizedParams.campaign_id }
            : { mode: "create" },
        });
        return;
      }
      if (guard.normalizedPath === "/" && rawUrl.includes("campaign_id=")) {
        router.replace({
          pathname: "/",
          params: guard.sanitizedParams.campaign_id
            ? { campaign_id: guard.sanitizedParams.campaign_id }
            : {},
        });
      }
    };

    void Linking.getInitialURL()
      .then((initialUrl) => {
        handleIncomingUrl(initialUrl);
      })
      .catch(() => {});

    const subscription = Linking.addEventListener("url", (event) => {
      handleIncomingUrl(event.url);
    });

    return () => {
      subscription.remove();
    };
  }, [enabledTiers, router]);

  return (
    <View style={styles.container}>
      <StatusBar style={themeMode === "light_plum" ? "dark" : "light"} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: tokens.bg.canvas },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="settings"
          options={{ presentation: "modal", headerShown: false }}
        />
        <Stack.Screen
          name="notifications"
          options={{ presentation: "modal", headerShown: false }}
        />
        <Stack.Screen
          name="friends"
          options={{ presentation: "modal", headerShown: false }}
        />
        <Stack.Screen
          name="vendor-scan"
          options={{ presentation: "fullScreenModal", headerShown: false }}
        />
      </Stack>
      <JustInTimeTicketSheet />
    </View>
  );
}

export default function RootLayout(): React.ReactElement {
  return (
    <SafeAreaProvider>
      <AppStateProvider>
        <RootNavigator />
      </AppStateProvider>
    </SafeAreaProvider>
  );
}
