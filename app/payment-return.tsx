import { router, useLocalSearchParams } from "expo-router";
import { useEffect } from "react";
import { ActivityIndicator, Text, View } from "react-native";

export default function PaymentReturnScreen() {
  const params = useLocalSearchParams<{
    status?: string;
  }>();

  useEffect(() => {
    const timeout = setTimeout(() => {
      router.replace("/(tabs)");
    }, 900);

    return () => clearTimeout(timeout);
  }, []);

  const statusLabel = params.status === "success"
    ? "Payment completed. Refreshing..."
    : params.status === "cancelled"
      ? "Checkout cancelled. Returning..."
      : "Processing return...";

  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 16 }}>
      <ActivityIndicator />
      <Text style={{ marginTop: 10 }}>{statusLabel}</Text>
    </View>
  );
}
