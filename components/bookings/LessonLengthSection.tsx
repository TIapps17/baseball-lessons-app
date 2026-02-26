import { Pressable, Text, View } from "react-native";
import type { DurationMinutes, Product } from "../../utils/bookings/types";
import { styles } from "./styles";

type LessonLengthSectionProps = {
  selectedDuration: DurationMinutes;
  productByDuration: Record<DurationMinutes, Product | null>;
  onSelectDuration: (duration: DurationMinutes) => void;
  formatMoney: (cents: number) => string;
};

export function LessonLengthSection({
  selectedDuration,
  productByDuration,
  onSelectDuration,
  formatMoney,
}: LessonLengthSectionProps) {
  return (
    <View style={styles.sectionCard}>
      <Text style={styles.sectionTitle}>Lesson length</Text>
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
              onPress={() => onSelectDuration(duration)}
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
              <Text style={[styles.durationPrice, selected ? styles.selectionTextSelected : null]}>
                {price}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
