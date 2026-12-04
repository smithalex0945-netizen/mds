import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";

export const colors = {
  ink: "#0b1f3a",
  ink2: "#10294d",
  accent: "#0e7c86",
  accentDark: "#0a5f67",
  accentSoft: "#e6f4f5",
  canvas: "#f4f7fa",
  line: "#dbe4ee",
  muted: "#5b6b7f",
  success: "#15803d",
  warning: "#b45309",
  danger: "#b91c1c",
};

export function Eyebrow({ children }: { children: ReactNode }) {
  return <Text style={styles.eyebrow}>{children}</Text>;
}

export function Title({ children }: { children: ReactNode }) {
  return <Text style={styles.title}>{children}</Text>;
}

export function Subtitle({ children }: { children: ReactNode }) {
  return <Text style={styles.subtitle}>{children}</Text>;
}

export function Card({ children }: { children: ReactNode }) {
  return <View style={styles.card}>{children}</View>;
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <Text style={styles.sectionTitle}>{children}</Text>;
}

export function StatusPill({ label, tone = "slate" }: { label: string; tone?: "slate" | "green" | "amber" | "red" | "blue" }) {
  return (
    <View style={[styles.pill, tone === "green" && styles.pillGreen, tone === "amber" && styles.pillAmber, tone === "red" && styles.pillRed, tone === "blue" && styles.pillBlue]}>
      <View style={[styles.pillDot, tone === "green" && styles.dotGreen, tone === "amber" && styles.dotAmber, tone === "red" && styles.dotRed, tone === "blue" && styles.dotBlue]} />
      <Text style={[styles.pillText, tone === "green" && styles.pillTextGreen, tone === "amber" && styles.pillTextAmber, tone === "red" && styles.pillTextRed, tone === "blue" && styles.pillTextBlue]}>{label}</Text>
    </View>
  );
}

export function ErrorBanner({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <View style={styles.error} accessibilityRole="alert">
      <Text style={styles.errorText}>{message}</Text>
    </View>
  );
}

export function InfoBanner({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <View style={styles.info}>
      <Text style={styles.infoText}>{message}</Text>
    </View>
  );
}

interface ButtonProps {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  tone?: "primary" | "dark" | "danger" | "secondary";
}

export function AppButton({ label, onPress, disabled, loading, tone = "primary" }: ButtonProps) {
  const isDisabled = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled }}
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        tone === "primary" && styles.buttonPrimary,
        tone === "dark" && styles.buttonDark,
        tone === "danger" && styles.buttonDanger,
        tone === "secondary" && styles.buttonSecondary,
        pressed && !isDisabled && styles.buttonPressed,
        isDisabled && styles.buttonDisabled,
      ]}
    >
      {loading ? <ActivityIndicator color={tone === "secondary" ? colors.ink : "white"} /> : null}
      <Text style={[styles.buttonText, tone === "secondary" && styles.buttonTextSecondary]}>{label}</Text>
    </Pressable>
  );
}

interface FieldProps extends TextInputProps {
  label: string;
  hint?: string;
}

export function Field({ label, hint, style, ...props }: FieldProps) {
  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput {...props} style={[styles.field, style]} placeholderTextColor="#94a3b8" />
      {hint ? <Text style={styles.fieldHint}>{hint}</Text> : null}
    </View>
  );
}

export function Metric({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <View style={styles.metric}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={styles.metricValue}>{value}</Text>
      {detail ? <Text style={styles.metricDetail}>{detail}</Text> : null}
    </View>
  );
}

export function HeroMetric({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <View style={styles.heroMetric}>
      <Text style={styles.heroLabel}>{label}</Text>
      <Text style={styles.heroValue}>{value}</Text>
      {detail ? <Text style={styles.heroDetail}>{detail}</Text> : null}
    </View>
  );
}

export const uiStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  content: { padding: 20, paddingBottom: 40 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  muted: { color: colors.muted, lineHeight: 21 },
  strong: { color: colors.ink, fontWeight: "800" },
  spacer: { height: 14 },
  buttonRow: { flexDirection: "row", gap: 10 },
  flexButton: { flex: 1 },
});

