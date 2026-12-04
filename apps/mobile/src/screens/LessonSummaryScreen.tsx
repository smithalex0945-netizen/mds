import { ScrollView, StyleSheet, Text, View } from "react-native";
import type { CompletedLessonSummary } from "../api/types";
import { AppButton, Card, ErrorBanner, Eyebrow, HeroMetric, InfoBanner, Metric, StatusPill, Subtitle, Title, uiStyles } from "../components/ui";
import { exceptionLabel, formatDurationMinutes, formatKm } from "../lib/format";

interface Props {
  summary: CompletedLessonSummary;
  pendingCount: number;
  retrying: boolean;
  error: string;
  onRetry: () => void;
  onDone: () => void;
}

export function LessonSummaryScreen({ summary, pendingCount, retrying, error, onRetry, onDone }: Props) {
  const session = summary.session;
  const estimate = summary.localEstimate;
  const distanceKm = session?.distanceKm ?? estimate?.distanceKm;
  const durationSeconds = session?.durationSeconds ?? estimate?.durationSeconds;
  const trustScore = session?.trustScore ?? estimate?.trustScore;
  const exceptions = session?.exceptions ?? estimate?.exceptions ?? [];

  return (
    <ScrollView style={uiStyles.screen} contentContainerStyle={uiStyles.content}>
      <Eyebrow>{summary.queued ? "Lesson queued" : "Lesson submitted"}</Eyebrow>
      <Title>{summary.queued ? "Waiting to sync" : "Lesson summary"}</Title>
      <Subtitle>
        {summary.lesson.studentName} · {summary.lesson.vehicleLabel}
        {summary.lesson.vehicleRegistrationNo ? ` · ${summary.lesson.vehicleRegistrationNo}` : ""}
      </Subtitle>

      {summary.queued ? (
        <InfoBanner message="The lesson end is saved on this phone. Keep the app installed and retry when the API is reachable; GPS uploads first, then the end request." />
      ) : null}
      <ErrorBanner message={error} />

      <View style={styles.heroWrap}>
        <HeroMetric label="Trust score" value={trustScore === null || trustScore === undefined ? "—" : `${trustScore}/100`} detail={summary.queued ? "Phone estimate until API confirms" : "API-calculated lesson evidence"} />
      </View>
      <View style={styles.statusRow}>
        <StatusPill label={summary.queued ? "Queued on phone" : "Submitted"} tone={summary.queued ? "amber" : "green"} />
        <StatusPill label={pendingCount === 0 ? "GPS uploaded" : `${pendingCount} GPS queued`} tone={pendingCount === 0 ? "green" : "amber"} />
      </View>
      <View style={styles.grid}>
        <Metric label="Distance" value={formatKm(distanceKm)} detail={summary.queued ? "Phone estimate" : "API calculated"} />
        <Metric label="Duration" value={formatDurationMinutes(durationSeconds)} />
      </View>

      <View style={uiStyles.spacer} />
      <Card>
        <Text style={styles.cardTitle}>Verification</Text>
        <Text style={uiStyles.muted}>
          {session
            ? `Level ${session.verificationLevel ?? "L2"} · Student check-in ${session.studentCheckedIn ? "recorded" : "missing"} · Student confirmation ${session.studentConfirmed ? "recorded" : "pending"}`
            : "API verification will be calculated after sync."}
        </Text>
        {session?.skills.length ? <Text style={styles.detail}>Skills: {session.skills.join(", ")}</Text> : null}
        {session?.instructorNotes ? <Text style={styles.detail}>Notes: {session.instructorNotes}</Text> : null}
      </Card>

      <View style={uiStyles.spacer} />
      <Card>
        <Text style={styles.cardTitle}>Exceptions</Text>
        {exceptions.length === 0 ? (
          <Text style={uiStyles.muted}>No GPS or lesson exceptions reported.</Text>
        ) : (
          exceptions.map((code) => (
            <Text key={code} style={styles.exception}>
              • {exceptionLabel(code)}
            </Text>
          ))
        )}
      </Card>

      <View style={uiStyles.spacer} />
      {summary.queued ? <AppButton label="Retry sync now" loading={retrying} onPress={onRetry} /> : null}
      <View style={uiStyles.spacer} />
      <AppButton label={summary.queued ? "Back to lessons" : "Done"} tone={summary.queued ? "secondary" : "primary"} onPress={onDone} />
      {summary.queued ? <Text style={styles.note}>You can leave this screen; the queued lesson stays on the phone until it syncs.</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  heroWrap: { marginTop: 20 },
  statusRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 12 },
  cardTitle: { fontSize: 18, fontWeight: "800", color: "#0f172a", marginBottom: 8 },
  detail: { marginTop: 10, color: "#334155", lineHeight: 20 },
  exception: { marginTop: 6, color: "#92400e", lineHeight: 20 },
  note: { marginTop: 12, color: "#64748b", lineHeight: 20 },
});
