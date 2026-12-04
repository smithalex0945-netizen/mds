import { Pressable, StyleSheet, Text, View } from "react-native";
import type { DemoLesson } from "../demo-lessons";

interface Props {
  lesson: DemoLesson;
  elapsedSeconds: number;
  distanceKm: number;
  gpsQuality: string;
  batteryLabel: string;
  pendingUploads: number;
  message: string;
  onEnd: () => void;
}

function formatElapsed(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

export function ActiveLessonScreen(props: Props) {
  return (
    <View style={styles.container}>
      <Text style={styles.eyebrow}>Active lesson</Text>
      <Text style={styles.title}>{props.lesson.student}</Text>
      <Text style={styles.subtitle}>{props.lesson.vehicle} · Tracking is on for this lesson only</Text>

      <View style={styles.grid}>
        <View style={styles.metric}><Text style={styles.metricLabel}>Elapsed</Text><Text style={styles.metricValue}>{formatElapsed(props.elapsedSeconds)}</Text></View>
        <View style={styles.metric}><Text style={styles.metricLabel}>Distance</Text><Text style={styles.metricValue}>{props.distanceKm.toFixed(2)} km</Text></View>
        <View style={styles.metric}><Text style={styles.metricLabel}>GPS</Text><Text style={styles.metricValue}>{props.gpsQuality}</Text></View>
        <View style={styles.metric}><Text style={styles.metricLabel}>Battery</Text><Text style={styles.metricValue}>{props.batteryLabel}</Text></View>
      </View>

      <Text style={styles.pending}>Pending uploads: {props.pendingUploads}</Text>
      {props.message ? <Text style={styles.message}>{props.message}</Text> : null}

      <Pressable style={styles.endButton} onPress={props.onEnd}>
        <Text style={styles.endButtonText}>End lesson</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20, backgroundColor: "#f8fafc" },
  eyebrow: { color: "#16a34a", fontWeight: "800", textTransform: "uppercase", fontSize: 12 },
  title: { marginTop: 8, fontSize: 30, fontWeight: "800", color: "#0f172a" },
  subtitle: { marginTop: 8, color: "#475569" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 22 },
  metric: { width: "47%", backgroundColor: "white", borderRadius: 18, padding: 16, borderWidth: 1, borderColor: "#e2e8f0" },
  metricLabel: { color: "#64748b", fontSize: 12, fontWeight: "700", textTransform: "uppercase" },
  metricValue: { marginTop: 6, fontSize: 22, fontWeight: "800", color: "#0f172a" },
  pending: { marginTop: 18, color: "#334155", fontWeight: "600" },
  message: { marginTop: 12, color: "#92400e", backgroundColor: "#fef3c7", padding: 12, borderRadius: 14 },
  endButton: { marginTop: "auto", backgroundColor: "#dc2626", borderRadius: 18, padding: 18, alignItems: "center" },
  endButtonText: { color: "white", fontSize: 17, fontWeight: "800" },
});
