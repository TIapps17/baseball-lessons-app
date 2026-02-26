import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { UI, cardShadow } from "../../constants/theme";

export default function WelcomeScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.container, { paddingTop: insets.top + UI.spacing.lg }]}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.heroCard}>
        <Text style={styles.heroEyebrow}>TI BASEBALL</Text>
        <Text style={styles.title}>Train with structure. Improve with reps.</Text>
        <Text style={styles.subtitle}>
          Book private lessons, manage your schedule, and keep everything in one place.
        </Text>
      </View>

      <View style={styles.featureCard}>
        <View style={styles.featureRow}>
          <View style={styles.featureIconWrap}>
            <Ionicons name="baseball-outline" size={18} color={UI.colors.primary} />
          </View>
          <View style={styles.featureTextWrap}>
            <Text style={styles.featureTitle}>Book in minutes</Text>
            <Text style={styles.featureCopy}>Pick lesson length, date, and time with live availability.</Text>
          </View>
        </View>

        <View style={styles.featureRow}>
          <View style={styles.featureIconWrap}>
            <Ionicons name="calendar-outline" size={18} color={UI.colors.primary} />
          </View>
          <View style={styles.featureTextWrap}>
            <Text style={styles.featureTitle}>Reschedule confidently</Text>
            <Text style={styles.featureCopy}>Manage upcoming lessons from the My Lessons tab.</Text>
          </View>
        </View>

        <View style={styles.featureRow}>
          <View style={styles.featureIconWrap}>
            <Ionicons name="card-outline" size={18} color={UI.colors.primary} />
          </View>
          <View style={styles.featureTextWrap}>
            <Text style={styles.featureTitle}>Secure checkout</Text>
            <Text style={styles.featureCopy}>Payments are handled safely through Stripe.</Text>
          </View>
        </View>
      </View>

      <Pressable style={styles.primaryBtn} onPress={() => navigation.navigate("index" as never)}>
        <Text style={styles.primaryBtnText}>Book a Lesson</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: UI.colors.page,
  },
  container: {
    paddingHorizontal: UI.spacing.lg,
    paddingBottom: UI.spacing.xl,
    gap: UI.spacing.md,
  },
  heroCard: {
    borderRadius: UI.radius.xl,
    borderWidth: 1,
    borderColor: UI.colors.primary,
    backgroundColor: UI.colors.surface,
    padding: UI.spacing.lg,
    gap: UI.spacing.sm,
    ...cardShadow,
  },
  heroEyebrow: {
    color: UI.colors.primary,
    fontWeight: "800",
    letterSpacing: 0.9,
    fontSize: 12,
    textAlign: "center",
  },
  title: {
    fontSize: 28,
    fontWeight: "800",
    color: UI.colors.textStrong,
    lineHeight: 34,
    textAlign: "center",
  },
  subtitle: {
    fontSize: 15,
    color: UI.colors.textMuted,
    lineHeight: 21,
    textAlign: "center",
  },
  featureCard: {
    borderRadius: UI.radius.lg,
    borderWidth: 1,
    borderColor: UI.colors.border,
    backgroundColor: UI.colors.surface,
    padding: UI.spacing.md,
    gap: UI.spacing.md,
    ...cardShadow,
  },
  featureRow: {
    flexDirection: "row",
    gap: UI.spacing.sm,
    alignItems: "flex-start",
  },
  featureIconWrap: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: UI.colors.primaryMuted,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  featureTextWrap: {
    flex: 1,
    gap: 2,
  },
  featureTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: UI.colors.textStrong,
  },
  featureCopy: {
    color: UI.colors.textMuted,
    lineHeight: 20,
  },
  primaryBtn: {
    marginTop: UI.spacing.xs,
    backgroundColor: UI.colors.primary,
    borderRadius: UI.radius.lg,
    paddingVertical: 14,
    alignItems: "center",
    ...cardShadow,
  },
  primaryBtnText: {
    color: UI.colors.surface,
    fontWeight: "800",
    fontSize: 15,
  },
});
