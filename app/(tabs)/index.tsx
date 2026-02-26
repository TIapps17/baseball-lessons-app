import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  AppStateStatus,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  cancelBooking,
  createPendingBooking,
  openCheckoutForBooking,
} from "../../lib/stripe";
import {
  CANCELLATION_POLICY_TEXT,
  CANCELLATION_REFUND_CUTOFF_HOURS,
  RESCHEDULE_POLICY_TEXT,
} from "../../lib/policies";
import { publicSupabase, supabase } from "../../lib/supabase";

type PendingBookingRow = {
  id: string;
  user_id: string;
  status: string | null;
  payment_status: string | null;
  created_at: string;
  stripe_checkout_session_id: string | null;
  slot: { start_time: string; end_time: string } | { start_time: string; end_time: string }[] | null;
  product: { title: string | null; price_cents: number | null } | { title: string | null; price_cents: number | null }[] | null;
};

type PendingBooking = {
  id: string;
  user_id: string;
  status: string | null;
  payment_status: string | null;
  created_at: string;
  stripe_checkout_session_id: string | null;
  slot: { start_time: string; end_time: string } | null;
  product: { title: string | null; price_cents: number | null } | null;
};

type Product = {
  id: string;
  title: string | null;
  price_cents: number | null;
  duration_minutes?: number | null;
  product_kind?: string | null;
  active?: boolean | null;
};

type BookableSlot = {
  id: string;
  start_time: string;
  end_time: string;
  is_bookable: boolean;
};

type DurationMinutes = 30 | 60;

type SlotView = BookableSlot & {
  dateKey: string;
  startMinutes: number;
  durationMinutes: number;
  displayTime: string;
};

type CalendarCell = {
  key: string;
  dateKey: string | null;
  day: number | null;
};

type MonthCursor = {
  year: number;
  month: number;
};

const MOUNTAIN_TIME_ZONE = "America/Denver";
const BUSINESS_START_MINUTES = 8 * 60; // 8:00 AM
const BUSINESS_END_MINUTES = 17 * 60; // 5:00 PM
const MIN_BOOKING_DATE_KEY = "2026-02-01";
const MIN_BOOKING_DATE_LABEL = "February 1, 2026";
const MIN_BOOKING_START_ISO = `${MIN_BOOKING_DATE_KEY}T00:00:00-07:00`;
const SLOT_PAGE_SIZE = 1000;
const MAX_SLOT_ROWS = 10000;

const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

const MOUNTAIN_DATE_TIME_PARTS_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: MOUNTAIN_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const MOUNTAIN_TIME_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: MOUNTAIN_TIME_ZONE,
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

const MOUNTAIN_DATE_LABEL_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: MOUNTAIN_TIME_ZONE,
  weekday: "short",
  month: "short",
  day: "numeric",
});

const MOUNTAIN_MONTH_LABEL_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: MOUNTAIN_TIME_ZONE,
  month: "long",
  year: "numeric",
});

const MOUNTAIN_WEEKDAY_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: MOUNTAIN_TIME_ZONE,
  weekday: "short",
});

const LESSON_DATE_TIME_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: MOUNTAIN_TIME_ZONE,
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

function padTwo(value: number) {
  return String(value).padStart(2, "0");
}

function buildDateKey(year: number, month: number, day: number) {
  return `${year}-${padTwo(month)}-${padTwo(day)}`;
}

function parseDateKey(dateKey: string) {
  const [year, month, day] = dateKey.split("-").map((part) => Number(part));
  return { year, month, day };
}

function getMountainDateTimeParts(date: Date) {
  let year = 0;
  let month = 0;
  let day = 0;
  let hour = 0;
  let minute = 0;

  for (const part of MOUNTAIN_DATE_TIME_PARTS_FORMATTER.formatToParts(date)) {
    if (part.type === "year") year = Number(part.value);
    if (part.type === "month") month = Number(part.value);
    if (part.type === "day") day = Number(part.value);
    if (part.type === "hour") hour = Number(part.value);
    if (part.type === "minute") minute = Number(part.value);
  }

  return { year, month, day, hour, minute };
}

function getMountainDateKeyFromIso(iso: string) {
  const parts = getMountainDateTimeParts(new Date(iso));
  return buildDateKey(parts.year, parts.month, parts.day);
}

function getMountainStartMinutesFromIso(iso: string) {
  const parts = getMountainDateTimeParts(new Date(iso));
  return parts.hour * 60 + parts.minute;
}

function formatMountainTime(iso: string) {
  return MOUNTAIN_TIME_FORMATTER.format(new Date(iso));
}

