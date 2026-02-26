import { Pressable, Text, View } from "react-native";
import {
  MIN_BOOKING_DATE_LABEL,
  WEEKDAY_LABELS,
} from "../../utils/bookings/constants";
import {
  compareDateKeys,
  formatMountainMonthLabel,
} from "../../utils/bookings/formatters";
import type { CalendarCell, MonthCursor } from "../../utils/bookings/types";
import { styles } from "./styles";

type DateSectionProps = {
  isUsingFallbackDateRange: boolean;
  selectedDateKey: string;
  visibleMonth: MonthCursor;
  canGoPrevMonth: boolean;
  calendarCells: CalendarCell[][];
  availableDateKeySet: Set<string>;
  effectiveMinBookingDateKey: string;
  todayDateKey: string;
  onSelectDate: (dateKey: string) => void;
  onGoPreviousMonth: () => void;
  onGoNextMonth: () => void;
};

export function DateSection({
  isUsingFallbackDateRange,
  selectedDateKey,
  visibleMonth,
  canGoPrevMonth,
  calendarCells,
  availableDateKeySet,
  effectiveMinBookingDateKey,
  todayDateKey,
  onSelectDate,
  onGoPreviousMonth,
  onGoNextMonth,
}: DateSectionProps) {
  return (
    <View style={styles.sectionCard}>
      <Text style={styles.sectionTitle}>Date</Text>
      {isUsingFallbackDateRange ? (
        <Text style={styles.noticeText}>
          No slots exist on or after {MIN_BOOKING_DATE_LABEL}. Showing the next available dates.
        </Text>
      ) : null}

      <View style={styles.legendRow}>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, styles.dayCellAvailable]} />
          <Text style={styles.legendText}>Open</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, styles.dayCellNoTimes]} />
          <Text style={styles.legendText}>No times</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, styles.dayCellUnavailable]} />
          <Text style={styles.legendText}>Unavailable</Text>
        </View>
      </View>

      <View style={styles.calendarCard}>
        <View style={styles.calendarMonthHeader}>
          <Pressable
            onPress={onGoPreviousMonth}
            disabled={!canGoPrevMonth}
            style={[styles.monthNavBtn, !canGoPrevMonth ? styles.disabledBtn : null]}
          >
            <Text style={styles.monthNavText}>Prev</Text>
          </Pressable>
          <Text style={styles.monthLabel}>{formatMountainMonthLabel(visibleMonth)}</Text>
          <Pressable onPress={onGoNextMonth} style={styles.monthNavBtn}>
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
              const isToday = todayDateKey === dateKey;

              return (
                <Pressable
                  key={cell.key}
                  onPress={() => {
                    if (!canSelectDate) return;
                    onSelectDate(dateKey);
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
    </View>
  );
}
