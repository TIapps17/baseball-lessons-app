import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  CANCELLATION_POLICY_TEXT,
  CANCELLATION_REFUND_CUTOFF_HOURS,
  RESCHEDULE_CUTOFF_HOURS,
  RESCHEDULE_POLICY_TEXT,
} from "../../lib/policies";
import { cancelBooking, rescheduleBooking } from "../../lib/stripe";
import { supabase } from "../../lib/supabase";

type LessonRowRaw = {
  id: string;
  user_id: string;
  created_at: string;
  payment_status: string | null;
  status: string | null;
  slot_id: string | null;
  slot: { start_time: string; end_time: string } | { start_time: string; end_time: string }[] | null;
  product: { title: string | null; price_cents: number | null } | { title: string | null; price_cents: number | null }[] | null;
};

type LessonRow = {
  id: string;
  user_id: string;
  created_at: string;
  payment_status: string | null;
  status: string | null;
  slot_id: string | null;
  slot: { start_time: string; end_time: string } | null;
  product: { title: string | null; price_cents: number | null } | null;
};

type Slot = {
  id: string;
  start_time: string;
  end_time: string;
  is_bookable: boolean;
};

const APP_TIME_ZONE = "America/Denver";

const LESSON_DATE_TIME_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: APP_TIME_ZONE,
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

function formatWhen(iso: string) {
  return LESSON_DATE_TIME_FORMATTER.format(new Date(iso));
}

function getHoursUntilStart(iso: string) {
  return (new Date(iso).getTime() - Date.now()) / 3600000;
}

function normalizeLesson(row: LessonRowRaw): LessonRow {
  const slot = Array.isArray(row.slot) ? row.slot[0] ?? null : row.slot ?? null;
  const product = Array.isArray(row.product) ? row.product[0] ?? null : row.product ?? null;
  return {
    ...row,
    slot,
    product,
  };
}

