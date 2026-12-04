import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";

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

export function ErrorBanner({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <View style={styles.error}>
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
      disabled={isDisabled}
      onPress={onPress}
      style={[
        styles.button,
        tone === "primary" && styles.buttonPrimary,
        tone === "dark" && styles.buttonDark,
        tone === "danger" && styles.buttonDanger,
        tone === "secondary" && styles.buttonSecondary,
        isDisabled && styles.buttonDisabled,
      ]}
    >
      {loading ? <ActivityIndicator color={tone === "secondary" ? "#0f172a" : "white"} /> : null}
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

export const uiStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#f8fafc" },
  content: { padding: 20, paddingBottom: 36 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  muted: { color: "#475569", lineHeight: 21 },
  strong: { color: "#0f172a", fontWeight: "800" },
  spacer: { height: 14 },
  buttonRow: { flexDirection: "row", gap: 10 },
  flexButton: { flex: 1 },
});

const styles = StyleSheet.create({
  eyebrow: { color: "#2563eb", fontWeight: "800", textTransform: "uppercase", fontSize: 12, letterSpacing: 0.6 },
  title: { marginTop: 8, fontSize: 30, fontWeight: "800", color: "#0f172a" },
  subtitle: { marginTop: 8, color: "#475569", lineHeight: 21 },
  card: { backgroundColor: "white", borderRadius: 20, padding: 18, borderWidth: 1, borderColor: "#e2e8f0" },
  error: { marginTop: 14, backgroundColor: "#fef2f2", borderColor: "#fecaca", borderWidth: 1, borderRadius: 14, padding: 12 },
  errorText: { color: "#991b1b", lineHeight: 20 },
  info: { marginTop: 14, backgroundColor: "#eff6ff", borderColor: "#bfdbfe", borderWidth: 1, borderRadius: 14, padding: 12 },
  infoText: { color: "#1e40af", lineHeight: 20 },
  button: {
    minHeight: 52,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 13,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
  },
  buttonPrimary: { backgroundColor: "#2563eb" },
  buttonDark: { backgroundColor: "#0f172a" },
  buttonDanger: { backgroundColor: "#dc2626" },
  buttonSecondary: { backgroundColor: "white", borderWidth: 1, borderColor: "#cbd5e1" },
  buttonDisabled: { opacity: 0.55 },
  buttonText: { color: "white", fontSize: 16, fontWeight: "800", textAlign: "center" },
  buttonTextSecondary: { color: "#0f172a" },
  fieldWrap: { marginTop: 14 },
  fieldLabel: { color: "#334155", fontWeight: "700", marginBottom: 7 },
  field: {
    minHeight: 52,
    backgroundColor: "white",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: "#0f172a",
    fontSize: 16,
  },
  fieldHint: { marginTop: 6, color: "#64748b", lineHeight: 18 },
  metric: { width: "47%", backgroundColor: "white", borderRadius: 18, padding: 16, borderWidth: 1, borderColor: "#e2e8f0" },
  metricLabel: { color: "#64748b", fontSize: 12, fontWeight: "800", textTransform: "uppercase" },
  metricValue: { marginTop: 6, fontSize: 22, fontWeight: "800", color: "#0f172a" },
  metricDetail: { marginTop: 4, color: "#64748b", lineHeight: 18 },
});
