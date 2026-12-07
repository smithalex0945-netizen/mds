import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";

/**
 * Stage 12 — approved DriveOps Stitch design tokens (mobile).
 * Warm alabaster background, white surface, carbon ink, cypress primary.
 * Flat, unboxed, radii capped at 8px. Inter is the system font on device;
 * JetBrains Mono is approximated with the platform monospace face for
 * check-in codes and IDs.
 */
export const colors = {
  ink: "#141416",
  ink2: "#1e1e20",
  accent: "#1b4d3e",
  accentDark: "#14382d",
  accentSoft: "#eaf2ee",
  canvas: "#f6f6f4",
  line: "#e4e4e0",
  muted: "#66666b",
  success: "#1e6b3a",
  successSoft: "#eaf4ec",
  warning: "#a14a0a",
  warningSoft: "#fbf1e8",
  danger: "#b91c1c",
  dangerSoft: "#fbefef",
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
      <TextInput {...props} style={[styles.field, style]} placeholderTextColor="#66666b" />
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
  mono: { fontFamily: "monospace" },
  spacer: { height: 14 },
  buttonRow: { flexDirection: "row", gap: 10 },
  flexButton: { flex: 1 },
});

const styles = StyleSheet.create({
  eyebrow: { color: colors.accent, fontWeight: "800", textTransform: "uppercase", fontSize: 11, letterSpacing: 0.8 },
  title: { marginTop: 6, fontSize: 28, lineHeight: 32, fontWeight: "800", color: colors.ink },
  subtitle: { marginTop: 6, color: colors.muted, lineHeight: 21, fontSize: 14 },
  sectionTitle: { marginTop: 24, marginBottom: 10, fontSize: 11, fontWeight: "800", letterSpacing: 0.8, textTransform: "uppercase", color: colors.muted },
  card: { backgroundColor: "white", borderRadius: 8, padding: 18 },
  pill: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: colors.canvas },
  pillGreen: { backgroundColor: colors.successSoft },
  pillAmber: { backgroundColor: colors.warningSoft },
  pillRed: { backgroundColor: colors.dangerSoft },
  pillBlue: { backgroundColor: colors.accentSoft },
  pillDot: { width: 7, height: 7, borderRadius: 999, backgroundColor: "#cfcfc9" },
  dotGreen: { backgroundColor: colors.success },
  dotAmber: { backgroundColor: colors.warning },
  dotRed: { backgroundColor: colors.danger },
  dotBlue: { backgroundColor: colors.accent },
  pillText: { fontSize: 11, fontWeight: "800", color: colors.muted },
  pillTextGreen: { color: colors.success },
  pillTextAmber: { color: colors.warning },
  pillTextRed: { color: colors.danger },
  pillTextBlue: { color: colors.accentDark },
  error: { marginTop: 14, backgroundColor: colors.dangerSoft, borderRadius: 8, padding: 12 },
  errorText: { color: colors.danger, lineHeight: 20, fontWeight: "600" },
  info: { marginTop: 14, backgroundColor: colors.accentSoft, borderRadius: 8, padding: 12 },
  infoText: { color: colors.accentDark, lineHeight: 20, fontWeight: "600" },
  button: {
    minHeight: 54,
    borderRadius: 8,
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
  fieldLabel: { color: colors.ink, fontWeight: "800", marginBottom: 7, fontSize: 13 },
  field: {
    minHeight: 54,
    backgroundColor: "white",
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: colors.ink,
    fontSize: 16,
  },
  fieldHint: { marginTop: 6, color: colors.muted, lineHeight: 18, fontSize: 12 },
  metric: { width: "47%", backgroundColor: "white", borderRadius: 8, padding: 14 },
  metricLabel: { color: colors.muted, fontSize: 11, fontWeight: "800", textTransform: "uppercase", letterSpacing: 0.5 },
  metricValue: { marginTop: 5, fontSize: 21, fontWeight: "800", color: colors.ink },
  metricDetail: { marginTop: 3, color: colors.muted, lineHeight: 17, fontSize: 12 },
  heroMetric: { backgroundColor: colors.accent, borderRadius: 8, padding: 20 },
  heroLabel: { color: "#e4e4e0", fontSize: 11, fontWeight: "800", textTransform: "uppercase", letterSpacing: 0.7 },
  heroValue: { marginTop: 6, fontSize: 42, lineHeight: 46, fontWeight: "800", color: "white" },
  heroDetail: { marginTop: 4, color: "#e4e4e0", lineHeight: 19 },
});