const styles = StyleSheet.create({
  eyebrow: { color: colors.accent, fontWeight: "800", textTransform: "uppercase", fontSize: 11, letterSpacing: 0.8 },
  title: { marginTop: 6, fontSize: 28, lineHeight: 32, fontWeight: "800", color: colors.ink },
  subtitle: { marginTop: 6, color: colors.muted, lineHeight: 21, fontSize: 14 },
  sectionTitle: { marginTop: 24, marginBottom: 10, fontSize: 13, fontWeight: "800", letterSpacing: 0.6, textTransform: "uppercase", color: colors.muted },
  card: { backgroundColor: "white", borderRadius: 16, padding: 18, borderWidth: 1, borderColor: colors.line },
  pill: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: "#f1f5f9", borderWidth: 1, borderColor: colors.line },
  pillGreen: { backgroundColor: "#f0fdf4", borderColor: "#bbf7d0" },
  pillAmber: { backgroundColor: "#fffbeb", borderColor: "#fde68a" },
  pillRed: { backgroundColor: "#fef2f2", borderColor: "#fecaca" },
  pillBlue: { backgroundColor: colors.accentSoft, borderColor: "#99d5da" },
  pillDot: { width: 7, height: 7, borderRadius: 999, backgroundColor: "#94a3b8" },
  dotGreen: { backgroundColor: "#22c55e" },
  dotAmber: { backgroundColor: "#f59e0b" },
  dotRed: { backgroundColor: "#ef4444" },
  dotBlue: { backgroundColor: colors.accent },
  pillText: { fontSize: 11, fontWeight: "800", color: "#475569" },
  pillTextGreen: { color: "#166534" },
  pillTextAmber: { color: "#92400e" },
  pillTextRed: { color: "#991b1b" },
  pillTextBlue: { color: colors.accentDark },
  error: { marginTop: 14, backgroundColor: "#fef2f2", borderColor: "#fecaca", borderWidth: 1, borderRadius: 12, padding: 12 },
  errorText: { color: "#991b1b", lineHeight: 20, fontWeight: "600" },
  info: { marginTop: 14, backgroundColor: colors.accentSoft, borderColor: "#99d5da", borderWidth: 1, borderRadius: 12, padding: 12 },
  infoText: { color: colors.accentDark, lineHeight: 20, fontWeight: "600" },
  button: {
    minHeight: 54,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 13,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
  },
  buttonPrimary: { backgroundColor: colors.accent },
  buttonDark: { backgroundColor: colors.ink },
  buttonDanger: { backgroundColor: colors.danger },
  buttonSecondary: { backgroundColor: "white", borderWidth: 1, borderColor: colors.line },
  buttonPressed: { opacity: 0.88 },
  buttonDisabled: { opacity: 0.55 },
  buttonText: { color: "white", fontSize: 16, fontWeight: "800", textAlign: "center" },
  buttonTextSecondary: { color: colors.ink },
  fieldWrap: { marginTop: 14 },
  fieldLabel: { color: "#334155", fontWeight: "800", marginBottom: 7, fontSize: 13 },
  field: {
    minHeight: 54,
    backgroundColor: "white",
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: colors.ink,
    fontSize: 16,
  },
  fieldHint: { marginTop: 6, color: colors.muted, lineHeight: 18, fontSize: 12 },
  metric: { width: "47%", backgroundColor: "white", borderRadius: 14, padding: 14, borderWidth: 1, borderColor: colors.line },
  metricLabel: { color: colors.muted, fontSize: 11, fontWeight: "800", textTransform: "uppercase", letterSpacing: 0.5 },
  metricValue: { marginTop: 5, fontSize: 21, fontWeight: "800", color: colors.ink },
  metricDetail: { marginTop: 3, color: colors.muted, lineHeight: 17, fontSize: 12 },
  heroMetric: { backgroundColor: colors.ink, borderRadius: 18, padding: 20 },
  heroLabel: { color: "#cbd5e1", fontSize: 11, fontWeight: "800", textTransform: "uppercase", letterSpacing: 0.7 },
  heroValue: { marginTop: 6, fontSize: 42, lineHeight: 46, fontWeight: "800", color: "white" },
  heroDetail: { marginTop: 4, color: "#cbd5e1", lineHeight: 19 },
});
