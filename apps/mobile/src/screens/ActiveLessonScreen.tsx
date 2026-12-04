import { ScrollView, StyleSheet, Text, View } from "react-native";
import type { EnrichedLesson, LessonSession } from "../api/types";
import { AppButton, Card, ErrorBanner, Eyebrow, HeroMetric, InfoBanner, Metric, StatusPill, Subtitle, Title, uiStyles } from "../components/ui";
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

      <View style={styles.statusRow}>
        <StatusPill label={props.paused ? "Paused" : "Tracking on"} tone={props.paused ? "amber" : "green"} />
        <StatusPill label={props.pendingUploads === 0 ? "Sync clear" : `${props.pendingUploads} queued`} tone={props.pendingUploads === 0 ? "green" : "amber"} />
      </View>
      <View style={styles.heroWrap}>
        <HeroMetric label="Elapsed" value={formatElapsed(props.elapsedSeconds)} detail={`${formatKm(props.distanceKm)} estimated · final distance is calculated by the API`} />
      </View>
      <View style={styles.grid}>
        <Metric label="GPS" value={props.gpsQuality} detail={props.gpsDetail} />
        <Metric label="Battery" value={props.batteryLabel} detail={props.samplingLabel} />
      </View>

      <Card>
        <Text style={styles.pending}>Pending uploads: {props.pendingUploads}</Text>
        <Text style={styles.sessionMeta}>Session started {new Date(props.session.startedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</Text>
      </Card>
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
  statusRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 16 },
  heroWrap: { marginTop: 14 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 12, marginBottom: 14 },
  pending: { color: "#0b1f3a", fontWeight: "800", fontSize: 16 },
  sessionMeta: { marginTop: 6, color: "#5b6b7f" },
});
