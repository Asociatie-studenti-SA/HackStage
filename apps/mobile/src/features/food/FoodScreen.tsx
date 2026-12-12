import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { FlashList } from "@shopify/flash-list";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { HeaderUtilityButtons } from "../../components/ui/HeaderUtilityButtons";
import { triggerSelectionHaptic } from "../../components/ui/haptics";
import {
  addToCart,
  computeOrderVat,
  confirmVendorSwitch,
  createDefaultCheckoutState,
  createEmptyCart,
  filterVendors,
  getCartTotalQuantity,
  getLoadSheddingStalls,
  isItemAgeLocked,
  shouldShowLoadShedding,
  tickCardHoldCountdown,
  type CheckoutDraftState,
} from "./cartAndVat.ts";
import type {
  FoodCart,
  FoodCuisineFilter,
  FoodMenuItem,
  FoodOrder,
  FoodVendor,
  PaymentRail,
  SafetyIssueTag,
  SafetyPhotoAttachment,
} from "./contracts.ts";
import { DualPaySheet } from "./DualPaySheet.tsx";
import {
  triggerFoodErrorHaptic,
  triggerFoodSuccessHaptic,
  triggerFoodWarningHaptic,
} from "./expoAdapters.ts";
import { LockIcon, PlusIcon, SearchIcon, UtensilsBadgeIcon } from "./FoodIcons.tsx";
import {
  FOOD_CUISINE_FILTERS,
  formatOrderCode,
  formatRating,
  formatRonFromBani,
  formatShortLei,
  getFoodCopy,
} from "./i18n.ts";
import { useFoodAppBridge } from "./S7Bridge.tsx";
import { SafetyFeedbackSheet } from "./SafetyFeedbackSheet.tsx";
import {
  attachValidatedPhoto,
  buildSafetyReportPayload,
  createInitialSafetySheetState,
  resolveSilentWellnessCard,
  selectThumbsDown,
  selectThumbsUp,
  setArt9MedicalConsent,
  toggleSafetyIssueTag,
  type SafetySheetState,
} from "./safetyFunnel.ts";
import { FoodSandboxStore } from "./sandboxApi.ts";
import {
  FOOD_GEOMETRY,
  getFoodBottomClearance,
  getFoodSemanticPalette,
  getStickyCartBottomOffset,
} from "./tokensAdapter.ts";
import { WellnessCheckCard } from "./WellnessCheckCard.tsx";
import { WhiteIslandQrPass } from "./WhiteIslandQrPass.tsx";

type FoodListRow =
  | { readonly kind: "load_shedding"; readonly key: string; readonly stalledVendor: FoodVendor; readonly alternatives: readonly FoodVendor[] }
  | { readonly kind: "vendor"; readonly key: string; readonly vendor: FoodVendor };

