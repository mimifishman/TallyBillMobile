import { Feather } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import React, { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "@/hooks/useColors";
import { FONT_SIZE, RADIUS, SPACING } from "@/constants/styles";

const API_BASE = `https://${process.env.EXPO_PUBLIC_DOMAIN}`;

export default function ResetPasswordScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { email } = useLocalSearchParams<{ email: string }>();

  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [codeError, setCodeError] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [isPending, setIsPending] = useState(false);
  const [success, setSuccess] = useState(false);

  const handleReset = async () => {
    setCodeError("");
    setPasswordError("");

    if (!code.trim()) { setCodeError("Please enter the code from your email"); return; }
    if (!newPassword) { setPasswordError("Please enter a new password"); return; }
    if (newPassword.length < 8) { setPasswordError("Password must be at least 8 characters"); return; }
    if (newPassword !== confirmPassword) { setPasswordError("Passwords don't match"); return; }

    setIsPending(true);
    try {
      const res = await fetch(`${API_BASE}/api/auth/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, code: code.trim(), newPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg: string = data.error || "Something went wrong. Please try again.";
        if (msg.toLowerCase().includes("code") || msg.toLowerCase().includes("expired")) {
          setCodeError(msg);
        } else if (msg.toLowerCase().includes("password")) {
          setPasswordError(msg);
        } else {
          setCodeError(msg);
        }
        return;
      }
      setSuccess(true);
    } catch {
      setCodeError("Network error. Please check your connection and try again.");
    } finally {
      setIsPending(false);
    }
  };

  if (success) {
    return (
      <View style={[styles.flex, { backgroundColor: colors.background }]}>
        <View style={[styles.successContainer, { paddingTop: insets.top + 40 }]}>
          <View style={[styles.successIcon, { backgroundColor: colors.primarySoft }]}>
            <Feather name="check-circle" size={48} color={colors.primaryText} />
          </View>
          <Text style={[styles.successTitle, { color: colors.foreground }]}>Password Reset!</Text>
          <Text style={[styles.successSub, { color: colors.mutedForeground }]}>
            Your password has been updated. Sign in with your new password.
          </Text>
          <TouchableOpacity
            style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
            onPress={() => router.replace("/(auth)/login")}
            activeOpacity={0.8}
          >
            <Text style={styles.primaryBtnText}>Sign In</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: colors.background }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 20, paddingBottom: insets.bottom + 40 },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.header}>
          <TouchableOpacity
            style={[styles.backBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={() => router.back()}
          
          accessibilityLabel="Go back"
          hitSlop={{ top: 2, bottom: 2, left: 2, right: 2 }}>
            <Feather name="arrow-left" size={20} color={colors.foreground} />
          </TouchableOpacity>
          <Text style={[styles.title, { color: colors.foreground }]}>Reset Password</Text>
          <View style={styles.backBtn} />
        </View>

        <Text style={[styles.sub, { color: colors.mutedForeground }]}>
          We sent a 6-digit code to{" "}
          <Text style={{ color: colors.foreground, fontFamily: "Inter_600SemiBold" }}>
            {email ?? "your email"}
          </Text>
          . Enter it below along with your new password.
        </Text>

        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>Reset Code</Text>
          <View style={[styles.inputWrap, { borderColor: codeError ? colors.destructive : colors.border }]}>
            <Feather name="hash" size={18} color={colors.mutedForeground} />
            <TextInput
              style={[styles.input, { color: colors.foreground }]}
              placeholder="6-digit code"
              placeholderTextColor={colors.mutedForeground}
              value={code}
              onChangeText={(v) => { setCode(v); setCodeError(""); }}
              keyboardType="number-pad"
              autoFocus
              maxLength={6}
              returnKeyType="next"
            />
          </View>
          {!!codeError && (
            <View style={[styles.errorBox, { backgroundColor: colors.destructive + "14", borderColor: colors.destructive + "33" }]}>
              <Feather name="alert-circle" size={15} color={colors.destructive} />
              <Text style={[styles.errorText, { color: colors.destructive }]}>{codeError}</Text>
            </View>
          )}

          <Text style={[styles.fieldLabel, { color: colors.mutedForeground, marginTop: 20 }]}>New Password</Text>
          <View style={[styles.inputWrap, { borderColor: passwordError ? colors.destructive : colors.border }]}>
            <Feather name="lock" size={18} color={colors.mutedForeground} />
            <TextInput
              style={[styles.input, { color: colors.foreground }]}
              placeholder="Min. 8 characters"
              placeholderTextColor={colors.mutedForeground}
              value={newPassword}
              onChangeText={(v) => { setNewPassword(v); setPasswordError(""); }}
              secureTextEntry={!showNew}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <TouchableOpacity onPress={() => setShowNew((v) => !v)} accessibilityLabel={showNew ? "Hide new password" : "Show new password"} hitSlop={{ top: 13, bottom: 13, left: 8, right: 12 }}>
              <Feather name={showNew ? "eye-off" : "eye"} size={18} color={colors.mutedForeground} />
            </TouchableOpacity>
          </View>

          <Text style={[styles.fieldLabel, { color: colors.mutedForeground, marginTop: 16 }]}>Confirm New Password</Text>
          <View style={[styles.inputWrap, { borderColor: passwordError ? colors.destructive : colors.border }]}>
            <Feather name="lock" size={18} color={colors.mutedForeground} />
            <TextInput
              style={[styles.input, { color: colors.foreground }]}
              placeholder="Repeat new password"
              placeholderTextColor={colors.mutedForeground}
              value={confirmPassword}
              onChangeText={(v) => { setConfirmPassword(v); setPasswordError(""); }}
              secureTextEntry={!showConfirm}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="done"
              onSubmitEditing={handleReset}
            />
            <TouchableOpacity onPress={() => setShowConfirm((v) => !v)} accessibilityLabel={showConfirm ? "Hide confirmed password" : "Show confirmed password"} hitSlop={{ top: 13, bottom: 13, left: 8, right: 12 }}>
              <Feather name={showConfirm ? "eye-off" : "eye"} size={18} color={colors.mutedForeground} />
            </TouchableOpacity>
          </View>

          {!!passwordError && (
            <View style={[styles.errorBox, { backgroundColor: colors.destructive + "14", borderColor: colors.destructive + "33" }]}>
              <Feather name="alert-circle" size={15} color={colors.destructive} />
              <Text style={[styles.errorText, { color: colors.destructive }]}>{passwordError}</Text>
            </View>
          )}
        </View>

        <TouchableOpacity
          style={[styles.primaryBtn, { backgroundColor: colors.primary, opacity: isPending ? 0.7 : 1 }]}
          onPress={handleReset}
          disabled={isPending}
          activeOpacity={0.8}
        >
          {isPending ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.primaryBtnText}>Set New Password</Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => router.replace("/(auth)/forgot-password")}
          style={styles.linkBtn}
        >
          <Text style={[styles.linkText, { color: colors.mutedForeground }]}>
            Didn't get a code?{" "}
            <Text style={{ color: colors.primaryText, fontFamily: "Inter_600SemiBold" }}>Resend</Text>
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingHorizontal: SPACING.xl, gap: SPACING.xl },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: SPACING.xs,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontSize: FONT_SIZE.headingSmall, fontFamily: "Inter_700Bold" },
  sub: { fontSize: FONT_SIZE.bodySmall, fontFamily: "Inter_400Regular", lineHeight: 21 }, // TODO: one-off
  card: { borderRadius: RADIUS.md, borderWidth: 1, padding: SPACING.xl },
  fieldLabel: {
    fontSize: FONT_SIZE.footnote,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: 0.5,
    marginBottom: SPACING.sm,
    textTransform: "uppercase",
  },
  inputWrap: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1.5,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 14,
    paddingVertical: 14,
    gap: 10,
  },
  input: { flex: 1, fontSize: FONT_SIZE.body, fontFamily: "Inter_400Regular" },
  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
    marginTop: SPACING.md,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    padding: SPACING.md,
  },
  errorText: { flex: 1, fontSize: FONT_SIZE.caption, fontFamily: "Inter_400Regular" },
  primaryBtn: { borderRadius: RADIUS.md, paddingVertical: SPACING.lg, alignItems: "center" },
  primaryBtnText: { color: "#fff", fontSize: FONT_SIZE.bodyLarge, fontFamily: "Inter_600SemiBold" },
  linkBtn: { alignItems: "center", paddingVertical: SPACING.xs },
  linkText: { fontSize: FONT_SIZE.bodySmall, fontFamily: "Inter_400Regular" },
  successContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: SPACING.xxxl,
    gap: SPACING.lg,
  },
  successIcon: {
    width: 96,
    height: 96,
    borderRadius: 48, // TODO: one-off (circular: half of 96px)
    alignItems: "center",
    justifyContent: "center",
    marginBottom: SPACING.sm,
  },
  successTitle: { fontSize: FONT_SIZE.headingLarge, fontFamily: "Inter_700Bold" },
  successSub: {
    fontSize: FONT_SIZE.body,
    fontFamily: "Inter_400Regular",
    textAlign: "center",
    lineHeight: 22,
  },
});
