import { useState } from "react";
import { ScrollView, StyleSheet, Text } from "react-native";
import { errorMessage } from "../api/client";
import { AppButton, Card, ErrorBanner, Eyebrow, Field, Subtitle, Title, uiStyles } from "../components/ui";

interface Props {
  onLogin: (email: string, password: string) => Promise<void>;
}

export function LoginScreen({ onLogin }: Props) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function submit() {
    setError("");
    if (!email.trim() || !password) {
      setError("Enter your instructor email and password.");
      return;
    }
    setLoading(true);
    try {
      await onLogin(email, password);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <ScrollView style={uiStyles.screen} contentContainerStyle={uiStyles.content} keyboardShouldPersistTaps="handled">
      <Eyebrow>MDS Instructor</Eyebrow>
      <Title>Sign in</Title>
      <Subtitle>Use your instructor account. GPS tracking starts only after a lesson is started with student check-in.</Subtitle>

      <Card>
        <Text style={styles.cardTitle}>Instructor login</Text>
        <Field
          label="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          placeholder="instructor@example.com"
        />
        <Field
          label="Password"
          value={password}
          onChangeText={setPassword}
          autoCapitalize="none"
          autoComplete="password"
          placeholder="Password"
          secureTextEntry
        />
        <ErrorBanner message={error} />
        <AppButton label="Sign in" loading={loading} onPress={() => void submit()} />
      </Card>

      <Text style={styles.note}>Tokens are stored in the phone secure store. The app does not track location outside active lessons.</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  cardTitle: { fontSize: 19, fontWeight: "800", color: "#0f172a" },
  note: { marginTop: 16, color: "#64748b", lineHeight: 20 },
});
