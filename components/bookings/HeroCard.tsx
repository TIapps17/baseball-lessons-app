import { Text, View } from "react-native";
import { styles } from "./styles";

export function HeroCard() {
  return (
    <View style={styles.heroCard}>
      <Text style={styles.heroEyebrow}>BOOK A LESSON</Text>
      <Text style={styles.h1}>Choose your lesson and lock in your time.</Text>
      <Text style={styles.heroSub}>All availability is shown in Mountain Time.</Text>
    </View>
  );
}
