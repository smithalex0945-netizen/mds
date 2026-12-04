import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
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
      <View style={styles.brand}>
        <Text style={styles.logo}>M</Text>
        <View>
          <Eyebrow>MDS Instructor</Eyebrow>
          <Text style={styles.brandTitle}>Lesson proof, without the paperwork.</Text>
        </View>
      </View>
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
  brand: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: "#0b1f3a", borderRadius: 18, padding: 18, marginBottom: 20 },
  logo: { width: 48, height: 48, borderRadius: 12, backgroundColor: "#0e7c86", color: "white", fontSize: 24, fontWeight: "800", textAlign: "center", lineHeight: 48, overflow: "hidden" },
  brandTitle: { marginTop: 4, color: "white", fontSize: 17, fontWeight: "800", lineHeight: 22 },
  cardTitle: { fontSize: 19, fontWeight: "800", color: "#0b1f3a" },
  note: { marginTop: 16, color: "#64748b", lineHeight: 20 },
});
