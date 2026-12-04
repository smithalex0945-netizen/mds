import { ScrollView, StyleSheet, Text, View } from "react-native";
import type { EnrichedLesson, LessonSession } from "../api/types";
import { AppButton, ErrorBanner, Eyebrow, InfoBanner, Metric, Subtitle, Title, uiStyles } from "../components/ui";
import { formatElapsed, formatKm } from "../lib/format";

interface Props {
  lesson: EnrichedLesson;
  session: LessonSession;
  elapsedSeconds: number;
  distanceKm: number;
  gpsQuality: string;
  gpsDetail: string;
  batteryLabel: string;
  pendingUploads: number;
  syncMessage: string;
  trackingError: string;
  paused: boolean;
  samplingLabel: string;
  onPause: () => void;
  onResume: () => void;
  onRetrySync: () => void;
  onEnd: () => void;
}

export function ActiveLessonScreen(props: Props) {
  return (
    <ScrollView style={uiStyles.screen} contentContainerStyle={uiStyles.content}>
      <Eyebrow>{props.paused ? "Lesson paused" : "Active lesson"}</Eyebrow>
      <Title>{props.lesson.studentName}</Title>
      <Subtitle>
        {props.lesson.vehicleLabel}
        {props.lesson.vehicleRegistrationNo ? ` · ${props.lesson.vehicleRegistrationNo}` : ""} ·{" "}
        {props.paused ? "GPS tracking is paused" : "Tracking is on for this lesson only"}
      </Subtitle>

      <View style={styles.grid}>
        <Metric label="Elapsed" value={formatElapsed(props.elapsedSeconds)} />
        <Metric label="Distance estimate" value={formatKm(props.distanceKm)} detail="Final distance is calculated by the API" />
        <Metric label="GPS" value={props.gpsQuality} detail={props.gpsDetail} />
        <Metric label="Battery" value={props.batteryLabel} detail={props.samplingLabel} />
      </View>

      <Text style={styles.pending}>Pending uploads: {props.pendingUploads}</Text>
      <Text style={styles.sessionMeta}>Session started {new Date(props.session.startedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</Text>
      <InfoBanner message={props.syncMessage} />
      <ErrorBanner message={props.trackingError} />

      <View style={uiStyles.spacer} />
      {props.pendingUploads > 0 ? <AppButton label="Retry upload now" tone="secondary" onPress={props.onRetrySync} /> : null}
      <View style={uiStyles.spacer} />
      {props.paused ? (
        <AppButton label="Resume tracking" onPress={props.onResume} />
      ) : (
        <AppButton label="Pause tracking" tone="secondary" onPress={props.onPause} />
      )}
      <View style={uiStyles.spacer} />
      <AppButton label="End lesson" tone="danger" onPress={props.onEnd} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 22 },
  pending: { marginTop: 18, color: "#334155", fontWeight: "700" },
  sessionMeta: { marginTop: 6, color: "#64748b" },
});
