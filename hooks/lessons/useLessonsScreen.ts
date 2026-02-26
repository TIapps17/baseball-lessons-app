import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert } from "react-native";
import {
  CANCELLATION_REFUND_CUTOFF_HOURS,
  RESCHEDULE_CUTOFF_HOURS,
} from "../../lib/policies";
import { cancelBooking, rescheduleBooking } from "../../lib/stripe";
import {
  fetchFutureBookableSlots,
  fetchPaidLessons,
  getCurrentUserIdForLessons,
} from "../../services/lessons/lessonsService";
import { WEEKDAY_LABELS } from "../../utils/lessons/constants";
import {
  addMonths,
  buildDateKey,
  dateKeyToMonth,
  formatMountainDateLabel,
  formatMountainMonthLabel,
  formatTime,
  formatWhen,
  getDaysInMonth,
  getHoursUntilStart,
  getMountainDateKeyFromIso,
  getMountainDateTimeParts,
  getWeekdayIndex,
  monthToKey,
} from "../../utils/lessons/formatters";
import { splitIntoWeeks } from "../../utils/lessons/helpers";
import type { CalendarCell, LessonRow, MonthCursor, Slot } from "../../utils/lessons/types";

type LessonsLoadingState = {
  list: boolean;
  slots: boolean;
  action: boolean;
};

type LessonsActions = {
  openManage: (item: LessonRow) => void;
  closeManage: () => void;
  refresh: () => Promise<void>;
  onPressRescheduleButton: () => void;
  onSelectDate: (dateKey: string) => void;
  onToggleTimeDropdown: () => void;
  onSelectSlot: (slot: Slot) => Promise<void>;
  onConfirmCancelLesson: () => Promise<void>;
  goPrevMonth: () => void;
  goNextMonth: () => void;
};

export type LessonsScreenState = {
  data: {
    lessons: LessonRow[];
    manageOpen: boolean;
    managing: LessonRow | null;
    lessonStarted: boolean;
    refundEligible: boolean;
    canRescheduleCurrentLesson: boolean;
    availableSlots: Slot[];
    selectedNewSlotId: string | null;
    selectedNewSlot: Slot | null;
    reschedulePanelOpen: boolean;
    rescheduleDateKey: string | null;
    timeDropdownOpen: boolean;
    visibleMonth: MonthCursor;
    canGoPrevMonth: boolean;
    canGoNextMonth: boolean;
    calendarWeeks: CalendarCell[][];
    availableDateKeySet: Set<string>;
    timeOptionsForDate: Slot[];
  };
  loading: LessonsLoadingState;
  error: string | null;
  refresh: () => Promise<void>;
  actions: LessonsActions;
  labels: {
    weekdays: readonly string[];
    rescheduleCutoffHours: number;
  };
  formatters: {
    formatWhen: (iso: string) => string;
    formatTime: (iso: string) => string;
    formatMountainMonthLabel: (cursor: MonthCursor) => string;
    formatMountainDateLabel: (dateKey: string) => string;
  };
};

