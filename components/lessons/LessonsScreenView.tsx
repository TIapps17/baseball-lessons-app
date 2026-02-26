import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { UI, cardShadow } from "../../constants/theme";
import type { LessonsScreenState } from "../../hooks/lessons/useLessonsScreen";

type LessonsScreenViewProps = {
  insetsTop: number;
  model: LessonsScreenState;
};

export function LessonsScreenView({ insetsTop, model }: LessonsScreenViewProps) {
  const { data, loading, actions, formatters, labels } = model;

  return (
    <View style={[styles.container, { paddingTop: insetsTop + UI.spacing.lg }]}>
      <Text style={styles.h1}>My Lessons</Text>

      <FlatList
        data={data.lessons}
        keyExtractor={(item) => item.id}
        refreshing={loading.list}
        onRefresh={actions.refresh}
        ListEmptyComponent={<Text>No paid lessons yet.</Text>}
        renderItem={({ item }) => (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{item.product?.title ?? "Lesson"}</Text>
            <Text>{item.slot?.start_time ? formatters.formatWhen(item.slot.start_time) : "Unknown time"}</Text>

            <Pressable onPress={() => actions.openManage(item)} style={styles.secondaryBtn}>
              <Text style={styles.secondaryBtnText}>Manage lesson</Text>
            </Pressable>
          </View>
        )}
      />

      <Modal visible={data.manageOpen} transparent animationType="fade" onRequestClose={actions.closeManage}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <ScrollView contentContainerStyle={styles.modalContent}>
              <Text style={styles.modalTitle}>Manage Lesson</Text>

              <Pressable
                onPress={actions.onPressRescheduleButton}
                disabled={loading.action}
                style={[styles.primaryBtn, loading.action ? styles.disabledBtn : null]}
              >
                {loading.action ? (
                  <ActivityIndicator color="white" />
                ) : (
                  <Text style={styles.primaryBtnText}>Reschedule</Text>
                )}
              </Pressable>

              {data.reschedulePanelOpen ? (
                <View style={styles.dropdownMenu}>
                  {loading.slots ? (
                    <View style={styles.dropdownState}>
                      <ActivityIndicator />
                    </View>
                  ) : !data.canRescheduleCurrentLesson ? (
                    <View style={styles.dropdownState}>
                      <Text>{`Rescheduling is unavailable within ${labels.rescheduleCutoffHours} hours of lesson start.`}</Text>
                    </View>
                  ) : data.availableSlots.length === 0 ? (
                    <View style={styles.dropdownState}>
                      <Text>No future slots available.</Text>
                    </View>
                  ) : (
                    <View style={styles.reschedulePanel}>
                      <View style={styles.calendarMonthHeader}>
                        <Pressable
                          onPress={actions.goPrevMonth}
                          disabled={!data.canGoPrevMonth}
                          style={[styles.monthNavBtn, !data.canGoPrevMonth ? styles.disabledBtn : null]}
                        >
                          <Text style={styles.monthNavText}>Prev</Text>
                        </Pressable>
                        <Text style={styles.monthLabel}>{formatters.formatMountainMonthLabel(data.visibleMonth)}</Text>
                        <Pressable
                          onPress={actions.goNextMonth}
                          disabled={!data.canGoNextMonth}
                          style={[styles.monthNavBtn, !data.canGoNextMonth ? styles.disabledBtn : null]}
                        >
                          <Text style={styles.monthNavText}>Next</Text>
                        </Pressable>
                      </View>

                      <View style={styles.weekdayHeaderRow}>
                        {labels.weekdays.map((weekday) => (
                          <Text key={weekday} style={styles.weekdayHeaderText}>
                            {weekday}
                          </Text>
                        ))}
                      </View>

                      {data.calendarWeeks.map((week, index) => (
                        <View key={`week-${index}`} style={styles.calendarWeekRow}>
                          {week.map((cell) => {
                            if (!cell.dateKey || cell.day == null) {
                              return <View key={cell.key} style={styles.dayCellPlaceholder} />;
                            }

                            const selectable = data.availableDateKeySet.has(cell.dateKey);
                            const selected = data.rescheduleDateKey === cell.dateKey;

                            return (
                              <Pressable
                                key={cell.key}
                                onPress={() => {
                                  if (!selectable) return;
                                  actions.onSelectDate(cell.dateKey as string);
                                }}
                                disabled={!selectable}
                                style={[
                                  styles.dayCell,
                                  selectable ? styles.dayCellAvailable : styles.dayCellUnavailable,
                                  selected ? styles.dayCellSelected : null,
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.dayCellText,
                                    selected ? styles.dayCellTextSelected : null,
                                    !selectable ? styles.dayCellTextUnavailable : null,
                                  ]}
                                >
                                  {cell.day}
                                </Text>
                              </Pressable>
                            );
                          })}
                        </View>
                      ))}

                      {data.rescheduleDateKey ? (
                        <Text style={styles.smallLabel}>{formatters.formatMountainDateLabel(data.rescheduleDateKey)}</Text>
                      ) : null}

                      <Pressable
                        onPress={actions.onToggleTimeDropdown}
                        disabled={data.timeOptionsForDate.length === 0}
                        style={[
                          styles.timeDropdownTrigger,
                          data.timeOptionsForDate.length === 0 ? styles.disabledBtn : null,
                        ]}
                      >
                        <Text style={styles.timeDropdownTriggerText}>
                          {data.selectedNewSlot
                            ? formatters.formatTime(data.selectedNewSlot.start_time)
                            : data.timeOptionsForDate.length === 0
                              ? "No times for this day"
                              : "Select a time"}
                        </Text>
                      </Pressable>

                      {data.timeDropdownOpen ? (
                        <ScrollView nestedScrollEnabled style={styles.slotList}>
                          {data.timeOptionsForDate.map((slot) => {
                            const selected = data.selectedNewSlotId === slot.id;
                            return (
                              <Pressable
                                key={slot.id}
                                onPress={() => {
                                  void actions.onSelectSlot(slot);
                                }}
                                style={[styles.slotBtn, selected ? styles.slotBtnSelected : null]}
                              >
                                <Text style={selected ? styles.slotTextSelected : undefined}>
                                  {formatters.formatTime(slot.start_time)}
                                </Text>
                              </Pressable>
                            );
                          })}
                        </ScrollView>
                      ) : null}
                    </View>
                  )}
                </View>
              ) : null}

              <Pressable
                onPress={() => {
                  void actions.onConfirmCancelLesson();
                }}
                disabled={loading.action || data.lessonStarted}
                style={[styles.dangerBtn, loading.action || data.lessonStarted ? styles.disabledBtn : null]}
              >
                <Text style={styles.primaryBtnText}>Cancel Lesson</Text>
              </Pressable>

              <Pressable onPress={actions.closeManage} style={styles.closeBtn}>
                <Text>Close</Text>
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: UI.spacing.lg,
    backgroundColor: UI.colors.page,
  },
  h1: {
    fontSize: 27,
    fontWeight: "800",
    color: UI.colors.textStrong,
    marginBottom: UI.spacing.sm,
    textAlign: "center",
  },
  card: {
    borderWidth: 1,
    borderColor: UI.colors.border,
    borderRadius: UI.radius.lg,
    padding: UI.spacing.md,
    marginBottom: UI.spacing.sm,
    backgroundColor: UI.colors.surface,
    gap: UI.spacing.xs,
    ...cardShadow,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: UI.colors.textStrong,
  },
  secondaryBtn: {
    marginTop: 8,
    borderWidth: 1,
    borderColor: UI.colors.border,
    padding: 10,
    borderRadius: UI.radius.md,
    alignItems: "center",
    backgroundColor: UI.colors.surfaceMuted,
  },
  secondaryBtnText: {
    fontWeight: "700",
    color: UI.colors.textStrong,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(16, 33, 61, 0.38)",
    justifyContent: "center",
    padding: 16,
  },
  modalCard: {
    backgroundColor: UI.colors.surface,
    borderRadius: UI.radius.lg,
    padding: UI.spacing.md,
    maxHeight: "88%",
    borderWidth: 1,
    borderColor: UI.colors.border,
  },
  modalContent: { gap: UI.spacing.sm },
  modalTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: UI.colors.textStrong,
  },
  dropdownMenu: {
    borderWidth: 1,
    borderColor: UI.colors.border,
    borderRadius: UI.radius.md,
    overflow: "hidden",
    backgroundColor: UI.colors.surfaceMuted,
  },
  dropdownState: {
    padding: 12,
    alignItems: "center",
  },
  slotList: { maxHeight: 220 },
  slotBtn: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: UI.colors.border,
    padding: 10,
    backgroundColor: UI.colors.surface,
  },
  reschedulePanel: { gap: 8, padding: 10, backgroundColor: UI.colors.surfaceMuted },
  calendarMonthHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  monthNavBtn: {
    borderWidth: 1,
    borderColor: UI.colors.border,
    borderRadius: UI.radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: UI.colors.surface,
  },
  monthNavText: {
    fontWeight: "700",
    color: UI.colors.textStrong,
  },
  monthLabel: {
    fontWeight: "800",
    color: UI.colors.textStrong,
  },
  weekdayHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  weekdayHeaderText: {
    flex: 1,
    textAlign: "center",
    fontSize: 12,
    fontWeight: "700",
    color: UI.colors.textMuted,
  },
  calendarWeekRow: { flexDirection: "row", justifyContent: "space-between" },
  dayCell: {
    flex: 1,
    height: 36,
    borderRadius: UI.radius.sm,
    borderWidth: 1,
    margin: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  dayCellPlaceholder: { flex: 1, height: 36, margin: 2 },
  dayCellAvailable: { borderColor: UI.colors.primary, backgroundColor: UI.colors.primaryMuted },
  dayCellUnavailable: { borderColor: UI.colors.border, backgroundColor: "#EEF2F8" },
  dayCellSelected: { backgroundColor: UI.colors.primary, borderColor: UI.colors.primary },
  dayCellText: { color: UI.colors.textStrong, fontWeight: "700" },
  dayCellTextUnavailable: { color: UI.colors.disabled },
  dayCellTextSelected: { color: UI.colors.surface, fontWeight: "700" },
  smallLabel: { color: UI.colors.textMuted },
  timeDropdownTrigger: {
    borderWidth: 1,
    borderColor: UI.colors.border,
    borderRadius: UI.radius.md,
    padding: 10,
    backgroundColor: UI.colors.surface,
  },
  timeDropdownTriggerText: {
    fontWeight: "700",
    color: UI.colors.textStrong,
  },
  slotBtnSelected: { backgroundColor: UI.colors.primary, borderColor: UI.colors.primary },
  slotTextSelected: { color: UI.colors.surface, fontWeight: "700" },
  primaryBtn: {
    backgroundColor: UI.colors.primary,
    borderRadius: UI.radius.md,
    padding: 11,
    alignItems: "center",
  },
  dangerBtn: {
    backgroundColor: UI.colors.danger,
    borderRadius: UI.radius.md,
    padding: 11,
    alignItems: "center",
  },
  primaryBtnText: { color: UI.colors.surface, fontWeight: "800" },
  closeBtn: {
    borderWidth: 1,
    borderColor: UI.colors.border,
    borderRadius: UI.radius.md,
    padding: 11,
    alignItems: "center",
    marginTop: 2,
    backgroundColor: UI.colors.surfaceMuted,
  },
  disabledBtn: { opacity: 0.6 },
});
