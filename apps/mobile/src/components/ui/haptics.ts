import { Platform } from "react-native";
import * as Haptics from "expo-haptics";

export function triggerSelectionHaptic(): void {
  try {
    if (Platform.OS === "android" && typeof Haptics.performAndroidHapticsAsync === "function") {
      void Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Clock_Tick);
      return;
    }
    if (typeof Haptics.selectionAsync === "function") {
      void Haptics.selectionAsync();
    }
  } catch {
    // Non-fatal on platforms or test environments without haptic hardware.
  }
}

export function triggerImpactLightHaptic(): void {
  try {
    if (Platform.OS === "android" && typeof Haptics.performAndroidHapticsAsync === "function") {
      void Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Context_Click);
      return;
    }
    if (typeof Haptics.impactAsync === "function") {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
  } catch {
    // Non-fatal on platforms or test environments without haptic hardware.
  }
}
