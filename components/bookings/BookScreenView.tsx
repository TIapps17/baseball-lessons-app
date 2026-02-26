import { RefreshControl, ScrollView } from "react-native";
import { UI } from "../../constants/theme";
import type { UseBookScreenResult } from "../../hooks/bookings/useBookScreen";
import { DateSection } from "./DateSection";
import { HeroCard } from "./HeroCard";
import { LessonLengthSection } from "./LessonLengthSection";
import { PendingPaymentsSection } from "./PendingPaymentsSection";
import { PoliciesCard } from "./PoliciesCard";
import { styles } from "./styles";
import { TimeSection } from "./TimeSection";

type BookScreenViewProps = {
  insetsTop: number;
  state: UseBookScreenResult;
};

export function BookScreenView({ insetsTop, state }: BookScreenViewProps) {
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.container, { paddingTop: insetsTop + UI.spacing.lg }]}
      refreshControl={(
        <RefreshControl
          tintColor={UI.colors.primary}
          refreshing={state.refreshing}
          onRefresh={() => {
            void state.onManualRefresh();
          }}
        />
      )}
      showsVerticalScrollIndicator={false}
    >
      <HeroCard />

      <LessonLengthSection
        selectedDuration={state.selectedDuration}
        productByDuration={state.productByDuration}
        onSelectDuration={state.setSelectedDuration}
        formatMoney={state.formatMoney}
      />

      <DateSection
        isUsingFallbackDateRange={state.isUsingFallbackDateRange}
        selectedDateKey={state.selectedDateKey}
        visibleMonth={state.visibleMonth}
        canGoPrevMonth={state.canGoPrevMonth}
        calendarCells={state.calendarCells}
        availableDateKeySet={state.availableDateKeySet}
        effectiveMinBookingDateKey={state.effectiveMinBookingDateKey}
        todayDateKey={state.todayDateKey}
        onSelectDate={(dateKey) => {
          state.setSelectedDateKey(dateKey);
          state.setSelectedSlotId(null);
          state.setTimeDropdownOpen(true);
        }}
        onGoPreviousMonth={state.goToPreviousMonth}
        onGoNextMonth={state.goToNextMonth}
      />

      <TimeSection
        selectedDateLabel={state.selectedDateLabel}
        timeDropdownOpen={state.timeDropdownOpen}
        timeOptionsForDate={state.timeOptionsForDate}
        selectedSlotId={state.selectedSlotId}
        selectedSlot={state.selectedSlot}
        selectedDuration={state.selectedDuration}
        selectedLessonProduct={state.selectedLessonProduct}
        selectedPriceLabel={state.selectedPriceLabel}
        canCreateBooking={state.canCreateBooking}
        creatingBooking={state.creatingBooking}
        onToggleTimeDropdown={() => state.setTimeDropdownOpen((open) => !open)}
        onSelectSlot={(slotId) => {
          state.setSelectedSlotId(slotId);
          state.setTimeDropdownOpen(false);
        }}
        onCreateBooking={() => {
          void state.onCreateBooking();
        }}
      />

      <PoliciesCard />

      <PendingPaymentsSection
        pendingBookings={state.pendingBookings}
        payingBookingId={state.payingBookingId}
        onPayForBooking={(bookingId) => {
          void state.payForBooking(bookingId);
        }}
        onConfirmCancelBooking={state.confirmCancelBooking}
        formatMoney={state.formatMoney}
        formatWhen={state.formatWhen}
      />
    </ScrollView>
  );
}
