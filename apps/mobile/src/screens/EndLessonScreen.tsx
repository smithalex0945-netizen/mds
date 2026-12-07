import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { EnrichedLesson, LessonSession } from "../api/types";
import { AppButton, Card, ErrorBanner, Eyebrow, Field, InfoBanner, Subtitle, Title, uiStyles } from "../components/ui";
import { formatKm, parseOptionalNonNegativeNumber } from "../lib/format";
import { skillOptions } from "../skills";

export interface EndLessonFormValues {
  skills: string[];
  instructorNotes?: string;
  odometerEndKm?: number;
}

interface Props {
  lesson: EnrichedLesson;
  session: LessonSession;
  submitting: boolean;
  error: string;
  onBack: () => void;
  onSubmit: (values: EndLessonFormValues) => void;
}

export function EndLessonScreen({ lesson, session, submitting, error, onBack, onSubmit }: Props) {
  const [selected, setSelected] = useState<string[]>([]);
  const [notes, setNotes] = useState("");
  const [odometerEnd, setOdometerEnd] = useState("");
  const [localError, setLocalError] = useState("");

  function toggle(skill: string) {
    setSelected((current) =>
      current.includes(skill) ? current.filter((item) => item !== skill) : [...current, skill],
    );
  }

  function submit() {
    const odometerEndKm = parseOptionalNonNegativeNumber(odometerEnd);
    if (Number.isNaN(odometerEndKm)) {
      setLocalError("Odometer end must be a valid number.");
      return;
    }
    if (odometerEndKm !== undefined && session.odometerStartKm !== null && odometerEndKm < session.odometerStartKm) {
      setLocalError("Odometer end cannot be less than odometer start.");
      return;
    }
    setLocalError("");
    onSubmit({
      skills: selected,
      instructorNotes: notes.trim() ? notes.trim() : undefined,
      odometerEndKm,
    });
  }

  return (
    <ScrollView style={uiStyles.screen} contentContainerStyle={uiStyles.content} keyboardShouldPersistTaps="handled">
      <AppButton label="Back to active lesson" tone="secondary" onPress={onBack} />
      <View style={uiStyles.spacer} />
      <Eyebrow>End lesson</Eyebrow>
      <Title>Skills covered</Title>
      <Subtitle>{lesson.studentName} · Tracking has stopped. GPS points will upload before the lesson is submitted.</Subtitle>

      <Card>
        <Text style={styles.cardTitle}>Select skills practised</Text>
        <Text style={uiStyles.muted}>Tap every skill covered in this lesson.</Text>
      <View style={styles.chips}>
        {skillOptions.map((skill) => {
          const active = selected.includes(skill);
          return (
            <Pressable key={skill} style={[styles.chip, active && styles.chipActive]} onPress={() => toggle(skill)}>
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{skill}</Text>
            </Pressable>
          );
        })}
      </View>
      </Card>

      <View style={uiStyles.spacer} />
      <Card>
        <Text style={styles.cardTitle}>Lesson notes</Text>
        <Field
          label="Instructor notes (optional)"
          value={notes}
          onChangeText={setNotes}
          multiline
          numberOfLines={4}
          placeholder="Progress, mistakes to practise, test readiness"
          style={styles.notes}
        />
        <Field
          label="Odometer end (km, optional)"
          value={odometerEnd}
          onChangeText={setOdometerEnd}
          keyboardType="decimal-pad"
          placeholder="Example: 45218.7"
          hint={session.odometerStartKm !== null ? `Odometer start: ${formatKm(session.odometerStartKm)}` : "No odometer start was entered for this lesson."}
        />
      </Card>

      <InfoBanner message="If the phone is offline, the end request stays queued on this phone and retries when the API is reachable." />
      <ErrorBanner message={localError || error} />
      <View style={uiStyles.spacer} />
      <AppButton label="Submit lesson summary" loading={submitting} onPress={submit} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 22 },
  chip: { borderWidth: 1, borderColor: "#e4e4e0", backgroundColor: "white", borderRadius: 999, paddingHorizontal: 16, paddingVertical: 12, minHeight: 44 },
  chipActive: { backgroundColor: "#1b4d3e", borderColor: "#1b4d3e" },
  chipText: { color: "#141416", fontWeight: "600" },
  chipTextActive: { color: "white" },
  cardTitle: { fontSize: 18, fontWeight: "800", color: "#141416" },
  notes: { minHeight: 104, textAlignVertical: "top" },
});
