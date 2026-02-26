import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { UI } from "../../constants/theme";
import type { PendingBooking } from "../../utils/bookings/types";
import { styles } from "./styles";

type PendingPaymentsSectionProps = {
  pendingBookings: PendingBooking[];
  payingBookingId: string | null;
  onPayForBooking: (bookingId: string) => void;
  onConfirmCancelBooking: (bookingId: string) => void;
  formatMoney: (cents: number) => string;
  formatWhen: (iso: string) => string;
};

export function PendingPaymentsSection({
  pendingBookings,
  payingBookingId,
  onPayForBooking,
  onConfirmCancelBooking,
  formatMoney,
  formatWhen,
}: PendingPaymentsSectionProps) {
  return (
    <View style={styles.sectionCard}>
      <View style={styles.pendingHeaderRow}>
        <Text style={styles.sectionTitle}>Pending payments</Text>
        <View style={styles.pendingCountPill}>
          <Text style={styles.pendingCountText}>{pendingBookings.length}</Text>
        </View>
      </View>

      {pendingBookings.length === 0 ? (
        <View style={styles.emptyStateCard}>
          <Text style={styles.emptyStateTitle}>No pending payments</Text>
          <Text style={styles.emptyStateCopy}>Once you create a booking, it will show up here.</Text>
        </View>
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
                <Text style={styles.pendingWhen}>{when}</Text>
                <View style={styles.pendingBadge}>
                  <Text style={styles.pendingBadgeText}>Pending payment</Text>
                </View>

                <Pressable
                  onPress={() => onPayForBooking(booking.id)}
                  disabled={paying}
                  style={[styles.payBtn, paying ? styles.disabledBtn : null]}
                >
                  {paying ? (
                    <ActivityIndicator color={UI.colors.surface} />
                  ) : (
                    <Text style={styles.btnText}>Pay with card</Text>
                  )}
                </Pressable>

                <Pressable onPress={() => onConfirmCancelBooking(booking.id)} style={styles.cancelBtn}>
                  <Text style={styles.btnText}>Cancel booking</Text>
                </Pressable>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}
