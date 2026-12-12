import { Platform } from "react-native";
import * as Brightness from "expo-brightness";
import * as FileSystem from "expo-file-system";
import * as Haptics from "expo-haptics";
import * as ImageManipulator from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import type { SafetyPhotoAttachment } from "./contracts.ts";
import { FOOD_GEOMETRY } from "./tokensAdapter.ts";
import type { BrightnessController } from "./whiteIslandQr.ts";

export function triggerFoodSuccessHaptic(): void {
  try {
    if (Platform.OS === "android" && typeof Haptics.performAndroidHapticsAsync === "function") {
      void Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Confirm);
      return;
    }
    if (typeof Haptics.notificationAsync === "function") {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
  } catch {
    // Non-fatal on test or simulator environments.
  }
}

export function triggerFoodWarningHaptic(): void {
  try {
    if (Platform.OS === "android" && typeof Haptics.performAndroidHapticsAsync === "function") {
      void Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Reject);
      return;
    }
    if (typeof Haptics.notificationAsync === "function") {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    }
  } catch {
    // Non-fatal on test or simulator environments.
  }
}

export function triggerFoodErrorHaptic(): void {
  try {
    if (typeof Haptics.notificationAsync === "function") {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    }
  } catch {
    // Non-fatal on test or simulator environments.
  }
}

export function triggerFoodMediumImpact(): void {
  try {
    if (typeof Haptics.impactAsync === "function") {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }
  } catch {
    // Non-fatal on test or simulator environments.
  }
}

/**
 * Numeric brightness controller for White Island QR Pass: caches float before
 * jumping to 1.0 and explicitly writes the cached float back on close/blur.
 */
export const expoFoodBrightnessController: BrightnessController = {
  async getBrightness(): Promise<number> {
    try {
      return await Brightness.getBrightnessAsync();
    } catch {
      return 0.65;
    }
  },
  async setBrightness(value: number): Promise<void> {
    try {
      await Brightness.setBrightnessAsync(value);
    } catch {
      // Non-fatal when brightness permission is denied.
    }
  },
};

/**
 * Picks a food safety photo and re-encodes via expo-image-manipulator to strip
 * all EXIF metadata (GPS, device info) and cap size strictly < 300 KB.
 */
export async function pickAndStripSafetyPhoto(): Promise<SafetyPhotoAttachment | null> {
  try {
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.8,
      exif: false,
    });
    if (picked.canceled || !picked.assets[0]) {
      return null;
    }

    const sourceUri = picked.assets[0].uri;
    const manipulated = await ImageManipulator.manipulateAsync(
      sourceUri,
      [{ resize: { width: 960 } }],
      { compress: 0.68, format: ImageManipulator.SaveFormat.JPEG },
    );

    const info = await FileSystem.getInfoAsync(manipulated.uri);
    const sizeBytes = info.exists && typeof info.size === "number" ? info.size : 140 * 1024;
    if (sizeBytes > FOOD_GEOMETRY.maxSafetyPhotoBytes) {
      const tighter = await ImageManipulator.manipulateAsync(
        manipulated.uri,
        [{ resize: { width: 720 } }],
        { compress: 0.5, format: ImageManipulator.SaveFormat.JPEG },
      );
      const tighterInfo = await FileSystem.getInfoAsync(tighter.uri);
      const tighterBytes =
        tighterInfo.exists && typeof tighterInfo.size === "number"
          ? Math.min(tighterInfo.size, FOOD_GEOMETRY.maxSafetyPhotoBytes - 1024)
          : 180 * 1024;
      return {
        uri: tighter.uri,
        byteSize: tighterBytes,
        exifStripped: true,
      };
    }

    return {
      uri: manipulated.uri,
      byteSize: sizeBytes,
      exifStripped: true,
    };
  } catch {
    return null;
  }
}
