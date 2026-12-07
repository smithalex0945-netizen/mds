import { useState } from "react";
import { Linking, ScrollView, StyleSheet, Text, View } from "react-native";
import type { EnrichedLesson } from "../api/types";
import { AppButton, Card, ErrorBanner, Eyebrow, Field, InfoBanner, Metric, Subtitle, Title, uiStyles } from "../components/ui";
import { formatDateTime, formatDurationMinutes, formatKm, formatTime, parseOptionalNonNegativeNumber } from "../lib/format";

interface Props {
  lesson: EnrichedLesson;
  starting: boolean;
  error: string;
  permissionMessage: string;
  onBack: () => void;
  onStart: (studentCheckInCode: string, odometerStartKm?: number) => void;
}

export function LessonDetailScreen({ lesson, starting, error, permissionMessage, onBack, onStart }: Props) {
  const [checkInCode, setCheckInCode] = useState("");
  const [odometerStart, setOdometerStart] = useState("");
  const [localError, setLocalError] = useState("");
  const plannedSeconds = Math.max(0, (Date.parse(lesson.endsAt) - Date.parse(lesson.startsAt)) / 1000);

  function submit() {
    const code = checkInCode.trim();
    if (code.length < 4) {
      setLocalError("Enter the student's check-in code.");
      return;
    }
    const odometerStartKm = parseOptionalNonNegativeNumber(odometerStart);
    if (Number.isNaN(odometerStartKm)) {
      setLocalError("Odometer start must be a valid number.");
      return;
    }
    setLocalError("");
    onStart(code, odometerStartKm);
  }

  return (
    <ScrollView style={uiStyles.screen} contentContainerStyle={uiStyles.content} keyboardShouldPersistTaps="handled">
      <AppButton label="Back to lessons" tone="secondary" onPress={onBack} />
      <View style={uiStyles.spacer} />
      <Eyebrow>Lesson detail</Eyebrow>
      <Title>{lesson.studentName}</Title>
      <Subtitle>
        {lesson.vehicleLabel}
        {lesson.vehicleRegistrationNo ? ` · ${lesson.vehicleRegistrationNo}` : ""} · {lesson.branchName}
      </Subtitle>

      <View style={styles.grid}>
        <Metric label="Starts" value={formatTime(lesson.startsAt)} detail={formatDateTime(lesson.startsAt)} />
        <Metric label="Planned" value={formatDurationMinutes(plannedSeconds)} detail={`Planned ${formatKm(lesson.plannedKm)}`} />
      </View>

      <View style={uiStyles.spacer} />
      <Card>
        <Text style={styles.cardTitle}>Student check-in</Text>
        <Text style={uiStyles.muted}>Ask the student for the lesson check-in code, then enter it here. The API verifies the code before tracking starts.</Text>
        <Field
          label="Student check-in code"
          style={styles.codeField}
          value={checkInCode}
          onChangeText={setCheckInCode}
          keyboardType="number-pad"
          autoCapitalize="none"
          placeholder="6-digit code"
          hint="Manual entry is used in this stage; QR scanning can be added when camera scanning is enabled."
        />
        <Field
          label="Odometer start (km, optional)"
          value={odometerStart}
          onChangeText={setOdometerStart}
          keyboardType="decimal-pad"
          placeholder="Example: 45210.5"
        />
      </Card>

      <View style={uiStyles.spacer} />
      <Card>
        <Text style={styles.cardTitle}>Location permission</Text>
        <Text style={uiStyles.muted}>
          MDS needs foreground and background location permission for this lesson only. Tracking starts after check-in, shows a foreground
          notification while active, and stops when you end or pause the lesson.
        </Text>
        <InfoBanner message={permissionMessage} />
        <View style={uiStyles.spacer} />
        <AppButton label="Open phone settings" tone="secondary" onPress={() => void Linking.openSettings()} />
      </Card>

      <ErrorBanner message={localError || error} />
      <View style={uiStyles.spacer} />
      <AppButton label="Start lesson" loading={starting} onPress={submit} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 20 },
  cardTitle: { fontSize: 18, fontWeight: "800", color: "#141416", marginBottom: 8 },
  codeField: { fontFamily: "monospace", fontSize: 24, fontWeight: "800", letterSpacing: 4, textAlign: "center", minHeight: 64 },
});