export default function LessonsScreen() {
  const [loading, setLoading] = useState(false);
  const [lessons, setLessons] = useState<LessonRow[]>([]);
  const [manageOpen, setManageOpen] = useState(false);
  const [managing, setManaging] = useState<LessonRow | null>(null);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [availableSlots, setAvailableSlots] = useState<Slot[]>([]);
  const [selectedNewSlotId, setSelectedNewSlotId] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  const selectedNewSlot = useMemo(() => {
    if (!selectedNewSlotId) return null;
    return availableSlots.find((slot) => slot.id === selectedNewSlotId) ?? null;
  }, [availableSlots, selectedNewSlotId]);

  const managingHoursUntilStart = useMemo(() => {
    if (!managing?.slot?.start_time) return null;
    return getHoursUntilStart(managing.slot.start_time);
  }, [managing?.slot?.start_time]);

  const lessonStarted = managingHoursUntilStart != null && managingHoursUntilStart <= 0;
  const refundEligible =
    managingHoursUntilStart != null && managingHoursUntilStart >= CANCELLATION_REFUND_CUTOFF_HOURS;
  const canRescheduleCurrentLesson =
    managingHoursUntilStart != null && managingHoursUntilStart >= RESCHEDULE_CUTOFF_HOURS;

  const loadLessons = useCallback(async () => {
    setLoading(true);
    try {
      const { data: userData } = await supabase.auth.getUser();
      const userId = userData.user?.id;
      if (!userId) {
        setLessons([]);
        return;
      }

      const { data, error } = await supabase
        .from("bookings")
        .select(`
          id,
          user_id,
          created_at,
          status,
          payment_status,
          slot_id,
          slot:availability_slots ( start_time, end_time ),
          product:lesson_products ( title, price_cents )
        `)
        .eq("user_id", userId)
        .eq("payment_status", "paid")
        .neq("status", "cancelled")
        .order("created_at", { ascending: false });

      if (error) throw error;
      const normalized = ((data ?? []) as LessonRowRaw[]).map(normalizeLesson);
      setLessons(normalized);
    } catch (e: any) {
      Alert.alert("Load failed", e?.message ?? String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadFutureSlots = useCallback(async () => {
    setSlotsLoading(true);
    try {
      const nowIso = new Date().toISOString();

      const { data, error } = await supabase
        .from("availability_slots")
        .select("id,start_time,end_time,is_bookable")
        .eq("is_bookable", true)
        .gt("start_time", nowIso)
        .order("start_time", { ascending: true });

      if (error) throw error;

      const filtered = (data ?? []).filter((slot) => slot.id !== managing?.slot_id) as Slot[];
      setAvailableSlots(filtered);
    } catch (e: any) {
      Alert.alert("Slots failed", e?.message ?? String(e));
    } finally {
      setSlotsLoading(false);
    }
  }, [managing?.slot_id]);

  function openManage(item: LessonRow) {
    setManaging(item);
    setManageOpen(true);
    setSelectedNewSlotId(null);
  }

  function closeManage() {
    setManageOpen(false);
    setManaging(null);
    setSelectedNewSlotId(null);
    setAvailableSlots([]);
  }

  async function confirmCancelLesson() {
    if (!managing || actionLoading) return;

    if (lessonStarted) {
      Alert.alert(
        "Cancel unavailable",
        "This lesson has already started and can no longer be cancelled.",
      );
      return;
    }

    const message = refundEligible
      ? "This will cancel your lesson and issue a full refund."
      : `This will cancel your lesson. Because it is inside ${CANCELLATION_REFUND_CUTOFF_HOURS} hours, no refund will be issued.`;

    Alert.alert("Cancel lesson?", message, [
      { text: "No" },
      {
        text: "Yes, cancel",
        style: "destructive",
        onPress: async () => {
          try {
            setActionLoading(true);
            await cancelBooking(managing.id);
            await loadLessons();
            closeManage();
          } catch (e: any) {
            Alert.alert("Cancel failed", e?.message ?? String(e));
          } finally {
            setActionLoading(false);
          }
        },
      },
    ]);
  }

  async function onRescheduleLesson() {
    if (!managing || !selectedNewSlotId || actionLoading) return;
    if (lessonStarted) {
      Alert.alert(
        "Reschedule unavailable",
        "This lesson has already started and can no longer be rescheduled.",
      );
      return;
    }
    if (!canRescheduleCurrentLesson) {
      Alert.alert(
        "Reschedule unavailable",
        `Rescheduling closes ${RESCHEDULE_CUTOFF_HOURS} hours before lesson start.`,
      );
      return;
    }

    try {
      setActionLoading(true);
      await rescheduleBooking(managing.id, selectedNewSlotId);
      await loadLessons();
      closeManage();
    } catch (e: any) {
      Alert.alert("Reschedule failed", e?.message ?? String(e));
    } finally {
      setActionLoading(false);
    }
  }

  useEffect(() => {
    void loadLessons();
  }, [loadLessons]);

  useEffect(() => {
    if (!manageOpen || !managing) return;
    if (!canRescheduleCurrentLesson) {
      setAvailableSlots([]);
      return;
    }
    void loadFutureSlots();
  }, [canRescheduleCurrentLesson, loadFutureSlots, manageOpen, managing]);

  return (
    <View style={styles.container}>
      <Text style={styles.h1}>My Lessons</Text>

      <FlatList
        data={lessons}
        keyExtractor={(item) => item.id}
        refreshing={loading}
        onRefresh={loadLessons}
        ListEmptyComponent={<Text>No paid lessons yet.</Text>}
        renderItem={({ item }) => (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{item.product?.title ?? "Lesson"}</Text>
            <Text>{item.slot?.start_time ? formatWhen(item.slot.start_time) : "Unknown time"}</Text>

            <Pressable onPress={() => openManage(item)} style={styles.secondaryBtn}>
              <Text style={styles.secondaryBtnText}>Manage lesson</Text>
            </Pressable>
          </View>
        )}
      />

      <Modal visible={manageOpen} transparent animationType="fade" onRequestClose={closeManage}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Manage Lesson</Text>

            {managing ? (
              <View style={styles.currentInfoBox}>
                <Text style={styles.currentInfoLabel}>Current lesson time</Text>
                <Text>
                  {managing.slot?.start_time ? formatWhen(managing.slot.start_time) : "Unknown time"}
                </Text>
                {managing.slot?.start_time ? (
                  <Text style={styles.currentInfoHint}>
                    {lessonStarted
                      ? "Lesson already started."
                      : refundEligible
                        ? "Cancel now for a full refund."
                        : `Inside ${CANCELLATION_REFUND_CUTOFF_HOURS} hours: cancellation is non-refundable.`}
                  </Text>
                ) : null}
              </View>
            ) : null}

            <View style={styles.policyBox}>
              <Text style={styles.policyText}>{CANCELLATION_POLICY_TEXT}</Text>
              <Text style={styles.policyText}>{RESCHEDULE_POLICY_TEXT}</Text>
            </View>

            <Text style={styles.sectionTitle}>Reschedule</Text>

            {!canRescheduleCurrentLesson ? (
              <Text>{`Rescheduling is unavailable within ${RESCHEDULE_CUTOFF_HOURS} hours of lesson start.`}</Text>
            ) : slotsLoading ? (
              <ActivityIndicator />
            ) : availableSlots.length === 0 ? (
              <Text>No future slots available.</Text>
            ) : (
              <View style={styles.slotList}>
                {availableSlots.map((slot) => {
                  const selected = selectedNewSlotId === slot.id;
                  return (
                    <Pressable
                      key={slot.id}
                      onPress={() => setSelectedNewSlotId(slot.id)}
                      style={[styles.slotBtn, selected ? styles.slotBtnSelected : null]}
                    >
                      <Text style={selected ? styles.slotTextSelected : undefined}>
                        {formatWhen(slot.start_time)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}

            <Pressable
              onPress={onRescheduleLesson}
              disabled={!selectedNewSlot || actionLoading || !canRescheduleCurrentLesson}
              style={[
                styles.primaryBtn,
                !selectedNewSlot || actionLoading || !canRescheduleCurrentLesson
                  ? styles.disabledBtn
                  : null,
              ]}
            >
              {actionLoading ? (
                <ActivityIndicator color="white" />
              ) : (
                <Text style={styles.primaryBtnText}>Confirm Reschedule</Text>
              )}
            </Pressable>

            <Pressable
              onPress={confirmCancelLesson}
              disabled={actionLoading || lessonStarted}
              style={[styles.dangerBtn, actionLoading || lessonStarted ? styles.disabledBtn : null]}
            >
              <Text style={styles.primaryBtnText}>Cancel Lesson</Text>
            </Pressable>

            <Pressable onPress={closeManage} style={styles.closeBtn}>
              <Text>Close</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  h1: { fontSize: 26, fontWeight: "700", marginBottom: 8 },
  card: { borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 10 },
  cardTitle: { fontSize: 16, fontWeight: "600" },
  secondaryBtn: {
    marginTop: 10,
    borderWidth: 1,
    padding: 10,
    borderRadius: 10,
    alignItems: "center",
  },
  secondaryBtnText: { fontWeight: "600" },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "center",
    padding: 16,
  },
  modalCard: { backgroundColor: "white", borderRadius: 14, padding: 14, gap: 10 },
  modalTitle: { fontSize: 18, fontWeight: "800" },
  sectionTitle: { fontSize: 15, fontWeight: "700" },
  currentInfoBox: { padding: 10, borderWidth: 1, borderRadius: 10 },
  currentInfoLabel: { fontWeight: "700", marginBottom: 4 },
  currentInfoHint: { marginTop: 6, color: "#444" },
  policyBox: {
    borderWidth: 1,
    borderColor: "#0B3D91",
    borderRadius: 10,
    padding: 10,
    backgroundColor: "#F4F8FF",
    gap: 4,
  },
  policyText: { color: "#1A1A1A" },
  slotList: { gap: 8, maxHeight: 220 },
  slotBtn: { borderWidth: 1, borderRadius: 10, padding: 10 },
  slotBtnSelected: { backgroundColor: "#0B3D91", borderColor: "#0B3D91" },
  slotTextSelected: { color: "white", fontWeight: "700" },
  primaryBtn: {
    backgroundColor: "#0B3D91",
    borderRadius: 10,
    padding: 11,
    alignItems: "center",
  },
  dangerBtn: {
    backgroundColor: "#B00020",
    borderRadius: 10,
    padding: 11,
    alignItems: "center",
  },
  primaryBtnText: { color: "white", fontWeight: "700" },
  closeBtn: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 11,
    alignItems: "center",
    marginTop: 2,
  },
  disabledBtn: { opacity: 0.6 },
});

