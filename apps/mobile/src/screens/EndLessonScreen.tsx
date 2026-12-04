import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { skillOptions, type DemoLesson } from "../demo-lessons";

interface Props {
  lesson: DemoLesson;
  onSave: (skills: string[]) => void;
}

export function EndLessonScreen({ lesson, onSave }: Props) {
  const [selected, setSelected] = useState<string[]>([]);

  function toggle(skill: string) {
    setSelected((current) =>
      current.includes(skill) ? current.filter((item) => item !== skill) : [...current, skill],
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.eyebrow}>End lesson</Text>
      <Text style={styles.title}>Skills covered</Text>
      <Text style={styles.subtitle}>{lesson.student} · Select what was practised in this lesson.</Text>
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
      <Pressable style={styles.saveButton} onPress={() => onSave(selected)}>
        <Text style={styles.saveButtonText}>Save lesson summary</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20, backgroundColor: "#f8fafc" },
  eyebrow: { color: "#2563eb", fontWeight: "800", textTransform: "uppercase", fontSize: 12 },
  title: { marginTop: 8, fontSize: 30, fontWeight: "800", color: "#0f172a" },
  subtitle: { marginTop: 8, color: "#475569" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 22 },
  chip: { borderWidth: 1, borderColor: "#cbd5e1", backgroundColor: "white", borderRadius: 999, paddingHorizontal: 14, paddingVertical: 10 },
  chipActive: { backgroundColor: "#2563eb", borderColor: "#2563eb" },
  chipText: { color: "#334155", fontWeight: "600" },
  chipTextActive: { color: "white" },
  saveButton: { marginTop: "auto", backgroundColor: "#0f172a", borderRadius: 18, padding: 18, alignItems: "center" },
  saveButtonText: { color: "white", fontSize: 17, fontWeight: "800" },
});
