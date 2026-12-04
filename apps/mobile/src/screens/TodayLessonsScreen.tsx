import { Pressable, StyleSheet, Text, View } from "react-native";
import type { DemoLesson } from "../demo-lessons";

interface Props {
  lessons: DemoLesson[];
  onSelect: (lesson: DemoLesson) => void;
}

export function TodayLessonsScreen({ lessons, onSelect }: Props) {
  return (
    <View style={styles.container}>
      <Text style={styles.eyebrow}>Instructor app · Demo data</Text>
      <Text style={styles.title}>Today's lessons</Text>
      <Text style={styles.subtitle}>Start a lesson only after student check-in. GPS tracking runs only while the lesson is active.</Text>
      {lessons.map((lesson) => (
        <Pressable key={lesson.id} style={styles.card} onPress={() => onSelect(lesson)}>
          <View style={styles.row}>
            <Text style={styles.student}>{lesson.student}</Text>
            <Text style={styles.time}>{lesson.startsAt}</Text>
          </View>
          <Text style={styles.meta}>{lesson.vehicle} · Planned {lesson.plannedKm} km</Text>
          <Text style={styles.code}>Student check-in code: {lesson.checkInCode}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20, backgroundColor: "#f8fafc" },
  eyebrow: { color: "#2563eb", fontWeight: "700", textTransform: "uppercase", fontSize: 12 },
  title: { marginTop: 8, fontSize: 30, fontWeight: "800", color: "#0f172a" },
  subtitle: { marginTop: 8, marginBottom: 18, color: "#475569", lineHeight: 21 },
  card: { backgroundColor: "white", borderRadius: 20, padding: 18, marginBottom: 14, borderWidth: 1, borderColor: "#e2e8f0" },
  row: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  student: { fontSize: 18, fontWeight: "700", color: "#0f172a" },
  time: { fontWeight: "700", color: "#2563eb" },
  meta: { marginTop: 6, color: "#475569" },
  code: { marginTop: 10, color: "#0f172a", fontWeight: "600" },
});
