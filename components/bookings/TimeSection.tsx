import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { UI } from "../../constants/theme";
import type { DurationMinutes, Product, SlotView } from "../../utils/bookings/types";
import { styles } from "./styles";

type TimeSectionProps = {
  selectedDateLabel: string;
  timeDropdownOpen: boolean;
  timeOptionsForDate: SlotView[];
  selectedSlotId: string | null;
  selectedSlot: SlotView | null;
  selectedDuration: DurationMinutes;
  selectedLessonProduct: Product | null;
  selectedPriceLabel: string | null;
  canCreateBooking: boolean;
  creatingBooking: boolean;
  onToggleTimeDropdown: () => void;
  onSelectSlot: (slotId: string) => void;
  onCreateBooking: () => void;
};

export function TimeSection({
  selectedDateLabel,
  timeDropdownOpen,
  timeOptionsForDate,
  selectedSlotId,
  selectedSlot,
  selectedDuration,
  selectedLessonProduct,
  selectedPriceLabel,
  canCreateBooking,
  creatingBooking,
  onToggleTimeDropdown,
  onSelectSlot,
  onCreateBooking,
}: TimeSectionProps) {
  return (
    <View style={styles.sectionCard}>
      <Text style={styles.sectionTitle}>Time</Text>
      <Text style={styles.smallLabel}>{selectedDateLabel}</Text>

      <Pressable onPress={onToggleTimeDropdown} style={styles.dropdownTrigger}>
        <Text style={styles.dropdownTriggerText}>
          {selectedSlot
            ? selectedSlot.displayTime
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
                    onPress={() => onSelectSlot(slot.id)}
                    style={[styles.dropdownOption, selected ? styles.dropdownOptionSelected : null]}
                  >
                    <Text style={selected ? styles.selectionTextSelected : styles.dropdownOptionText}>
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
        disabled={!canCreateBooking}
        style={[styles.payBtn, !canCreateBooking ? styles.disabledBtn : null]}
      >
        {creatingBooking ? (
          <ActivityIndicator color={UI.colors.surface} />
        ) : (
          <Text style={styles.btnText}>
            {selectedLessonProduct
              ? `Create pending booking (${selectedDuration} min${selectedPriceLabel ? ` • ${selectedPriceLabel}` : ""})`
              : "Select a lesson length first"}
          </Text>
        )}
      </Pressable>
    </View>
  );
}
