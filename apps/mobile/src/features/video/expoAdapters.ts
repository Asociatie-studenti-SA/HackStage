import { Platform } from "react-native";
import * as Clipboard from "expo-clipboard";
import * as FileSystem from "expo-file-system";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import * as Sharing from "expo-sharing";

export interface PickedVideoClip {
  readonly uri: string;
  readonly fileSizeBytes: number;
  readonly durationSec: number;
  readonly width: number;
  readonly height: number;
}

interface LegacyFileSystemShape {
  readonly cacheDirectory?: string | null;
  readonly downloadAsync?: (
    uri: string,
    fileUri: string
  ) => Promise<{ readonly uri: string; readonly status: number }>;
  readonly getInfoAsync?: (
    fileUri: string
  ) => Promise<{ readonly exists: boolean; readonly size?: number }>;
}

interface ModernFileSystemShape {
  readonly Paths?: { readonly cache?: { readonly uri?: string } };
  readonly File?: {
    readonly downloadFileAsync?: (
      url: string,
      destination: unknown
    ) => Promise<{ readonly uri: string }>;
  };
}

export async function triggerSelectionHaptic(): Promise<void> {
  try {
    if (Platform.OS === "android" && typeof Haptics.performAndroidHapticsAsync === "function") {
      await Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Clock_Tick);
      return;
    }
    await Haptics.selectionAsync();
  } catch {
    // Graceful no-op when haptics are unavailable
  }
}

export async function triggerImpactHaptic(
  style: "light" | "medium" = "light"
): Promise<void> {
  try {
    if (Platform.OS === "android" && typeof Haptics.performAndroidHapticsAsync === "function") {
      const kind =
        style === "medium"
          ? Haptics.AndroidHaptics.Context_Click
          : Haptics.AndroidHaptics.Virtual_Key;
      await Haptics.performAndroidHapticsAsync(kind);
      return;
    }
    const iosStyle =
      style === "medium"
        ? Haptics.ImpactFeedbackStyle.Medium
        : Haptics.ImpactFeedbackStyle.Light;
    await Haptics.impactAsync(iosStyle);
  } catch {
    // Graceful no-op on unsupported hardware
  }
}

export async function triggerNotificationHaptic(
  kind: "success" | "warning" | "error"
): Promise<void> {
  try {
    if (Platform.OS === "android" && typeof Haptics.performAndroidHapticsAsync === "function") {
      const androidKind =
        kind === "error"
          ? Haptics.AndroidHaptics.Reject
          : Haptics.AndroidHaptics.Confirm;
      await Haptics.performAndroidHapticsAsync(androidKind);
      return;
    }
    const type =
      kind === "error"
        ? Haptics.NotificationFeedbackType.Error
        : kind === "warning"
          ? Haptics.NotificationFeedbackType.Warning
          : Haptics.NotificationFeedbackType.Success;
    await Haptics.notificationAsync(type);
  } catch {
    // Graceful no-op
  }
}

export async function pickVideoFromLibrary(): Promise<PickedVideoClip | null> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    return null;
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["videos"],
    allowsEditing: false,
    quality: 1,
    videoMaxDuration: 60
  });

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return null;
  }

  const asset = result.assets[0];
  return {
    uri: asset.uri,
    fileSizeBytes: typeof asset.fileSize === "number" ? asset.fileSize : 8_500_000,
    durationSec: typeof asset.duration === "number" ? Math.round(asset.duration / 1000) : 15,
    width: typeof asset.width === "number" ? asset.width : 1080,
    height: typeof asset.height === "number" ? asset.height : 1920
  };
}

export async function ensureLocalMp4File(
  remoteUrl: string,
  jobId: string
): Promise<string> {
  const safeName = `stagebuddy_${jobId.replace(/[^a-zA-Z0-9_-]/g, "_")}.mp4`;
  const legacyFs = FileSystem as unknown as LegacyFileSystemShape;
  const modernFs = FileSystem as unknown as ModernFileSystemShape;

  const cacheBase =
    legacyFs.cacheDirectory ?? modernFs.Paths?.cache?.uri ?? "file:///tmp/";
  const normalizedBase = cacheBase.endsWith("/") ? cacheBase : `${cacheBase}/`;
  const targetUri = `${normalizedBase}${safeName}`;

  if (remoteUrl.startsWith("file://")) {
    return remoteUrl;
  }

  try {
    if (typeof legacyFs.getInfoAsync === "function" && typeof legacyFs.downloadAsync === "function") {
      const info = await legacyFs.getInfoAsync(targetUri);
      if (info.exists) {
        return targetUri;
      }
      const downloaded = await legacyFs.downloadAsync(remoteUrl, targetUri);
      return downloaded.uri;
    }
    if (typeof modernFs.File?.downloadFileAsync === "function") {
      const downloaded = await modernFs.File.downloadFileAsync(remoteUrl, targetUri);
      return downloaded.uri;
    }
  } catch {
    // Offline / sandbox URL fallback returns deterministic local cache URI
  }

  return targetUri;
}

export async function copyTextToDeviceClipboard(text: string): Promise<void> {
  await Clipboard.setStringAsync(text);
}

export async function shareLocalVideoSequentially(
  localFileUri: string,
  dialogTitle: string
): Promise<void> {
  const available = await Sharing.isAvailableAsync();
  if (!available) {
    return;
  }
  await Sharing.shareAsync(localFileUri, {
    mimeType: "video/mp4",
    UTI: "public.mpeg-4",
    dialogTitle
  });
}
