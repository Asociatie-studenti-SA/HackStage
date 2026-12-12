import { Platform } from "react-native";
import * as Brightness from "expo-brightness";
import * as Haptics from "expo-haptics";
import * as Linking from "expo-linking";
import type { BrightnessController } from "./lightshow.ts";

/** Confirm-style haptic fired when a vote toggle is accepted. */
export function triggerVoteHaptic(): void {
  try {
    if (Platform.OS === "android" && typeof Haptics.performAndroidHapticsAsync === "function") {
      void Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Confirm);
      return;
    }
    if (typeof Haptics.notificationAsync === "function") {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
  } catch {
    // Non-fatal on platforms or test environments without haptic hardware.
  }
}

/** Warning-style haptic for a rejected vote (ended set / cooldown). */
export function triggerRejectHaptic(): void {
  try {
    if (Platform.OS === "android" && typeof Haptics.performAndroidHapticsAsync === "function") {
      void Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Reject);
      return;
    }
    if (typeof Haptics.notificationAsync === "function") {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    }
  } catch {
    // Non-fatal on platforms or test environments without haptic hardware.
  }
}

/** Open a stagebuddy:// deep link (refund, map water, outbound track). */
export async function openDeepLink(url: string): Promise<void> {
  try {
    await Linking.openURL(url);
  } catch {
    // Non-fatal: the caller stays on the stage screen.
  }
}

/**
 * Float-brightness controller backed by expo-brightness. Reads and writes the
 * app brightness explicitly so the cached value is restored on lightshow exit,
 * never relying solely on Android's restoreSystemBrightnessAsync.
 */
export const expoBrightnessController: BrightnessController = {
  async getBrightness(): Promise<number> {
    try {
      return await Brightness.getBrightnessAsync();
    } catch {
      return 1;
    }
  },
  async setBrightness(value: number): Promise<void> {
    try {
      await Brightness.setBrightnessAsync(value);
    } catch {
      // Non-fatal when brightness permission is unavailable.
    }
  }
};
