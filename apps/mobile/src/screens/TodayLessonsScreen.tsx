import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import type { AuthUser, EnrichedLesson } from "../api/types";
import { AppButton, ErrorBanner, Eyebrow, InfoBanner, Subtitle, Title, uiStyles } from "../components/ui";
import { formatDateTime, formatKm, formatTime, isSameLocalDay } from "../lib/format";

interface Props {
  user: AuthUser;
  lessons: EnrichedLesson[];
  loading: boolean;
  error: string;
  offlineRestore: boolean;
  pendingSyncCount: number;
  onRefresh: () => void;
  onSelect: (lesson: EnrichedLesson) => void;
  onLogout: () => void;
}

function statusLabel(lesson: EnrichedLesson): string {
  if (lesson.status === "IN_PROGRESS") return "In progress";
  if (lesson.status === "SCHEDULED") return "Scheduled";
  return lesson.status.replaceAll("_", " ").toLowerCase();
}

function LessonCard({ lesson, onSelect }: { lesson: EnrichedLesson; onSelect: (lesson: EnrichedLesson) => void }) {
  const actionable = lesson.status === "SCHEDULED" || lesson.status === "IN_PROGRESS";
  return (
    <Pressable
      accessibilityRole="button"
      disabled={!actionable}
      style={[styles.card, !actionable && styles.cardDisabled]}
      onPress={() => onSelect(lesson)}
    >
      <View style={uiStyles.row}>
        <Text style={styles.student}>{lesson.studentName}</Text>
        <Text style={styles.time}>{formatTime(lesson.startsAt)}</Text>
      </View>
      <Text style={styles.meta}>
        {lesson.vehicleLabel}
        {lesson.vehicleRegistrationNo ? ` · ${lesson.vehicleRegistrationNo}` : ""} · {lesson.branchName}
      </Text>
      <Text style={styles.meta}>
        {formatDateTime(lesson.startsAt)} – {formatTime(lesson.endsAt)} · Planned {formatKm(lesson.plannedKm)}
      </Text>
      <View style={styles.cardFooter}>
        <Text style={[styles.status, lesson.status === "IN_PROGRESS" && styles.statusActive]}>{statusLabel(lesson)}</Text>
        {actionable ? <Text style={styles.action}>{lesson.status === "IN_PROGRESS" ? "Resume lesson" : "Open lesson"}</Text> : null}
      </View>
    </Pressable>
  );
}

export function TodayLessonsScreen(props: Props) {
  const now = new Date();
  const today = props.lessons.filter(
    (lesson) => isSameLocalDay(new Date(lesson.startsAt), now) && (lesson.status === "SCHEDULED" || lesson.status === "IN_PROGRESS"),
  );
  const upcoming = props.lessons.filter(
    (lesson) => !isSameLocalDay(new Date(lesson.startsAt), now) && lesson.status === "SCHEDULED" && Date.parse(lesson.startsAt) >= Date.now(),
  );
  const activeElsewhere = props.lessons.filter(
    (lesson) => lesson.status === "IN_PROGRESS" && !today.some((item) => item.id === lesson.id),
  );

  return (
    <ScrollView
      style={uiStyles.screen}
      contentContainerStyle={uiStyles.content}
      refreshControl={<RefreshControl refreshing={props.loading} onRefresh={props.onRefresh} />}
    >
      <View style={uiStyles.row}>
        <View style={styles.headerText}>
          <Eyebrow>Instructor app</Eyebrow>
          <Title>Today's lessons</Title>
        </View>
        <AppButton label="Logout" tone="secondary" onPress={props.onLogout} />
      </View>
      <Subtitle>
        {props.user.name ?? props.user.email} · Start a lesson only after student check-in. GPS runs only while the lesson is active.
      </Subtitle>

      {props.offlineRestore ? <InfoBanner message="You are offline. Cached sign-in is active; lesson data will refresh when the API is reachable." /> : null}
      {props.pendingSyncCount > 0 ? (
        <InfoBanner message={`${props.pendingSyncCount} GPS point${props.pendingSyncCount === 1 ? "" : "s"} waiting to upload.`} />
      ) : null}
      <ErrorBanner message={props.error} />

      {activeElsewhere.length > 0 ? (
        <>
          <Text style={styles.sectionTitle}>Active lesson</Text>
          {activeElsewhere.map((lesson) => (
            <LessonCard key={lesson.id} lesson={lesson} onSelect={props.onSelect} />
          ))}
        </>
      ) : null}

      <Text style={styles.sectionTitle}>Today</Text>
      {today.length === 0 ? <Text style={styles.empty}>No scheduled lessons for today.</Text> : null}
      {today.map((lesson) => (
        <LessonCard key={lesson.id} lesson={lesson} onSelect={props.onSelect} />
      ))}

      <Text style={styles.sectionTitle}>Upcoming</Text>
      {upcoming.length === 0 ? <Text style={styles.empty}>No upcoming lessons in the next 7 days.</Text> : null}
      {upcoming.map((lesson) => (
        <LessonCard key={lesson.id} lesson={lesson} onSelect={props.onSelect} />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  headerText: { flex: 1 },
  sectionTitle: { marginTop: 24, marginBottom: 10, fontSize: 18, fontWeight: "800", color: "#0f172a" },
  empty: { color: "#64748b", lineHeight: 20 },
  card: { backgroundColor: "white", borderRadius: 20, padding: 18, marginBottom: 12, borderWidth: 1, borderColor: "#e2e8f0" },
  cardDisabled: { opacity: 0.65 },
  student: { flex: 1, fontSize: 18, fontWeight: "800", color: "#0f172a" },
  time: { fontWeight: "800", color: "#2563eb" },
  meta: { marginTop: 6, color: "#475569", lineHeight: 20 },
  cardFooter: { marginTop: 12, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  status: { color: "#475569", fontWeight: "700", textTransform: "capitalize" },
  statusActive: { color: "#16a34a" },
  action: { color: "#2563eb", fontWeight: "800" },
});
