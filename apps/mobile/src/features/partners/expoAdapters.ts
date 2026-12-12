import { Linking, Platform } from "react-native";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";

export async function copyPartnerTextToClipboard(text: string): Promise<void> {
  try {
    await Clipboard.setStringAsync(text);
  } catch {
    // Graceful no-op in headless/test runtimes.
  }
}

export function triggerPartnerLightImpact(): void {
  try {
    if (Platform.OS === "android" && typeof Haptics.performAndroidHapticsAsync === "function") {
      void Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Virtual_Key);
      return;
    }
    if (typeof Haptics.impactAsync === "function") {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
  } catch {
    // Non-fatal on unsupported hardware.
  }
}

export function triggerPartnerSuccessHaptic(): void {
  try {
    if (Platform.OS === "android" && typeof Haptics.performAndroidHapticsAsync === "function") {
      void Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Confirm);
      return;
    }
    if (typeof Haptics.notificationAsync === "function") {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
  } catch {
    // Non-fatal on unsupported hardware.
  }
}

export function triggerPartnerErrorHaptic(): void {
  try {
    if (Platform.OS === "android" && typeof Haptics.performAndroidHapticsAsync === "function") {
      void Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Reject);
      return;
    }
    if (typeof Haptics.notificationAsync === "function") {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    }
  } catch {
    // Non-fatal on unsupported hardware.
  }
}

export async function openExternalComplianceLink(url: string): Promise<void> {
  try {
    const canOpen = await Linking.canOpenURL(url);
    if (canOpen) {
      await Linking.openURL(url);
    }
  } catch {
    // Graceful no-op when browser handler is absent.
  }
}
