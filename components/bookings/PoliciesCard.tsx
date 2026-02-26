import { Text, View } from "react-native";
import {
  CANCELLATION_POLICY_TEXT,
  RESCHEDULE_POLICY_TEXT,
} from "../../lib/policies";
import { styles } from "./styles";

export function PoliciesCard() {
  return (
    <View style={styles.policyCard}>
      <Text style={styles.policyTitle}>Policies</Text>
      <Text style={styles.policyText}>{CANCELLATION_POLICY_TEXT}</Text>
      <Text style={styles.policyText}>{RESCHEDULE_POLICY_TEXT}</Text>
    </View>
  );
}
