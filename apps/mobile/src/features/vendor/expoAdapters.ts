import { Platform } from "react-native";
import * as Haptics from "expo-haptics";
import * as SQLite from "expo-sqlite";
import {
  InMemoryRedeemedNonceStore,
  SqliteRedeemedNonceStore,
  type KdsSqliteDatabase,
  type RedeemedNonceStore,
} from "./kdsEngine.ts";
import type { KdsFloodTone } from "./tokensAdapter.ts";

const KDS_DB_NAME = "stagebuddy-kds.db";

/** Opens the on-device SQLite redeemed_nonces burn table; falls back to memory if SQLite fails. */
export function openKdsNonceStore(): RedeemedNonceStore {
  try {
    const db = SQLite.openDatabaseSync(KDS_DB_NAME) as unknown as KdsSqliteDatabase;
    return new SqliteRedeemedNonceStore(db);
  } catch {
    return new InMemoryRedeemedNonceStore();
  }
}

/** One cue per flood. AMBER and RED use the warning/error pattern (vendor dual beep stand-in). */
export function triggerKdsFloodFeedback(tone: KdsFloodTone): void {
  try {
    if (tone === "GREEN") {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      return;
    }
    if (tone === "AMBER") {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      return;
    }
    if (tone === "RED") {
      if (Platform.OS === "android" && typeof Haptics.performAndroidHapticsAsync === "function") {
        void Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Reject);
        return;
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    }
  } catch {
    // Non-fatal on simulators.
  }
}
