import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, AppState, AppStateStatus } from "react-native";
import {
  cancelBooking,
  createPendingBooking,
  openCheckoutForBooking,
} from "../../lib/stripe";
import { CANCELLATION_REFUND_CUTOFF_HOURS } from "../../lib/policies";
import {
  fetchActiveSingleLessonProducts,
  fetchBookableSlots,
  fetchPendingBookings,
  getCurrentUserId,
} from "../../services/bookings/bookingsService";
import {
  BUSINESS_END_MINUTES,
  BUSINESS_START_MINUTES,
  MIN_BOOKING_DATE_KEY,
} from "../../utils/bookings/constants";
import {
  addMonths,
  buildDateKey,
  compareDateKeys,
  dateKeyToMonth,
  formatMoney,
  formatMountainDateLabel,
  formatMountainTime,
  formatWhen,
  getDaysInMonth,
  getMountainDateKeyFromIso,
  getMountainStartMinutesFromIso,
  getMountainWeekdayIndex,
  getTodayMountainDateKey,
  isBeforeDateKey,
  monthToKey,
} from "../../utils/bookings/formatters";
import {
  buildProductByDuration,
  getSlotDurationMinutes,
  splitIntoWeeks,
} from "../../utils/bookings/helpers";
import type {
  BookableSlot,
  CalendarCell,
  DurationMinutes,
  MonthCursor,
  PendingBooking,
  Product,
  SlotView,
} from "../../utils/bookings/types";

export type UseBookScreenResult = {
  pendingBookings: PendingBooking[];
  productByDuration: Record<DurationMinutes, Product | null>;
  selectedDuration: DurationMinutes;
  selectedDateKey: string;
  selectedSlotId: string | null;
  visibleMonth: MonthCursor;
  timeDropdownOpen: boolean;
  payingBookingId: string | null;
  creatingBooking: boolean;
  refreshing: boolean;
  isUsingFallbackDateRange: boolean;
  availableDateKeySet: Set<string>;
  timeOptionsForDate: SlotView[];
  selectedSlot: SlotView | null;
  calendarCells: CalendarCell[][];
  selectedDateLabel: string;
  canGoPrevMonth: boolean;
  selectedPriceLabel: string | null;
  canCreateBooking: boolean;
  effectiveMinBookingDateKey: string;
  todayDateKey: string;
  selectedLessonProduct: Product | null;
  setSelectedDuration: (duration: DurationMinutes) => void;
  setSelectedDateKey: (dateKey: string) => void;
  setSelectedSlotId: (slotId: string | null) => void;
  setTimeDropdownOpen: (updater: boolean | ((current: boolean) => boolean)) => void;
  onCreateBooking: () => Promise<void>;
  payForBooking: (bookingId: string) => Promise<void>;
  confirmCancelBooking: (bookingId: string) => void;
  onManualRefresh: () => Promise<void>;
  formatMoney: (cents: number) => string;
  formatWhen: (iso: string) => string;
  goToPreviousMonth: () => void;
  goToNextMonth: () => void;
};

