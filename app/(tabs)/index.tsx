import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BookScreenView } from "../../components/bookings/BookScreenView";
import { useBookScreen } from "../../hooks/bookings/useBookScreen";

/**
 * Booking and payment screen:
 * - Shows available lesson lengths, date/time selection, and booking creation.
 * - Displays current pending bookings with pay/cancel actions.
 */
export default function BookScreen() {
  const insets = useSafeAreaInsets();
  const state = useBookScreen();

  return <BookScreenView insetsTop={insets.top} state={state} />;
}