function formatMountainDateLabel(dateKey: string) {
  const { year, month, day } = parseDateKey(dateKey);
  const date = new Date(Date.UTC(year, month - 1, day, 12));
  return MOUNTAIN_DATE_LABEL_FORMATTER.format(date);
}

function formatMountainMonthLabel(cursor: MonthCursor) {
  const date = new Date(Date.UTC(cursor.year, cursor.month - 1, 1, 12));
  return MOUNTAIN_MONTH_LABEL_FORMATTER.format(date);
}

function getMountainWeekdayIndex(year: number, month: number, day: number) {
  const weekday = MOUNTAIN_WEEKDAY_FORMATTER.format(
    new Date(Date.UTC(year, month - 1, day, 12)),
  );
  return WEEKDAY_INDEX[weekday] ?? 0;
}

function getDaysInMonth(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function addMonths(cursor: MonthCursor, delta: number): MonthCursor {
  const moved = new Date(Date.UTC(cursor.year, cursor.month - 1 + delta, 1, 12));
  return { year: moved.getUTCFullYear(), month: moved.getUTCMonth() + 1 };
}

function monthToKey(cursor: MonthCursor) {
  return `${cursor.year}-${padTwo(cursor.month)}`;
}

function dateKeyToMonth(dateKey: string): MonthCursor {
  const { year, month } = parseDateKey(dateKey);
  return { year, month };
}

function getTodayMountainDateKey() {
  const now = getMountainDateTimeParts(new Date());
  return buildDateKey(now.year, now.month, now.day);
}

function compareDateKeys(a: string, b: string) {
  return a.localeCompare(b);
}

function isBeforeDateKey(a: string, b: string) {
  return compareDateKeys(a, b) < 0;
}

function formatMoney(cents: number) {
  return `$${(cents / 100).toFixed(2)}`;
}

function formatWhen(iso: string) {
  return LESSON_DATE_TIME_FORMATTER.format(new Date(iso));
}

function normalizeBooking(row: PendingBookingRow): PendingBooking {
  const slot = Array.isArray(row.slot) ? row.slot[0] ?? null : row.slot ?? null;
  const product = Array.isArray(row.product) ? row.product[0] ?? null : row.product ?? null;
  return {
    ...row,
    slot,
    product,
  };
}

function inferProductDurationMinutes(title: string | null): DurationMinutes | null {
  const normalized = (title ?? "").toLowerCase();
  if (/\b60\b/.test(normalized) || /1\s*hour/.test(normalized) || /one\s*hour/.test(normalized)) {
    return 60;
  }
  if (/\b30\b/.test(normalized) || /half\s*hour/.test(normalized)) {
    return 30;
  }
  return null;
}

function toDurationMinutes(value: number | null | undefined): DurationMinutes | null {
  if (value === 30 || value === 60) return value;
  return null;
}

function splitIntoWeeks(cells: CalendarCell[]) {
  const weeks: CalendarCell[][] = [];
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7));
  }
  return weeks;
}

function getSlotDurationMinutes(slot: BookableSlot) {
  const startMs = new Date(slot.start_time).getTime();
  const endMs = new Date(slot.end_time).getTime();
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return 30;
  }
  return Math.round((endMs - startMs) / 60000);
}

