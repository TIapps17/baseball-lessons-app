import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LessonsScreenView } from "../../components/lessons/LessonsScreenView";
import { useLessonsScreen } from "../../hooks/lessons/useLessonsScreen";

export default function LessonsScreen() {
  const insets = useSafeAreaInsets();
  const model = useLessonsScreen();

  return <LessonsScreenView insetsTop={insets.top} model={model} />;
}
