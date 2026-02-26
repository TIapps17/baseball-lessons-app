import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { UI, cardShadow } from "../../constants/theme";
import { useProfileScreen } from "../../hooks/profile/useProfileScreen";

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const model = useProfileScreen();

  return (
    <View style={[styles.container, { paddingTop: insets.top + UI.spacing.lg }]}>
      <Text style={styles.title}>Profile</Text>

      <View style={styles.card}>
        <Text style={styles.label}>Signed in as</Text>
        <Text style={styles.value}>{model.data.email ?? "Unknown"}</Text>
      </View>

      <Pressable
        onPress={() => {
          void model.actions.signOut();
        }}
        disabled={model.loading}
        style={[styles.signOutBtn, model.loading ? styles.disabled : null]}
      >
        {model.loading ? <ActivityIndicator color={UI.colors.surface} /> : <Text style={styles.signOutText}>Sign Out</Text>}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: UI.spacing.lg,
    gap: UI.spacing.sm,
    backgroundColor: UI.colors.page,
  },
  title: {
    fontSize: 26,
    fontWeight: "800",
    color: UI.colors.textStrong,
    textAlign: "center",
  },
  card: {
    padding: UI.spacing.md,
    borderRadius: UI.radius.lg,
    borderWidth: 1,
    borderColor: UI.colors.border,
    backgroundColor: UI.colors.surface,
    ...cardShadow,
  },
  label: {
    fontWeight: "700",
    marginBottom: 6,
    color: UI.colors.textMuted,
  },
  value: {
    fontSize: 16,
    color: UI.colors.textStrong,
  },
  signOutBtn: {
    borderRadius: UI.radius.lg,
    backgroundColor: UI.colors.danger,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: UI.spacing.xs,
  },
  signOutText: {
    fontWeight: "800",
    color: UI.colors.surface,
  },
  disabled: { opacity: 0.6 },
});