export default function BookScreen() {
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

  const refreshInFlightRef = useRef(false);
  const todayDateKeyRef = useRef(getTodayMountainDateKey());

  const productByDuration = useMemo(() => {
    const byDuration: Record<DurationMinutes, Product | null> = {
      30: null,
      60: null,
    };

    for (const product of lessonProducts) {
      const inferred = toDurationMinutes(product.duration_minutes)
        ?? inferProductDurationMinutes(product.title);
      if (inferred && !byDuration[inferred]) {
        byDuration[inferred] = product;
      }
    }

    return byDuration;
  }, [lessonProducts]);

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

  const slotsMeetingDuration = useMemo(
    () => slotViews.filter((slot) => slot.durationMinutes >= selectedDuration),
    [slotViews, selectedDuration],
  );

  const slotsForSelectedDuration = useMemo(
    () => slotsMeetingDuration,
    [slotsMeetingDuration],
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
    const { data: userData } = await supabase.auth.getUser();
    const userId = userData.user?.id;

    if (!userId) {
      setPendingBookings([]);
      return;
    }

    const { data, error } = await supabase
      .from("bookings")
      .select(`
        id,
        user_id,
        status,
        payment_status,
        created_at,
        stripe_checkout_session_id,
        slot:availability_slots ( start_time, end_time ),
        product:lesson_products ( title, price_cents )
      `)
      .eq("user_id", userId)
      .neq("payment_status", "paid")
      .neq("payment_status", "refunded")
      .neq("status", "cancelled")
      .order("created_at", { ascending: false })
      .limit(20);

    if (error) {
      Alert.alert("Load failed", error.message);
      return;
    }

    const normalized = ((data ?? []) as PendingBookingRow[]).map(normalizeBooking);
    setPendingBookings(normalized);
  }, []);

  const loadSlotsAndProducts = useCallback(async () => {
    const { data: userData } = await supabase.auth.getUser();
    const userId = userData.user?.id;
    if (!userId) {
      setLessonProducts([]);
      setAvailableSlots([]);
      return;
    }

    const loadBookableSlots = async () => {
      const all: BookableSlot[] = [];
      let from = 0;

      while (from < MAX_SLOT_ROWS) {
        const to = from + SLOT_PAGE_SIZE - 1;
        const { data, error } = await publicSupabase
          .from("availability_slots")
          .select("id,start_time,end_time,is_bookable")
          .eq("is_bookable", true)
          .gte("start_time", MIN_BOOKING_START_ISO)
          .order("start_time", { ascending: true })
          .range(from, to);

        if (error) return { data: null as BookableSlot[] | null, error };

        const page = (data ?? []) as BookableSlot[];
        all.push(...page);

        if (page.length < SLOT_PAGE_SIZE) {
          break;
        }

        from += SLOT_PAGE_SIZE;
      }

      return { data: all, error: null };
    };

    const [{ data: productData, error: productError }, { data: slotData, error: slotError }] =
      await Promise.all([
        publicSupabase
          .from("lesson_products")
          .select("id,title,price_cents,duration_minutes,product_kind,active")
          .eq("active", true)
          .eq("product_kind", "single")
          .order("price_cents", { ascending: true }),
        loadBookableSlots(),
      ]);

    if (productError) {
      Alert.alert(
        "Product load failed",
        `${productError.message}\n\nCheck lesson_products rows and RLS SELECT policy.`,
      );
    } else {
      setLessonProducts((productData ?? []) as Product[]);
    }

    if (slotError) {
      Alert.alert(
        "Slot load failed",
        `${slotError.message}\n\nCheck availability_slots rows and RLS SELECT policy.`,
      );
    } else {
      setAvailableSlots((slotData ?? []) as BookableSlot[]);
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

  async function handleCancelBooking(bookingId: string) {
    try {
      await cancelBooking(bookingId);
      await refreshAllSafely();
    } catch (e: any) {
      Alert.alert("Cancel failed", e?.message ?? String(e));
    }
  }

  function confirmCancelBooking(bookingId: string) {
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
  }

  async function onCreateBooking() {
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
  }

  async function payForBooking(bookingId: string) {
    setPayingBookingId(bookingId);
    try {
      await openCheckoutForBooking(bookingId);
    } catch (e: any) {
      Alert.alert("Payment setup failed", e?.message ?? String(e));
    } finally {
      setPayingBookingId(null);
      await refreshAllSafely();
    }
  }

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

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.h1}>Book & Pay</Text>
      <View style={styles.policyCard}>
        <Text style={styles.policyTitle}>Booking Policy</Text>
        <Text style={styles.policyText}>{CANCELLATION_POLICY_TEXT}</Text>
        <Text style={styles.policyText}>{RESCHEDULE_POLICY_TEXT}</Text>
      </View>

      <Text style={styles.sectionTitle}>Lesson Length</Text>
      <View style={styles.durationRow}>
        {([30, 60] as DurationMinutes[]).map((duration) => {
          const product = productByDuration[duration];
          const selected = selectedDuration === duration;
          const unavailable = !product;
          const price =
            product?.price_cents != null ? formatMoney(product.price_cents) : "Not configured";

          return (
            <Pressable
              key={duration}
              onPress={() => setSelectedDuration(duration)}
              disabled={unavailable}
              style={[
                styles.durationCard,
                selected ? styles.selectionCardSelected : null,
                unavailable ? styles.disabledCard : null,
              ]}
            >
              <Text style={[styles.cardTitle, selected ? styles.selectionTextSelected : null]}>
                {duration} min
              </Text>
              <Text style={selected ? styles.selectionTextSelected : undefined}>{price}</Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.sectionTitle}>Pick Date</Text>
      {isUsingFallbackDateRange ? (
        <Text style={styles.smallLabel}>
          No slots exist on or after {MIN_BOOKING_DATE_LABEL} yet. Showing the next available dates.
        </Text>
      ) : null}
      <View style={styles.calendarCard}>
        <View style={styles.calendarMonthHeader}>
          <Pressable
            onPress={() => {
              if (!canGoPrevMonth) return;
              setVisibleMonth((current) => addMonths(current, -1));
            }}
            disabled={!canGoPrevMonth}
            style={[styles.monthNavBtn, !canGoPrevMonth ? styles.disabledBtn : null]}
          >
            <Text style={styles.monthNavText}>Prev</Text>
          </Pressable>
          <Text style={styles.monthLabel}>{formatMountainMonthLabel(visibleMonth)}</Text>
          <Pressable
            onPress={() => setVisibleMonth((current) => addMonths(current, 1))}
            style={styles.monthNavBtn}
          >
            <Text style={styles.monthNavText}>Next</Text>
          </Pressable>
        </View>

        <View style={styles.weekdayHeaderRow}>
          {WEEKDAY_LABELS.map((weekday) => (
            <Text key={weekday} style={styles.weekdayHeaderText}>
              {weekday}
            </Text>
          ))}
        </View>

        {calendarCells.map((week, index) => (
          <View key={`week-${index}`} style={styles.calendarWeekRow}>
            {week.map((cell) => {
              const dateKey = cell.dateKey;
              if (!dateKey || cell.day === null) {
                return <View key={cell.key} style={styles.dayCellPlaceholder} />;
              }

              const canSelectDate = compareDateKeys(dateKey, effectiveMinBookingDateKey) >= 0;
              const isAvailable = availableDateKeySet.has(dateKey);
              const isSelected = selectedDateKey === dateKey;
              const isToday = todayDateKeyRef.current === dateKey;

              return (
                <Pressable
                  key={cell.key}
                  onPress={() => {
                    if (!canSelectDate) return;
                    setSelectedDateKey(dateKey);
                    setSelectedSlotId(null);
                    setTimeDropdownOpen(true);
                  }}
                  disabled={!canSelectDate}
                  style={[
                    styles.dayCell,
                    canSelectDate
                      ? isAvailable
                        ? styles.dayCellAvailable
                        : styles.dayCellNoTimes
                      : styles.dayCellUnavailable,
                    isSelected ? styles.dayCellSelected : null,
                  ]}
                >
                  <Text
                    style={[
                      styles.dayCellText,
                      canSelectDate ? null : styles.dayCellTextUnavailable,
                      isSelected ? styles.dayCellTextSelected : null,
                      isToday ? styles.dayCellTextToday : null,
                    ]}
                  >
                    {cell.day}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>

      <Text style={styles.sectionTitle}>Pick Time</Text>
      <Text style={styles.smallLabel}>{selectedDateLabel}</Text>

      <Pressable
        onPress={() => setTimeDropdownOpen((open) => !open)}
        style={[styles.dropdownTrigger]}
      >
        <Text style={styles.dropdownTriggerText}>
          {selectedSlot
            ? `${selectedSlot.displayTime}`
            : timeOptionsForDate.length === 0
              ? "No times available"
              : "Select a start time"}
        </Text>
      </Pressable>

      {timeDropdownOpen ? (
        <View style={styles.dropdownMenu}>
          {timeOptionsForDate.length > 0 ? (
            <ScrollView nestedScrollEnabled style={styles.dropdownScroll}>
              {timeOptionsForDate.map((slot) => {
                const selected = selectedSlotId === slot.id;
                return (
                  <Pressable
                    key={slot.id}
                    onPress={() => {
                      setSelectedSlotId(slot.id);
                      setTimeDropdownOpen(false);
                    }}
                    style={[styles.dropdownOption, selected ? styles.dropdownOptionSelected : null]}
                  >
                    <Text style={selected ? styles.selectionTextSelected : undefined}>
                      {slot.displayTime}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : (
            <View style={styles.noTimesContainer}>
              <Text style={styles.smallLabel}>No open times for this date.</Text>
            </View>
          )}
        </View>
      ) : null}

      <Pressable
        onPress={onCreateBooking}
        disabled={!selectedSlot || !selectedLessonProduct || creatingBooking}
        style={[
          styles.payBtn,
          !selectedSlot || !selectedLessonProduct || creatingBooking ? styles.disabledBtn : null,
        ]}
      >
        {creatingBooking ? (
          <ActivityIndicator color="white" />
        ) : (
          <Text style={styles.btnText}>Create Pending Booking</Text>
        )}
      </Pressable>

      <Text style={styles.sectionTitle}>Pending Payments</Text>
      {pendingBookings.length === 0 ? (
        <Text>No pending payments.</Text>
      ) : (
        <View style={styles.list}>
          {pendingBookings.map((booking) => {
            const title = booking.product?.title ?? "Lesson";
            const price =
              booking.product?.price_cents != null ? formatMoney(booking.product.price_cents) : "";
            const when = booking.slot?.start_time
              ? formatWhen(booking.slot.start_time)
              : "Time unavailable";
            const paying = payingBookingId === booking.id;

            return (
              <View key={booking.id} style={styles.card}>
                <Text style={styles.cardTitle}>
                  {title} {price ? `- ${price}` : ""}
                </Text>
                <Text>{when}</Text>

                <Pressable
                  onPress={() => payForBooking(booking.id)}
                  disabled={paying}
                  style={[styles.payBtn, paying ? styles.disabledBtn : null]}
                >
                  {paying ? (
                    <ActivityIndicator color="white" />
                  ) : (
                    <Text style={styles.btnText}>Pay with Card</Text>
                  )}
                </Pressable>

                <Pressable onPress={() => confirmCancelBooking(booking.id)} style={styles.cancelBtn}>
                  <Text style={styles.btnText}>Cancel</Text>
                </Pressable>
              </View>
            );
          })}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 10 },
  h1: { fontSize: 24, fontWeight: "700" },
  policyCard: {
    borderWidth: 1,
    borderColor: "#0B3D91",
    borderRadius: 12,
    padding: 10,
    backgroundColor: "#F4F8FF",
    gap: 4,
  },
  policyTitle: { fontSize: 14, fontWeight: "700", color: "#0B3D91" },
  policyText: { color: "#1A1A1A" },
  sectionTitle: { fontSize: 18, fontWeight: "700", marginTop: 8 },
  smallLabel: { color: "#444" },
  list: { gap: 10 },
  card: { borderWidth: 1, borderRadius: 12, padding: 12 },
  cardTitle: { fontSize: 16, fontWeight: "600" },

  durationRow: { flexDirection: "row", gap: 10 },
  durationCard: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#0B3D91",
    borderRadius: 12,
    padding: 12,
    alignItems: "center",
  },

  calendarCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  calendarMonthHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  monthLabel: { fontSize: 16, fontWeight: "700" },
  monthNavBtn: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  monthNavText: { fontWeight: "600" },
  weekdayHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 4,
  },
  weekdayHeaderText: {
    flex: 1,
    textAlign: "center",
    fontSize: 12,
    fontWeight: "700",
    color: "#555",
  },
  calendarWeekRow: { flexDirection: "row", justifyContent: "space-between" },
  dayCell: {
    flex: 1,
    height: 40,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#0B3D91",
    margin: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  dayCellPlaceholder: {
    flex: 1,
    height: 40,
    margin: 2,
  },
  dayCellAvailable: { backgroundColor: "#EAF0FB" },
  dayCellNoTimes: { backgroundColor: "#F7FAFF" },
  dayCellUnavailable: { backgroundColor: "#F3F3F3" },
  dayCellSelected: { backgroundColor: "#0B3D91" },
  dayCellText: { fontWeight: "600", color: "#111" },
  dayCellTextUnavailable: { color: "#AAA" },
  dayCellTextSelected: { color: "white", fontWeight: "700" },
  dayCellTextToday: { textDecorationLine: "underline" },

  dropdownTrigger: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
  },
  dropdownTriggerText: { fontWeight: "600" },
  dropdownMenu: {
    borderWidth: 1,
    borderRadius: 10,
    overflow: "hidden",
  },
  dropdownScroll: { maxHeight: 220 },
  dropdownOption: {
    padding: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: "#DDD",
  },
  dropdownOptionSelected: {
    backgroundColor: "#0B3D91",
  },
  noTimesContainer: {
    padding: 12,
  },

  selectionCardSelected: { backgroundColor: "#0B3D91", borderColor: "#0B3D91" },
  selectionTextSelected: { color: "white", fontWeight: "700" },
  disabledCard: { opacity: 0.45 },

  payBtn: {
    backgroundColor: "#0B3D91",
    padding: 10,
    borderRadius: 10,
    marginTop: 10,
    alignItems: "center",
  },
  cancelBtn: {
    backgroundColor: "#B00020",
    padding: 10,
    borderRadius: 10,
    marginTop: 8,
    alignItems: "center",
  },
  disabledBtn: { opacity: 0.7 },
  btnText: { color: "white", fontWeight: "700" },
});
