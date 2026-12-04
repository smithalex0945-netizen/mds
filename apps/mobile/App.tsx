import { useEffect, useMemo, useRef, useState } from "react";
import { SafeAreaView, StyleSheet, Text } from "react-native";
import { StatusBar } from "expo-status-bar";
import { processGpsPoints, type GpsPointInput } from "@mds/shared";
import { demoLessons, type DemoLesson } from "./src/demo-lessons";
import { ActiveLessonScreen } from "./src/screens/ActiveLessonScreen";
import { EndLessonScreen } from "./src/screens/EndLessonScreen";
import { TodayLessonsScreen } from "./src/screens/TodayLessonsScreen";
import { locationService } from "./src/services/locationService";
import { offlineQueue } from "./src/services/offlineQueue";

type Screen = "today" | "active" | "end" | "saved";

export default function App() {
  const [screen, setScreen] = useState<Screen>("today");
  const [selectedLesson, setSelectedLesson] = useState<DemoLesson | undefined>();
  const [points, setPoints] = useState<GpsPointInput[]>([]);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [pendingUploads, setPendingUploads] = useState(0);
  const [message, setMessage] = useState("");
  const startedAt = useRef<number | undefined>(undefined);

  const gpsResult = useMemo(
    () => processGpsPoints(points, { studentCheckedIn: true, studentConfirmed: false }),
    [points],
  );

  useEffect(() => {
    if (screen !== "active") return undefined;
    const timer = setInterval(() => {
      if (startedAt.current) {
        setElapsedSeconds(Math.floor((Date.now() - startedAt.current) / 1000));
      }
      if (selectedLesson) {
        void offlineQueue.countPending(`session-${selectedLesson.id}`).then(setPendingUploads);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [screen, selectedLesson]);

  async function startLesson(lesson: DemoLesson) {
    setSelectedLesson(lesson);
    setPoints([]);
    setElapsedSeconds(0);
    setMessage("");
    const granted = await locationService.requestPermissions();
    if (!granted) {
      setMessage("Location permission is required to record lesson GPS. Demo lesson opened without live tracking.");
      setScreen("active");
      startedAt.current = Date.now();
      return;
    }
    await locationService.startLessonTracking(`session-${lesson.id}`, (point) => {
      setPoints((current) => [...current, point]);
    });
    startedAt.current = Date.now();
    setScreen("active");
  }

  async function endLesson() {
    await locationService.stopLessonTracking();
    setScreen("end");
  }

  if (screen === "active" && selectedLesson) {
    const latest = points[points.length - 1];
    return (
      <SafeAreaView style={styles.safe}>
        <StatusBar style="dark" />
        <ActiveLessonScreen
          lesson={selectedLesson}
          elapsedSeconds={elapsedSeconds}
          distanceKm={gpsResult.distanceKm}
          gpsQuality={latest?.accuracyMeters ? `±${Math.round(latest.accuracyMeters)} m` : "Waiting"}
          batteryLabel={latest?.batteryLevel ? `${Math.round(latest.batteryLevel * 100)}%` : "—"}
          pendingUploads={pendingUploads}
          message={message}
          onEnd={() => void endLesson()}
        />
      </SafeAreaView>
    );
  }

  if (screen === "end" && selectedLesson) {
    return (
      <SafeAreaView style={styles.safe}>
        <StatusBar style="dark" />
        <EndLessonScreen lesson={selectedLesson} onSave={() => setScreen("saved")} />
      </SafeAreaView>
    );
  }

  if (screen === "saved") {
    return (
      <SafeAreaView style={styles.saved}>
        <StatusBar style="dark" />
        <Text style={styles.savedTitle}>Lesson summary saved</Text>
        <Text style={styles.savedText}>Demo flow complete. API upload and student confirmation are the next wiring step.</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="dark" />
      <TodayLessonsScreen lessons={demoLessons} onSelect={(lesson) => void startLesson(lesson)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f8fafc" },
  saved: { flex: 1, padding: 24, justifyContent: "center", backgroundColor: "#f8fafc" },
  savedTitle: { fontSize: 28, fontWeight: "800", color: "#0f172a" },
  savedText: { marginTop: 10, color: "#475569", lineHeight: 22 },
});