export function useLessonsScreen(): LessonsScreenState {
  const [lessons, setLessons] = useState<LessonRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [manageOpen, setManageOpen] = useState(false);
  const [managing, setManaging] = useState<LessonRow | null>(null);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [availableSlots, setAvailableSlots] = useState<Slot[]>([]);
  const [selectedNewSlotId, setSelectedNewSlotId] = useState<string | null>(null);
  const [reschedulePanelOpen, setReschedulePanelOpen] = useState(false);
  const [rescheduleDateKey, setRescheduleDateKey] = useState<string | null>(null);
  const [timeDropdownOpen, setTimeDropdownOpen] = useState(false);
  const [visibleMonth, setVisibleMonth] = useState<MonthCursor>(() => {
    const now = getMountainDateTimeParts(new Date());
    return { year: now.year, month: now.month };
  });
  const [actionLoading, setActionLoading] = useState(false);

  const managingHoursUntilStart = useMemo(() => {
    if (!managing?.slot?.start_time) return null;
    return getHoursUntilStart(managing.slot.start_time);
  }, [managing?.slot?.start_time]);

  const lessonStarted = managingHoursUntilStart != null && managingHoursUntilStart <= 0;
  const refundEligible =
    managingHoursUntilStart != null && managingHoursUntilStart >= CANCELLATION_REFUND_CUTOFF_HOURS;
  const canRescheduleCurrentLesson =
    managingHoursUntilStart != null && managingHoursUntilStart >= RESCHEDULE_CUTOFF_HOURS;

  const sortedAvailableSlots = useMemo(() => {
    return [...availableSlots].sort(
      (a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime(),
    );
  }, [availableSlots]);

  const availableDateKeys = useMemo(() => {
    return Array.from(
      new Set(sortedAvailableSlots.map((slot) => getMountainDateKeyFromIso(slot.start_time))),
    ).sort();
  }, [sortedAvailableSlots]);

  const availableDateKeySet = useMemo(() => new Set(availableDateKeys), [availableDateKeys]);

  const selectedNewSlot = useMemo(() => {
    if (!selectedNewSlotId) return null;
    return sortedAvailableSlots.find((slot) => slot.id === selectedNewSlotId) ?? null;
  }, [sortedAvailableSlots, selectedNewSlotId]);

  const timeOptionsForDate = useMemo(() => {
    if (!rescheduleDateKey) return [];
    return sortedAvailableSlots.filter(
      (slot) => getMountainDateKeyFromIso(slot.start_time) === rescheduleDateKey,
    );
  }, [sortedAvailableSlots, rescheduleDateKey]);

  const minMonth = useMemo(() => {
    if (availableDateKeys.length === 0) return visibleMonth;
    return dateKeyToMonth(availableDateKeys[0]);
  }, [availableDateKeys, visibleMonth]);

  const maxMonth = useMemo(() => {
    if (availableDateKeys.length === 0) return visibleMonth;
    return dateKeyToMonth(availableDateKeys[availableDateKeys.length - 1]);
  }, [availableDateKeys, visibleMonth]);

  const canGoPrevMonth = monthToKey(visibleMonth) > monthToKey(minMonth);
  const canGoNextMonth = monthToKey(visibleMonth) < monthToKey(maxMonth);

  const calendarWeeks = useMemo(() => {
    const firstWeekday = getWeekdayIndex(visibleMonth.year, visibleMonth.month, 1);
    const daysInMonth = getDaysInMonth(visibleMonth.year, visibleMonth.month);
    const cells: CalendarCell[] = [];

    for (let i = 0; i < firstWeekday; i += 1) {
      cells.push({ key: `pad-start-${i}`, dateKey: null, day: null });
    }

    for (let day = 1; day <= daysInMonth; day += 1) {
      const dateKey = buildDateKey(visibleMonth.year, visibleMonth.month, day);
      cells.push({ key: dateKey, dateKey, day });
    }

    while (cells.length % 7 !== 0) {
      cells.push({ key: `pad-end-${cells.length}`, dateKey: null, day: null });
    }

    return splitIntoWeeks(cells);
  }, [visibleMonth]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const userId = await getCurrentUserIdForLessons();
      if (!userId) {
        setLessons([]);
        return;
      }

      const loadedLessons = await fetchPaidLessons(userId);
      setLessons(loadedLessons);
    } catch (e: any) {
      const message = e?.message ?? String(e);
      setError(message);
      Alert.alert("Load failed", message);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadFutureSlots = useCallback(async () => {
    setSlotsLoading(true);
    try {
      const slots = await fetchFutureBookableSlots(managing?.slot_id);
      setAvailableSlots(slots);
    } catch (e: any) {
      Alert.alert("Slots failed", e?.message ?? String(e));
    } finally {
      setSlotsLoading(false);
    }
  }, [managing?.slot_id]);

  const closeManage = useCallback(() => {
    setManageOpen(false);
    setManaging(null);
    setSelectedNewSlotId(null);
    setReschedulePanelOpen(false);
    setRescheduleDateKey(null);
    setTimeDropdownOpen(false);
    setAvailableSlots([]);
  }, []);

  const openManage = useCallback((item: LessonRow) => {
    setManaging(item);
    setManageOpen(true);
    setSelectedNewSlotId(null);
    setReschedulePanelOpen(false);
    setRescheduleDateKey(null);
    setTimeDropdownOpen(false);
  }, []);

  const onConfirmCancelLesson = useCallback(async () => {
    if (!managing || actionLoading) return;

    if (lessonStarted) {
      Alert.alert(
        "Cancel unavailable",
        "This lesson has already started and can no longer be cancelled.",
      );
      return;
    }

    const message = refundEligible
      ? "This will cancel your lesson and issue a full refund."
      : `This will cancel your lesson. Because it is inside ${CANCELLATION_REFUND_CUTOFF_HOURS} hours, no refund will be issued.`;

    Alert.alert("Cancel lesson?", message, [
      { text: "No" },
      {
        text: "Yes, cancel",
        style: "destructive",
        onPress: async () => {
          try {
            setActionLoading(true);
            await cancelBooking(managing.id);
            await refresh();
            closeManage();
          } catch (e: any) {
            Alert.alert("Cancel failed", e?.message ?? String(e));
          } finally {
            setActionLoading(false);
          }
        },
      },
    ]);
  }, [actionLoading, closeManage, lessonStarted, managing, refundEligible, refresh]);

  const performRescheduleLesson = useCallback(
    async (newSlotId: string) => {
      if (!managing || !newSlotId || actionLoading) return;
      if (lessonStarted) {
        Alert.alert(
          "Reschedule unavailable",
          "This lesson has already started and can no longer be rescheduled.",
        );
        return;
      }
      if (!canRescheduleCurrentLesson) {
        Alert.alert(
          "Reschedule unavailable",
          `Rescheduling closes ${RESCHEDULE_CUTOFF_HOURS} hours before lesson start.`,
        );
        return;
      }

      try {
        setActionLoading(true);
        await rescheduleBooking(managing.id, newSlotId);
        await refresh();
        closeManage();
      } catch (e: any) {
        Alert.alert("Reschedule failed", e?.message ?? String(e));
      } finally {
        setActionLoading(false);
      }
    },
    [actionLoading, canRescheduleCurrentLesson, closeManage, lessonStarted, managing, refresh],
  );

  const onPressRescheduleButton = useCallback(() => {
    if (!managing || actionLoading) return;

    if (lessonStarted) {
      Alert.alert(
        "Reschedule unavailable",
        "This lesson has already started and can no longer be rescheduled.",
      );
      return;
    }

    if (!canRescheduleCurrentLesson) {
      Alert.alert(
        "Reschedule unavailable",
        `Rescheduling closes ${RESCHEDULE_CUTOFF_HOURS} hours before lesson start.`,
      );
      return;
    }

    setReschedulePanelOpen((open) => {
      const next = !open;
      if (!next) {
        setTimeDropdownOpen(false);
      }
      return next;
    });
  }, [actionLoading, canRescheduleCurrentLesson, lessonStarted, managing]);

  const onSelectSlot = useCallback(
    async (slot: Slot) => {
      setSelectedNewSlotId(slot.id);
      setTimeDropdownOpen(false);

      Alert.alert(
        "Confirm Reschedule",
        `Move lesson to ${formatWhen(slot.start_time)}?`,
        [
          { text: "No" },
          {
            text: "Yes, reschedule",
            onPress: async () => {
              await performRescheduleLesson(slot.id);
            },
          },
        ],
      );
    },
    [performRescheduleLesson],
  );

  const onSelectDate = useCallback((dateKey: string) => {
    setRescheduleDateKey(dateKey);
    setSelectedNewSlotId(null);
    setTimeDropdownOpen(true);
  }, []);

  const onToggleTimeDropdown = useCallback(() => {
    setTimeDropdownOpen((open) => !open);
  }, []);

  const goPrevMonth = useCallback(() => {
    if (!canGoPrevMonth) return;
    setVisibleMonth((current) => addMonths(current, -1));
  }, [canGoPrevMonth]);

  const goNextMonth = useCallback(() => {
    if (!canGoNextMonth) return;
    setVisibleMonth((current) => addMonths(current, 1));
  }, [canGoNextMonth]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!manageOpen || !managing) return;
    if (!canRescheduleCurrentLesson) {
      setAvailableSlots([]);
      return;
    }
    void loadFutureSlots();
  }, [canRescheduleCurrentLesson, loadFutureSlots, manageOpen, managing]);

  useEffect(() => {
    if (!reschedulePanelOpen) return;
    if (availableDateKeys.length === 0) {
      setRescheduleDateKey(null);
      setTimeDropdownOpen(false);
      return;
    }

    if (!rescheduleDateKey || !availableDateKeySet.has(rescheduleDateKey)) {
      const first = availableDateKeys[0];
      setRescheduleDateKey(first);
      setVisibleMonth(dateKeyToMonth(first));
      setSelectedNewSlotId(null);
      setTimeDropdownOpen(false);
    }
  }, [availableDateKeys, availableDateKeySet, rescheduleDateKey, reschedulePanelOpen]);

  useEffect(() => {
    if (!rescheduleDateKey) return;
    setVisibleMonth((current) => {
      const selectedMonth = dateKeyToMonth(rescheduleDateKey);
      return monthToKey(current) === monthToKey(selectedMonth) ? current : selectedMonth;
    });
  }, [rescheduleDateKey]);

  return {
    data: {
      lessons,
      manageOpen,
      managing,
      lessonStarted,
      refundEligible,
      canRescheduleCurrentLesson,
      availableSlots,
      selectedNewSlotId,
      selectedNewSlot,
      reschedulePanelOpen,
      rescheduleDateKey,
      timeDropdownOpen,
      visibleMonth,
      canGoPrevMonth,
      canGoNextMonth,
      calendarWeeks,
      availableDateKeySet,
      timeOptionsForDate,
    },
    loading: {
      list: loading,
      slots: slotsLoading,
      action: actionLoading,
    },
    error,
    refresh,
    actions: {
      openManage,
      closeManage,
      refresh,
      onPressRescheduleButton,
      onSelectDate,
      onToggleTimeDropdown,
      onSelectSlot,
      onConfirmCancelLesson,
      goPrevMonth,
      goNextMonth,
    },
    labels: {
      weekdays: WEEKDAY_LABELS,
      rescheduleCutoffHours: RESCHEDULE_CUTOFF_HOURS,
    },
    formatters: {
      formatWhen,
      formatTime,
      formatMountainMonthLabel,
      formatMountainDateLabel,
    },
  };
}