export function useBookScreen(): UseBookScreenResult {
  const [pendingBookings, setPendingBookings] = useState<PendingBooking[]>([]);
  const [lessonProducts, setLessonProducts] = useState<Product[]>([]);
  const [availableSlots, setAvailableSlots] = useState<BookableSlot[]>([]);

  const [selectedDuration, setSelectedDuration] = useState<DurationMinutes>(30);
  const [selectedDateKey, setSelectedDateKey] = useState<string>(MIN_BOOKING_DATE_KEY);
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  const [visibleMonth, setVisibleMonth] = useState<MonthCursor>(() => dateKeyToMonth(MIN_BOOKING_DATE_KEY));
  const [timeDropdownOpen, setTimeDropdownOpen] = useState(false);

  const [payingBookingId, setPayingBookingId] = useState<string | null>(null);
  const [creatingBooking, setCreatingBooking] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const refreshInFlightRef = useRef(false);
  const todayDateKeyRef = useRef(getTodayMountainDateKey());

  const productByDuration = useMemo(
    () => buildProductByDuration(lessonProducts),
    [lessonProducts],
  );

  const selectedLessonProduct = useMemo(
    () => productByDuration[selectedDuration] ?? null,
    [productByDuration, selectedDuration],
  );

  const slotsInBusinessWindow = useMemo(() => {
    return availableSlots
      .filter((slot) => slot.is_bookable)
      .map((slot): SlotView => {
        const durationMinutes = getSlotDurationMinutes(slot);
        const dateKey = getMountainDateKeyFromIso(slot.start_time);
        return {
          ...slot,
          durationMinutes,
          dateKey,
          startMinutes: getMountainStartMinutesFromIso(slot.start_time),
          displayTime: formatMountainTime(slot.start_time),
        };
      })
      .filter((slot) => {
        return (
          slot.durationMinutes > 0 &&
          slot.startMinutes >= BUSINESS_START_MINUTES &&
          slot.startMinutes <= BUSINESS_END_MINUTES &&
          slot.startMinutes % 30 === 0
        );
      });
  }, [availableSlots]);

  const effectiveMinBookingDateKey = useMemo(() => {
    const dateKeys = Array.from(new Set(slotsInBusinessWindow.map((slot) => slot.dateKey))).sort();
    if (dateKeys.some((dateKey) => compareDateKeys(dateKey, MIN_BOOKING_DATE_KEY) >= 0)) {
      return MIN_BOOKING_DATE_KEY;
    }
    return dateKeys[0] ?? MIN_BOOKING_DATE_KEY;
  }, [slotsInBusinessWindow]);

  const isUsingFallbackDateRange = useMemo(
    () => compareDateKeys(effectiveMinBookingDateKey, MIN_BOOKING_DATE_KEY) < 0,
    [effectiveMinBookingDateKey],
  );

  const slotViews = useMemo(() => {
    return slotsInBusinessWindow.filter(
      (slot) => compareDateKeys(slot.dateKey, effectiveMinBookingDateKey) >= 0,
    );
  }, [slotsInBusinessWindow, effectiveMinBookingDateKey]);

  const slotsForSelectedDuration = useMemo(
    () => slotViews.filter((slot) => slot.durationMinutes >= selectedDuration),
    [slotViews, selectedDuration],
  );

  const availableDateKeys = useMemo(() => {
    return Array.from(new Set(slotsForSelectedDuration.map((slot) => slot.dateKey))).sort();
  }, [slotsForSelectedDuration]);

  const availableDateKeySet = useMemo(() => {
    return new Set(availableDateKeys);
  }, [availableDateKeys]);

  const timeOptionsForDate = useMemo(() => {
    return slotsForSelectedDuration
      .filter((slot) => slot.dateKey === selectedDateKey)
      .sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime());
  }, [slotsForSelectedDuration, selectedDateKey]);

  const selectedSlot = useMemo(
    () => timeOptionsForDate.find((slot) => slot.id === selectedSlotId) ?? null,
    [timeOptionsForDate, selectedSlotId],
  );

  const calendarCells = useMemo(() => {
    const firstWeekday = getMountainWeekdayIndex(visibleMonth.year, visibleMonth.month, 1);
    const daysInMonth = getDaysInMonth(visibleMonth.year, visibleMonth.month);
    const cells: CalendarCell[] = [];

    for (let i = 0; i < firstWeekday; i += 1) {
      cells.push({ key: `pad-start-${i}`, dateKey: null, day: null });
    }

    for (let day = 1; day <= daysInMonth; day += 1) {
      const dateKey = buildDateKey(visibleMonth.year, visibleMonth.month, day);
      cells.push({
        key: dateKey,
        dateKey,
        day,
      });
    }

    while (cells.length % 7 !== 0) {
      cells.push({ key: `pad-end-${cells.length}`, dateKey: null, day: null });
    }

    return splitIntoWeeks(cells);
  }, [visibleMonth]);

  const loadPendingBookings = useCallback(async () => {
    const userId = await getCurrentUserId();

    if (!userId) {
      setPendingBookings([]);
      return;
    }

    try {
      const bookings = await fetchPendingBookings(userId);
      setPendingBookings(bookings);
    } catch (e: any) {
      Alert.alert("Load failed", e?.message ?? String(e));
    }
  }, []);

  const loadSlotsAndProducts = useCallback(async () => {
    const userId = await getCurrentUserId();
    if (!userId) {
      setLessonProducts([]);
      setAvailableSlots([]);
      return;
    }

    const [{ data: productData, error: productError }, { data: slotData, error: slotError }] =
      await Promise.all([
        fetchActiveSingleLessonProducts(),
        fetchBookableSlots(),
      ]);

    if (productError) {
      Alert.alert(
        "Product load failed",
        `${productError.message}\n\nCheck lesson_products rows and RLS SELECT policy.`,
      );
    } else {
      setLessonProducts(productData);
    }

    if (slotError) {
      Alert.alert(
        "Slot load failed",
        `${slotError.message}\n\nCheck availability_slots rows and RLS SELECT policy.`,
      );
    } else {
      setAvailableSlots(slotData);
    }
  }, []);

  const refreshAllSafely = useCallback(async () => {
    if (refreshInFlightRef.current) return;
    refreshInFlightRef.current = true;
    try {
      await Promise.all([loadPendingBookings(), loadSlotsAndProducts()]);
    } finally {
      refreshInFlightRef.current = false;
    }
  }, [loadPendingBookings, loadSlotsAndProducts]);

  const onManualRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refreshAllSafely();
    } finally {
      setRefreshing(false);
    }
  }, [refreshAllSafely]);

  const handleCancelBooking = useCallback(
    async (bookingId: string) => {
      try {
        await cancelBooking(bookingId);
        await refreshAllSafely();
      } catch (e: any) {
        Alert.alert("Cancel failed", e?.message ?? String(e));
      }
    },
    [refreshAllSafely],
  );

  const confirmCancelBooking = useCallback(
    (bookingId: string) => {
      Alert.alert(
        "Cancel booking?",
        `Paid bookings are refunded only if cancelled ${CANCELLATION_REFUND_CUTOFF_HOURS}+ hours before lesson start.`,
        [
          { text: "No" },
          {
            text: "Yes, cancel",
            style: "destructive",
            onPress: async () => {
              await handleCancelBooking(bookingId);
            },
          },
        ],
      );
    },
    [handleCancelBooking],
  );

  const onCreateBooking = useCallback(async () => {
    if (!selectedSlot || !selectedLessonProduct || creatingBooking) return;
    if (selectedSlot.durationMinutes < selectedDuration) {
      Alert.alert("Time unavailable", "Please pick a valid start time for the selected lesson length.");
      return;
    }

    setCreatingBooking(true);
    try {
      await createPendingBooking(selectedSlot.id, selectedLessonProduct.id);
      setSelectedSlotId(null);
      setTimeDropdownOpen(false);
      await refreshAllSafely();
      Alert.alert("Booking created", "Your booking is pending payment.");
    } catch (e: any) {
      Alert.alert("Booking failed", e?.message ?? String(e));
    } finally {
      setCreatingBooking(false);
    }
  }, [creatingBooking, refreshAllSafely, selectedDuration, selectedLessonProduct, selectedSlot]);

  const payForBooking = useCallback(
    async (bookingId: string) => {
      setPayingBookingId(bookingId);
      try {
        await openCheckoutForBooking(bookingId);
      } catch (e: any) {
        Alert.alert("Payment setup failed", e?.message ?? String(e));
      } finally {
        setPayingBookingId(null);
        await refreshAllSafely();
      }
    },
    [refreshAllSafely],
  );

  useFocusEffect(
    useCallback(() => {
      void refreshAllSafely();
    }, [refreshAllSafely]),
  );

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state: AppStateStatus) => {
      if (state === "active") {
        void refreshAllSafely();
      }
    });

    return () => sub.remove();
  }, [refreshAllSafely]);

  useEffect(() => {
    if (productByDuration[selectedDuration]) return;
    if (productByDuration[30]) {
      setSelectedDuration(30);
      return;
    }
    if (productByDuration[60]) {
      setSelectedDuration(60);
    }
  }, [productByDuration, selectedDuration]);

  useEffect(() => {
    if (isBeforeDateKey(selectedDateKey, effectiveMinBookingDateKey)) {
      setSelectedDateKey(effectiveMinBookingDateKey);
    }
  }, [selectedDateKey, effectiveMinBookingDateKey]);

  useEffect(() => {
    if (!isUsingFallbackDateRange) return;
    if (selectedDateKey !== MIN_BOOKING_DATE_KEY) return;
    if (availableDateKeys.length === 0) return;
    setSelectedDateKey(availableDateKeys[0]);
  }, [isUsingFallbackDateRange, selectedDateKey, availableDateKeys]);

  useEffect(() => {
    if (!selectedDateKey) return;
    setVisibleMonth((current) => {
      const selectedMonth = dateKeyToMonth(selectedDateKey);
      return monthToKey(current) === monthToKey(selectedMonth) ? current : selectedMonth;
    });
  }, [selectedDateKey]);

  useEffect(() => {
    if (selectedSlotId && !timeOptionsForDate.some((slot) => slot.id === selectedSlotId)) {
      setSelectedSlotId(null);
    }
  }, [selectedSlotId, timeOptionsForDate]);

  useEffect(() => {
    setSelectedSlotId(null);
  }, [selectedDuration]);

  useEffect(() => {
    setTimeDropdownOpen(false);
  }, [selectedDuration]);

  const selectedDateLabel = formatMountainDateLabel(selectedDateKey);
  const minBookingMonth = dateKeyToMonth(effectiveMinBookingDateKey);
  const canGoPrevMonth = compareDateKeys(monthToKey(visibleMonth), monthToKey(minBookingMonth)) > 0;
  const selectedPriceLabel =
    selectedLessonProduct?.price_cents != null ? formatMoney(selectedLessonProduct.price_cents) : null;
  const canCreateBooking = !!selectedSlot && !!selectedLessonProduct && !creatingBooking;

  const goToPreviousMonth = useCallback(() => {
    if (!canGoPrevMonth) return;
    setVisibleMonth((current) => addMonths(current, -1));
  }, [canGoPrevMonth]);

  const goToNextMonth = useCallback(() => {
    setVisibleMonth((current) => addMonths(current, 1));
  }, []);

  return {
    pendingBookings,
    productByDuration,
    selectedDuration,
    selectedDateKey,
    selectedSlotId,
    visibleMonth,
    timeDropdownOpen,
    payingBookingId,
    creatingBooking,
    refreshing,
    isUsingFallbackDateRange,
    availableDateKeySet,
    timeOptionsForDate,
    selectedSlot,
    calendarCells,
    selectedDateLabel,
    canGoPrevMonth,
    selectedPriceLabel,
    canCreateBooking,
    effectiveMinBookingDateKey,
    todayDateKey: todayDateKeyRef.current,
    selectedLessonProduct,
    setSelectedDuration,
    setSelectedDateKey,
    setSelectedSlotId,
    setTimeDropdownOpen,
    onCreateBooking,
    payForBooking,
    confirmCancelBooking,
    onManualRefresh,
    formatMoney,
    formatWhen,
    goToPreviousMonth,
    goToNextMonth,
  };
}