export function FoodScreen(): React.ReactElement {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const appState = useFoodAppBridge();
  const storeRef = useRef(new FoodSandboxStore());

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCuisine, setSelectedCuisine] = useState<FoodCuisineFilter | null>("oferte");
  const [showAllDeals, setShowAllDeals] = useState(false);
  const [cart, setCart] = useState<FoodCart>(() => createEmptyCart());
  const [pendingSwitch, setPendingSwitch] = useState<{
    readonly vendor: FoodVendor;
    readonly item: FoodMenuItem;
    readonly currentVendorName: string;
  } | null>(null);
  const [ageNoticeMessage, setAgeNoticeMessage] = useState<string | null>(null);

  const [checkoutVisible, setCheckoutVisible] = useState(false);
  const [checkout, setCheckout] = useState<CheckoutDraftState>(() =>
    createDefaultCheckoutState("wristband"),
  );
  const [walletBalanceBani, setWalletBalanceBani] = useState<number>(() =>
    storeRef.current.getWalletBalanceBani(),
  );
  const [orders, setOrders] = useState<readonly FoodOrder[]>(() => storeRef.current.getOrders());
  const [activeQrOrder, setActiveQrOrder] = useState<FoodOrder | null>(null);
  const [qrPassVisible, setQrPassVisible] = useState(false);

  const [safetySheet, setSafetySheet] = useState<SafetySheetState | null>(null);
  const [safetyVisible, setSafetyVisible] = useState(false);
  const [reportedOrderIds, setReportedOrderIds] = useState<ReadonlySet<string>>(() => new Set());
  const [dismissedWellnessIds, setDismissedWellnessIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );

  const copy = getFoodCopy(appState.locale);
  const palette = useMemo(() => getFoodSemanticPalette(appState.themeMode), [appState.themeMode]);
  const viewerIsAdult = appState.ticketClaims.is_adult_18_plus;

  const allVendors = useMemo(
    () => storeRef.current.getMenu(appState.ticketClaims, null),
    [appState.ticketClaims],
  );

  const filteredVendors = useMemo(
    () =>
      filterVendors(allVendors, {
        query: searchQuery,
        cuisine: selectedCuisine,
      }),
    [allVendors, searchQuery, selectedCuisine],
  );

  const listRows = useMemo<FoodListRow[]>(() => {
    const visibleVendors = showAllDeals ? filteredVendors : filteredVendors.slice(0, 4);
    const rows: FoodListRow[] = [];
    for (const vendor of visibleVendors) {
      if (shouldShowLoadShedding(vendor)) {
        const fastStalls = getLoadSheddingStalls(allVendors, vendor.id);
        if (fastStalls.length > 0) {
          rows.push({
            kind: "load_shedding",
            key: `shed-${vendor.id}`,
            stalledVendor: vendor,
            alternatives: fastStalls,
          });
        }
      }
      rows.push({
        kind: "vendor",
        key: vendor.id,
        vendor,
      });
    }
    return rows;
  }, [allVendors, filteredVendors, showAllDeals]);

  const cartTotalCount = useMemo(() => getCartTotalQuantity(cart), [cart]);
  const cartVat = useMemo(() => computeOrderVat(cart.lines), [cart.lines]);
  const bottomClearance = getFoodBottomClearance(
    appState.enabledTiers,
    insets.bottom,
    cartTotalCount > 0,
  );
  const stickyCartBottom = getStickyCartBottomOffset(appState.enabledTiers, insets.bottom);

  const fastAlternativeStalls = useMemo(
    () => getLoadSheddingStalls(allVendors, cart.vendor_id),
    [allVendors, cart.vendor_id],
  );

  const latestCompletedOrder = useMemo(
    () =>
      orders.find(
        (order) =>
          order.status === "QR_SCANNED_COMPLETED" && !reportedOrderIds.has(order.order_id),
      ) ?? null,
    [orders, reportedOrderIds],
  );

  const wellnessCardModel = useMemo(
    () =>
      resolveSilentWellnessCard(
        orders,
        dismissedWellnessIds,
        reportedOrderIds,
        Date.now(),
        false,
      ),
    [orders, dismissedWellnessIds, reportedOrderIds],
  );

  const handleAddSku = useCallback(
    (vendor: FoodVendor, item: FoodMenuItem) => {
      const outcome = addToCart(cart, vendor, item, viewerIsAdult);
      if (outcome.status === "age_locked") {
        triggerFoodErrorHaptic();
        setAgeNoticeMessage(copy.lock18Hint);
        if (!appState.ticketClaims.ticket_id) {
          appState.openJitTicketSheet(copy.lock18Hint);
        }
        return;
      }
      if (outcome.status === "vendor_conflict") {
        triggerSelectionHaptic();
        setPendingSwitch({
          vendor: outcome.nextVendor,
          item: outcome.nextItem,
          currentVendorName: outcome.currentVendorName,
        });
        return;
      }
      if (outcome.status === "added") {
        triggerSelectionHaptic();
        setAgeNoticeMessage(null);
        setCart(outcome.cart);
      }
    },
    [appState, cart, copy.lock18Hint, viewerIsAdult],
  );

  const handleConfirmSwitch = useCallback(() => {
    if (!pendingSwitch) return;
    const result = confirmVendorSwitch(pendingSwitch.vendor, pendingSwitch.item, viewerIsAdult);
    if (result.status === "added") {
      triggerSelectionHaptic();
      setCart(result.cart);
    }
    setPendingSwitch(null);
  }, [pendingSwitch, viewerIsAdult]);

  const handleOpenCheckout = useCallback(() => {
    if (cart.lines.length === 0) return;
    setCheckout(createDefaultCheckoutState("wristband"));
    setCheckoutVisible(true);
  }, [cart.lines.length]);

  const handleSubmitOrder = useCallback(() => {
    if (!cart.vendor_id || cart.lines.length === 0) return;
    const placeNow = () => {
      const created = storeRef.current.placeOrder({
        userId: appState.userId,
        customerFirstName: appState.firstName,
        claims: appState.ticketClaims,
        vendorId: cart.vendor_id as string,
        lines: cart.lines,
        paymentRail: checkout.paymentRail,
        printFiscalReceipt: checkout.printFiscalReceipt,
      });
      setWalletBalanceBani(storeRef.current.getWalletBalanceBani());
      setOrders(storeRef.current.getOrders());
      setCart(createEmptyCart());

      if (created.payment_rail === "card") {
        setCheckout((prev) => ({
          ...prev,
          phase: "awaiting_kitchen",
          cardHoldRemainingSeconds: FOOD_GEOMETRY.cardHoldWindowSeconds,
          activeHoldOrderId: created.order_id,
        }));
      } else {
        triggerFoodSuccessHaptic();
        setCheckoutVisible(false);
        setActiveQrOrder(created);
        setQrPassVisible(true);
      }
    };

    try {
      placeNow();
    } catch {
      triggerFoodWarningHaptic();
    }
  }, [appState.firstName, appState.ticketClaims, appState.userId, cart, checkout]);

  const handleTickHoldCountdown = useCallback(() => {
    setCheckout((prev) => {
      const next = tickCardHoldCountdown(prev, 1);
      if (next.phase === "hold_voided" && prev.phase !== "hold_voided" && prev.activeHoldOrderId) {
        triggerFoodWarningHaptic();
        storeRef.current.voidCardHold(prev.activeHoldOrderId);
        setOrders(storeRef.current.getOrders());
      }
      return next;
    });
  }, []);

  const handleConfirmKitchenAccept = useCallback(() => {
    if (!checkout.activeHoldOrderId) return;
    const confirmed = storeRef.current.confirmCardOrder(checkout.activeHoldOrderId);
    setOrders(storeRef.current.getOrders());
    triggerFoodSuccessHaptic();
    setCheckoutVisible(false);
    setActiveQrOrder(confirmed);
    setQrPassVisible(true);
  }, [checkout.activeHoldOrderId]);

  const handleTriggerKitchenVoid = useCallback(() => {
    if (!checkout.activeHoldOrderId) return;
    storeRef.current.voidCardHold(checkout.activeHoldOrderId);
    setOrders(storeRef.current.getOrders());
    triggerFoodWarningHaptic();
    setCheckout((prev) => ({
      ...prev,
      phase: "hold_voided",
      cardHoldRemainingSeconds: 0,
    }));
  }, [checkout.activeHoldOrderId]);

  const handlePickFastStall = useCallback((vendor: FoodVendor) => {
    setCheckoutVisible(false);
    setSelectedCuisine(vendor.cuisine === "general" ? "oferte" : vendor.cuisine);
    setSearchQuery(vendor.name);
  }, []);

  const handleSimulatePickupComplete = useCallback((orderId: string) => {
    const completed = storeRef.current.completeOrderPickup(orderId);
    setOrders(storeRef.current.getOrders());
    setActiveQrOrder(completed);
    setQrPassVisible(false);
    setSafetySheet(createInitialSafetySheetState(completed));
    setSafetyVisible(true);
  }, []);

  const handleOpenSafetyForOrder = useCallback((order: FoodOrder) => {
    setSafetySheet(createInitialSafetySheetState(order));
    setSafetyVisible(true);
  }, []);

  const handleThumbsUp = useCallback(() => {
    setSafetySheet((prev) => {
      if (!prev) return null;
      return selectThumbsUp(prev).nextState;
    });
  }, []);

  const handleThumbsDown = useCallback(() => {
    setSafetySheet((prev) => (prev ? selectThumbsDown(prev) : null));
  }, []);

  const handleToggleSafetyTag = useCallback((tag: SafetyIssueTag) => {
    setSafetySheet((prev) => (prev ? toggleSafetyIssueTag(prev, tag) : null));
  }, []);

  const handleAttachPhoto = useCallback((photo: SafetyPhotoAttachment | null) => {
    setSafetySheet((prev) => (prev ? attachValidatedPhoto(prev, photo) : null));
  }, []);

  const handleToggleArt9 = useCallback((checked: boolean) => {
    setSafetySheet((prev) => (prev ? setArt9MedicalConsent(prev, checked) : null));
  }, []);

  const handleOpenNearestMedical = useCallback(() => {
    setSafetyVisible(false);
    router.push("/map?poi=medical");
  }, [router]);

  const handleSubmitSafety = useCallback(() => {
    if (!safetySheet) return;
    const payload = buildSafetyReportPayload(safetySheet);
    storeRef.current.submitSafetyReport(payload);
    setReportedOrderIds((prev) => {
      const next = new Set(prev);
      next.add(safetySheet.orderId);
      return next;
    });
    triggerFoodSuccessHaptic();
    setSafetyVisible(false);
    setSafetySheet(null);
  }, [safetySheet]);

  const handleWellnessAllGood = useCallback((orderId: string) => {
    triggerFoodSuccessHaptic();
    setDismissedWellnessIds((prev) => {
      const next = new Set(prev);
      next.add(orderId);
      return next;
    });
  }, []);

  const handleWellnessSymptoms = useCallback(
    (orderId: string) => {
      const target = orders.find((o) => o.order_id === orderId);
      if (!target) return;
      const initial = selectThumbsDown(createInitialSafetySheetState(target));
      setSafetySheet(initial);
      setSafetyVisible(true);
    },
    [orders],
  );

  const styles = useMemo(
    () =>
      StyleSheet.create({
        container: {
          flex: 1,
          backgroundColor: palette.tokens.bg.canvas,
        },
        headerRow: {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingHorizontal: FOOD_GEOMETRY.headerPaddingHorizontal,
          paddingTop: 8,
          paddingBottom: 12,
        },
        screenTitle: {
          color: palette.tokens.text.primary,
          fontSize: 30,
          lineHeight: 40,
          fontWeight: "800",
          includeFontPadding: false,
        },
        controlsBlock: {
          paddingHorizontal: FOOD_GEOMETRY.headerPaddingHorizontal,
          gap: 12,
          paddingBottom: 10,
        },
        searchWell: {
          height: FOOD_GEOMETRY.searchHeight,
          borderRadius: FOOD_GEOMETRY.searchRadius,
          backgroundColor: palette.tokens.bg.sunken,
          borderWidth: palette.borderWidth,
          borderColor: palette.tokens.border.hairline,
          paddingHorizontal: 14,
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
        },
        searchInput: {
          flex: 1,
          color: palette.tokens.text.primary,
          fontSize: 14,
          lineHeight: 20,
          fontWeight: "500",
        },
        pillsRow: {
          flexDirection: "row",
          gap: 8,
        },
        cuisinePill: {
          borderRadius: FOOD_GEOMETRY.cuisinePillRadius,
          paddingHorizontal: 14,
          paddingVertical: 8,
          backgroundColor: palette.tokens.bg.sunken,
          borderWidth: palette.borderWidth,
          borderColor: palette.tokens.border.hairline,
        },
        cuisinePillActive: {
          backgroundColor: palette.tokens.brand.plum,
          borderColor: palette.tokens.brand.plum,
        },
        cuisineText: {
          color: palette.tokens.text.primary,
          fontSize: 13,
          lineHeight: 18,
          fontWeight: "600",
        },
        cuisineTextActive: {
          color: palette.pureWhite,
        },
        sectionRow: {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingTop: 2,
        },
        sectionHeading: {
          color: palette.tokens.text.primary,
          fontSize: 18,
          lineHeight: 24,
          fontWeight: "700",
        },
        seeAllLink: {
          color: palette.tokens.brand.orchidText,
          fontSize: 13,
          lineHeight: 18,
          fontWeight: "700",
        },
        bannerCard: {
          backgroundColor: palette.tokens.brand.orchidSoft,
          borderRadius: 16,
          paddingHorizontal: 14,
          paddingVertical: 10,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
        },
        bannerText: {
          color: palette.tokens.text.primary,
          fontSize: 13,
          lineHeight: 18,
          fontWeight: "600",
          flex: 1,
        },
        bannerCta: {
          color: palette.tokens.brand.orchidText,
          fontSize: 13,
          lineHeight: 18,
          fontWeight: "700",
        },
        ageAlertText: {
          color: palette.lock18Ink,
          fontSize: 12,
          lineHeight: 17,
          fontWeight: "700",
        },
        listContent: {
          paddingHorizontal: FOOD_GEOMETRY.headerPaddingHorizontal,
          paddingBottom: bottomClearance,
        },
        loadShedCard: {
          backgroundColor: palette.surgeBg,
          borderRadius: 18,
          padding: 12,
          marginBottom: 12,
          gap: 8,
          borderWidth: palette.borderWidth,
          borderColor: palette.lock18Border,
        },
        loadShedTitle: {
          color: palette.surgeInk,
          fontSize: 13,
          lineHeight: 18,
          fontWeight: "700",
        },
        loadShedStrip: {
          gap: 8,
        },
        loadShedChip: {
          backgroundColor: palette.tokens.bg.surface,
          borderRadius: 14,
          paddingHorizontal: 12,
          paddingVertical: 10,
          borderWidth: palette.borderWidth,
          borderColor: palette.tokens.border.hairline,
          minWidth: 144,
          gap: 3,
        },
        loadShedChipTop: {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 6,
        },
        fastPill: {
          backgroundColor: palette.fastBadgeBg,
          borderRadius: 9999,
          paddingHorizontal: 7,
          paddingVertical: 2,
        },
        fastPillText: {
          color: palette.fastBadgeInk,
          fontSize: 11,
          lineHeight: 15,
          fontWeight: "700",
        },
        surgeMiniPill: {
          backgroundColor: palette.surgeBg,
          borderRadius: 9999,
          paddingHorizontal: 7,
          paddingVertical: 2,
        },
        surgeMiniText: {
          color: palette.surgeInk,
          fontSize: 11,
          lineHeight: 15,
          fontWeight: "700",
        },
        loadShedStallName: {
          color: palette.tokens.text.primary,
          fontSize: 13,
          lineHeight: 18,
          fontWeight: "700",
        },
        vendorCard: {
          backgroundColor: palette.tokens.bg.surface,
          borderRadius: FOOD_GEOMETRY.vendorCardRadius,
          borderWidth: palette.borderWidth,
          borderColor: palette.tokens.border.hairline,
          padding: 14,
          marginBottom: 14,
          gap: 12,
        },
        vendorHeader: {
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
        },
        vendorLogoBox: {
          width: 40,
          height: 40,
          borderRadius: 12,
          backgroundColor: palette.tokens.bg.sunken,
          alignItems: "center",
          justifyContent: "center",
        },
        vendorTitleCol: {
          flex: 1,
          gap: 2,
        },
        vendorName: {
          color: palette.tokens.text.primary,
          fontSize: 16,
          lineHeight: 22,
          fontWeight: "700",
        },
        vendorMeta: {
          color: palette.tokens.text.secondary,
          fontSize: 12,
          lineHeight: 16,
          fontWeight: "500",
          fontVariant: ["tabular-nums"],
        },
        vendorMenuLink: {
          color: palette.tokens.brand.orchidText,
          fontSize: 13,
          lineHeight: 18,
          fontWeight: "700",
        },
        skuGrid: {
          flexDirection: "row",
          flexWrap: "wrap",
          gap: 10,
        },
        skuTile: {
          width: "48.2%",
          backgroundColor: palette.skuTileBg,
          borderRadius: FOOD_GEOMETRY.skuTileRadius,
          borderWidth: palette.borderWidth,
          borderColor: palette.skuTileBorder,
          padding: 12,
          justifyContent: "space-between",
          minHeight: 146,
          gap: 8,
        },
        skuTileLocked: {
          opacity: 0.55,
        },
        skuTopRow: {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          minHeight: 22,
        },
        discountPill: {
          backgroundColor: palette.discountPillBg,
          borderRadius: 9999,
          paddingHorizontal: 8,
          paddingVertical: 3,
        },
        discountPillText: {
          color: palette.discountPillInk,
          fontSize: 11,
          lineHeight: 15,
          fontWeight: "700",
          fontVariant: ["tabular-nums"],
        },
        lockPill: {
          backgroundColor: palette.lock18Bg,
          borderRadius: 9999,
          paddingHorizontal: 8,
          paddingVertical: 3,
          flexDirection: "row",
          alignItems: "center",
          gap: 4,
          borderWidth: 1,
          borderColor: palette.lock18Border,
        },
        lockPillText: {
          color: palette.lock18Ink,
          fontSize: 11,
          lineHeight: 15,
          fontWeight: "700",
        },
        skuTitle: {
          color: palette.skuTileInk,
          fontSize: 14,
          lineHeight: 19,
          fontWeight: "700",
        },
        skuBottomRow: {
          flexDirection: "row",
          alignItems: "flex-end",
          justifyContent: "space-between",
          gap: 6,
        },
        skuPriceCol: {
          flex: 1,
        },
        skuPrice: {
          color: palette.skuTileInk,
          fontSize: 15,
          lineHeight: 20,
          fontWeight: "800",
          fontVariant: ["tabular-nums"],
        },
        skuOldPrice: {
          color: palette.skuTileMutedInk,
          fontSize: 12,
          lineHeight: 16,
          textDecorationLine: "line-through",
          fontVariant: ["tabular-nums"],
        },
        addBtn: {
          width: FOOD_GEOMETRY.addBtnSize,
          height: FOOD_GEOMETRY.addBtnSize,
          borderRadius: 9999,
          alignItems: "center",
          justifyContent: "center",
        },
        emptyCard: {
          backgroundColor: palette.tokens.bg.sunken,
          borderRadius: 20,
          padding: 20,
          alignItems: "center",
          gap: 8,
        },
        emptyTitle: {
          color: palette.tokens.text.primary,
          fontSize: 16,
          lineHeight: 22,
          fontWeight: "700",
        },
        emptyHint: {
          color: palette.tokens.text.secondary,
          fontSize: 13,
          lineHeight: 18,
          textAlign: "center",
        },
        stickyCartWrap: {
          position: "absolute",
          left: FOOD_GEOMETRY.headerPaddingHorizontal,
          right: FOOD_GEOMETRY.headerPaddingHorizontal,
          bottom: stickyCartBottom,
        },
        stickyCartBar: {
          height: FOOD_GEOMETRY.stickyCartHeight,
          borderRadius: 18,
          paddingHorizontal: 16,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        },
        stickyCartCount: {
          color: palette.primaryCtaInk,
          fontSize: 14,
          lineHeight: 20,
          fontWeight: "800",
          fontVariant: ["tabular-nums"],
        },
        stickyCartLabel: {
          color: palette.primaryCtaInk,
          fontSize: 14,
          lineHeight: 20,
          fontWeight: "700",
          flex: 1,
          marginHorizontal: 10,
        },
        modalBackdrop: {
          flex: 1,
          backgroundColor: palette.modalBackdrop,
          justifyContent: "center",
          paddingHorizontal: 20,
        },
        switchDialog: {
          backgroundColor: palette.tokens.bg.surface,
          borderRadius: 24,
          padding: 20,
          gap: 12,
          borderWidth: palette.borderWidth,
          borderColor: palette.tokens.border.hairline,
        },
        switchTitle: {
          color: palette.tokens.text.primary,
          fontSize: 18,
          lineHeight: 24,
          fontWeight: "700",
        },
        switchBody: {
          color: palette.tokens.text.secondary,
          fontSize: 14,
          lineHeight: 20,
        },
        switchActions: {
          flexDirection: "row",
          gap: 10,
          marginTop: 4,
        },
        switchCancelBtn: {
          flex: 1,
          backgroundColor: palette.tokens.bg.sunken,
          borderRadius: 14,
          paddingVertical: 12,
          alignItems: "center",
        },
        switchCancelText: {
          color: palette.tokens.text.primary,
          fontSize: 14,
          lineHeight: 20,
          fontWeight: "600",
        },
        switchConfirmBtn: {
          flex: 1,
          backgroundColor: palette.tokens.brand.plum,
          borderRadius: 14,
          paddingVertical: 12,
          alignItems: "center",
        },
        switchConfirmText: {
          color: palette.pureWhite,
          fontSize: 14,
          lineHeight: 20,
          fontWeight: "700",
        },
      }),
    [bottomClearance, palette, stickyCartBottom],
  );

  const renderRow = useCallback(
    ({ item: row }: { readonly item: FoodListRow }) => {
      if (row.kind === "load_shedding") {
        return (
          <View style={styles.loadShedCard} testID="load-shedding-strip">
            <Text style={styles.loadShedTitle}>{copy.surgeStripTitle}</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.loadShedStrip}
            >
              {row.alternatives.map((alt) => (
                <Pressable
                  key={alt.id}
                  accessibilityRole="button"
                  onPress={() => handlePickFastStall(alt)}
                  style={styles.loadShedChip}
                >
                  <View style={styles.loadShedChipTop}>
                    <View style={styles.fastPill}>
                      <Text style={styles.fastPillText}>{copy.fastWaitBadge(alt.wait_minutes + 1)}</Text>
                    </View>
                    <View style={styles.surgeMiniPill}>
                      <Text style={styles.surgeMiniText}>
                        {copy.surgeWaitBadge(row.stalledVendor.wait_minutes)}
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.loadShedStallName} numberOfLines={1}>
                    {alt.name}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        );
      }

      const { vendor } = row;
      return (
        <View style={styles.vendorCard} testID={`vendor-card-${vendor.slug}`}>
          <View style={styles.vendorHeader}>
            <View style={styles.vendorLogoBox}>
              <UtensilsBadgeIcon color={palette.tokens.brand.plum} size={20} />
            </View>
            <View style={styles.vendorTitleCol}>
              <Text style={styles.vendorName} numberOfLines={1}>
                {vendor.name}
              </Text>
              <Text style={styles.vendorMeta}>
                ★ {formatRating(vendor.rating, appState.locale)} · {vendor.prep_min}–{vendor.prep_max} min ·{" "}
                {vendor.zone_label}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={() => setShowAllDeals(true)}
              hitSlop={6}
            >
              <Text style={styles.vendorMenuLink}>{copy.menuLink}</Text>
            </Pressable>
          </View>

          <View style={styles.skuGrid}>
            {vendor.items.map((sku) => {
              const locked = isItemAgeLocked(sku, viewerIsAdult);
              const skuName = appState.locale === "en" ? sku.name_i18n.en : sku.name_i18n.ro;
              return (
                <View
                  key={sku.id}
                  style={[styles.skuTile, locked ? styles.skuTileLocked : null]}
                  testID={`sku-tile-${sku.id}`}
                >
                  <View style={styles.skuTopRow}>
                    {sku.discount_pct > 0 ? (
                      <View style={styles.discountPill}>
                        <Text style={styles.discountPillText}>-{sku.discount_pct}%</Text>
                      </View>
                    ) : (
                      <View />
                    )}
                    {locked ? (
                      <View style={styles.lockPill} testID={`sku-lock-18-${sku.id}`}>
                        <LockIcon color={palette.lock18Ink} size={12} />
                        <Text style={styles.lockPillText}>{copy.lock18Badge}</Text>
                      </View>
                    ) : null}
                  </View>

                  <Text style={styles.skuTitle} numberOfLines={2}>
                    {skuName}
                  </Text>

                  <View style={styles.skuBottomRow}>
                    <View style={styles.skuPriceCol}>
                      <Text style={styles.skuPrice}>
                        {formatShortLei(sku.price_bani, appState.locale)}
                      </Text>
                      {sku.list_price_bani ? (
                        <Text style={styles.skuOldPrice}>
                          {formatShortLei(sku.list_price_bani, appState.locale)}
                        </Text>
                      ) : null}
                    </View>

                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${skuName} +`}
                      hitSlop={FOOD_GEOMETRY.addBtnHitSlop}
                      onPress={() => handleAddSku(vendor, sku)}
                      testID={`sku-add-${sku.id}`}
                    >
                      <LinearGradient
                        colors={[...palette.addBtnGradient]}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={styles.addBtn}
                      >
                        <PlusIcon color={palette.addBtnInk} size={18} />
                      </LinearGradient>
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      );
    },
    [appState.locale, copy, handleAddSku, handlePickFastStall, palette, styles, viewerIsAdult],
  );

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.headerRow}>
        <Text style={styles.screenTitle}>{copy.title}</Text>
        <HeaderUtilityButtons />
      </View>

      <View style={styles.controlsBlock}>
        <View style={styles.searchWell}>
          <SearchIcon color={palette.tokens.text.muted} size={18} />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder={copy.searchPlaceholder}
            placeholderTextColor={palette.tokens.text.muted}
            style={styles.searchInput}
            testID="food-search-input"
          />
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.pillsRow}>
            {FOOD_CUISINE_FILTERS.map((cuisine) => {
              const active = selectedCuisine === cuisine;
              return (
                <Pressable
                  key={cuisine}
                  accessibilityRole="button"
                  onPress={() => {
                    triggerSelectionHaptic();
                    setSelectedCuisine(active ? null : cuisine);
                  }}
                  style={[styles.cuisinePill, active ? styles.cuisinePillActive : null]}
                  testID={`cuisine-pill-${cuisine}`}
                >
                  <Text style={[styles.cuisineText, active ? styles.cuisineTextActive : null]}>
                    {copy.cuisines[cuisine]}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </ScrollView>

        <View style={styles.sectionRow}>
          <Text style={styles.sectionHeading}>{copy.offersHeading}</Text>
          <Pressable accessibilityRole="button" onPress={() => setShowAllDeals((prev) => !prev)}>
            <Text style={styles.seeAllLink}>
              {showAllDeals ? copy.showLess : copy.seeAll}
            </Text>
          </Pressable>
        </View>

        {ageNoticeMessage ? <Text style={styles.ageAlertText}>{ageNoticeMessage}</Text> : null}

        {activeQrOrder && activeQrOrder.status === "QR_ISSUED" ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => setQrPassVisible(true)}
            style={styles.bannerCard}
            testID="active-qr-banner"
          >
            <Text style={styles.bannerText}>
              {copy.activeQrBannerTitle(formatOrderCode(activeQrOrder.order_number))}
            </Text>
            <Text style={styles.bannerCta}>{copy.activeQrBannerCta}</Text>
          </Pressable>
        ) : null}

        {latestCompletedOrder ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => handleOpenSafetyForOrder(latestCompletedOrder)}
            style={styles.bannerCard}
            testID="safety-1h-banner"
          >
            <Text style={styles.bannerText}>
              {copy.safetyTriggerBannerTitle(
                formatOrderCode(latestCompletedOrder.order_number),
                latestCompletedOrder.vendor_name,
              )}
            </Text>
            <Text style={styles.bannerCta}>{copy.safetyTriggerBannerCta}</Text>
          </Pressable>
        ) : null}

        <WellnessCheckCard
          model={wellnessCardModel}
          locale={appState.locale}
          themeMode={appState.themeMode}
          onAllGood={handleWellnessAllGood}
          onReportSymptoms={handleWellnessSymptoms}
        />
      </View>

      <FlashList
        data={listRows}
        keyExtractor={(row) => row.key}
        getItemType={(row) => row.kind}
        renderItem={renderRow}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>{copy.emptySearchTitle}</Text>
            <Text style={styles.emptyHint}>{copy.emptySearchHint}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setSearchQuery("");
                setSelectedCuisine(null);
              }}
            >
              <Text style={styles.seeAllLink}>{copy.resetFilters}</Text>
            </Pressable>
          </View>
        }
      />

      {cartTotalCount > 0 ? (
        <View style={styles.stickyCartWrap}>
          <Pressable
            accessibilityRole="button"
            onPress={handleOpenCheckout}
            testID="sticky-cart-bar"
          >
            <LinearGradient
              colors={[...palette.primaryCtaGradient]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.stickyCartBar}
            >
              <Text style={styles.stickyCartCount}>({cartTotalCount})</Text>
              <Text style={styles.stickyCartLabel} numberOfLines={1}>
                {cart.vendor_name} · {formatRonFromBani(cartVat.total_bani, appState.locale)}
              </Text>
              <Text style={styles.stickyCartCount}>{copy.stickyCartCta} &gt;</Text>
            </LinearGradient>
          </Pressable>
        </View>
      ) : null}

      <Modal
        visible={Boolean(pendingSwitch)}
        transparent
        animationType="fade"
        onRequestClose={() => setPendingSwitch(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.switchDialog} testID="vendor-switch-dialog">
            <Text style={styles.switchTitle}>
              {copy.switchVendorTitle(pendingSwitch?.vendor.name ?? "")}
            </Text>
            <Text style={styles.switchBody}>
              {copy.switchVendorBody(
                pendingSwitch?.currentVendorName ?? "",
                pendingSwitch?.vendor.name ?? "",
              )}
            </Text>
            <View style={styles.switchActions}>
              <Pressable
                accessibilityRole="button"
                onPress={() => setPendingSwitch(null)}
                style={styles.switchCancelBtn}
                testID="vendor-switch-cancel"
              >
                <Text style={styles.switchCancelText}>{copy.cancel}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={handleConfirmSwitch}
                style={styles.switchConfirmBtn}
                testID="vendor-switch-confirm"
              >
                <Text style={styles.switchConfirmText}>{copy.switchVendorConfirm}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <DualPaySheet
        visible={checkoutVisible}
        cart={cart}
        checkout={checkout}
        walletBalanceBani={walletBalanceBani}
        fastAlternativeStalls={fastAlternativeStalls}
        locale={appState.locale}
        themeMode={appState.themeMode}
        onSelectRail={(rail: PaymentRail) =>
          setCheckout((prev) => ({ ...prev, paymentRail: rail }))
        }
        onToggleFiscalReceipt={(next: boolean) =>
          setCheckout((prev) => ({ ...prev, printFiscalReceipt: next }))
        }
        onSubmitPay={handleSubmitOrder}
        onTickHoldCountdown={handleTickHoldCountdown}
        onConfirmKitchenAccept={handleConfirmKitchenAccept}
        onTriggerKitchenVoid={handleTriggerKitchenVoid}
        onPickFastStall={handlePickFastStall}
        onClose={() => setCheckoutVisible(false)}
      />

      <WhiteIslandQrPass
        visible={qrPassVisible}
        order={activeQrOrder}
        locale={appState.locale}
        themeMode={appState.themeMode}
        onClose={() => setQrPassVisible(false)}
        onSimulatePickupComplete={handleSimulatePickupComplete}
      />

      <SafetyFeedbackSheet
        visible={safetyVisible}
        state={safetySheet}
        locale={appState.locale}
        themeMode={appState.themeMode}
        onPressThumbsUp={handleThumbsUp}
        onPressThumbsDown={handleThumbsDown}
        onToggleTag={handleToggleSafetyTag}
        onAttachPhoto={handleAttachPhoto}
        onToggleArt9Consent={handleToggleArt9}
        onOpenNearestMedical={handleOpenNearestMedical}
        onSubmit={handleSubmitSafety}
        onClose={() => setSafetyVisible(false)}
      />
    </SafeAreaView>
  );
}
