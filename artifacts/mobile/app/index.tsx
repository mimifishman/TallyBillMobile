import { Feather } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AutoFocusTextInput } from "@/components/AutoFocusTextInput";
import { useColors } from "@/hooks/useColors";
import { useAuth } from "@/context/AuthContext";
import { FONT_SIZE, RADIUS, SPACING } from "@/constants/styles";
import { WELCOME_SEEN_KEY } from "@/lib/welcome";

export default function IndexScreen() {
  const { user, isLoading, isGuest, guestName, saveGuestName } = useAuth();
  const { prompt } = useLocalSearchParams<{ prompt?: string }>();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [nameInput, setNameInput] = useState("");
  const [showNamePrompt, setShowNamePrompt] = useState(false);
  const inputRef = useRef<TextInput>(null);
  // null until read. Only signed-out first launches look at it: anyone already
  // signed in or using the app as a guest knows how it works.
  const [welcomeSeen, setWelcomeSeen] = useState<boolean | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(WELCOME_SEEN_KEY)
      .then((v) => setWelcomeSeen(v === "1"))
      .catch(() => setWelcomeSeen(true));
  }, []);

  useEffect(() => {
    if (isLoading) return;
    if (!user && !isGuest) {
      if (welcomeSeen === null) return;
      router.replace(welcomeSeen ? "/(auth)/login" : "/welcome");
      return;
    }
    if (prompt === "1" && guestName === null) {
      setShowNamePrompt(true);
    }
  }, [isLoading, user, isGuest, prompt, guestName, welcomeSeen]);

  const handleNameSubmit = async () => {
    await saveGuestName(nameInput.trim());
    setShowNamePrompt(false);
  };

  const handleSkip = async () => {
    await saveGuestName("");
    setShowNamePrompt(false);
  };

  // While loading, and while the effect above sends a signed-out user to
  // login, show the spinner rather than flashing the welcome screen.
  if (isLoading || (!user && !isGuest)) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.primaryText} />
      </View>
    );
  }

  const displayName = user
    ? (user.firstName ?? user.displayName ?? null)
    : (guestName || null);
  const greeting = displayName ? `Welcome, ${displayName}!` : null;

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.background,
          paddingTop: insets.top + 24,
          paddingBottom: insets.bottom + 32,
        },
      ]}
    >
      <View style={styles.hero}>
        {/* Brand mark: the icon asset already carries its own emerald tile,
            so render it full-bleed — no darker frame behind it. */}
        <Image
          source={require("@/assets/images/splash-icon.png")}
          style={styles.logo}
          resizeMode="cover"
        />
        <Text style={[styles.appName, { color: colors.foreground }]}>TallyBill</Text>
        {greeting ? (
          <Text style={[styles.greeting, { color: colors.foreground }]}>{greeting}</Text>
        ) : null}
        <Text style={[styles.tagline, { color: colors.mutedForeground }]}>
          Split bills with friends, effortlessly
        </Text>
      </View>

      <View style={styles.actions}>
        <TouchableOpacity
          style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
          onPress={() => router.replace("/(tabs)/bills")}
          activeOpacity={0.85}
        >
          <Feather name="list" size={18} color="#fff" />
          <Text style={styles.primaryBtnText}>See My Bills</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.secondaryBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
          onPress={() => router.push("/bill/new")}
          activeOpacity={0.85}
        >
          <Feather name="plus-circle" size={18} color={colors.primaryText} />
          <Text style={[styles.secondaryBtnText, { color: colors.primaryText }]}>Add Bill</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.ghostBtn, { borderColor: colors.border }]}
          onPress={() => router.push("/(tabs)/join")}
          activeOpacity={0.85}
        >
          <Feather name="user-plus" size={18} color={colors.foreground} />
          <Text style={[styles.ghostBtnText, { color: colors.foreground }]}>Join Bill</Text>
        </TouchableOpacity>

        {user && (
          <TouchableOpacity
            style={[styles.ghostBtn, { borderColor: colors.border }]}
            onPress={() => router.push("/(tabs)/circles")}
            activeOpacity={0.85}
          >
            <Feather name="plus-circle" size={18} color={colors.foreground} />
            <Text style={[styles.ghostBtnText, { color: colors.foreground }]}>Add Circle</Text>
          </TouchableOpacity>
        )}
      </View>

      {!user && (
        <View style={styles.footer}>
          <TouchableOpacity onPress={() => router.push("/(auth)/login")}>
            <Text style={[styles.footerLink, { color: colors.mutedForeground }]}>
              Already have an account?{" "}
              <Text style={{ color: colors.primaryText }}>Sign in</Text>
            </Text>
          </TouchableOpacity>
        </View>
      )}

      <TouchableOpacity
        style={[styles.settingsBtn, { top: insets.top + 12, backgroundColor: colors.card, borderColor: colors.border }]}
        onPress={() => router.push("/(tabs)/settings")}
        activeOpacity={0.8}
      
      accessibilityLabel="Settings">
        <Feather name="settings" size={20} color={colors.mutedForeground} />
      </TouchableOpacity>

      <Modal visible={showNamePrompt} transparent animationType="fade">
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.background, borderColor: colors.border },
            ]}
          >
            <View style={[styles.modalIconWrap, { backgroundColor: colors.primarySoft }]}>
              <Feather name="user" size={26} color={colors.primaryText} />
            </View>
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>
              What's your name?
            </Text>
            <Text style={[styles.modalSub, { color: colors.mutedForeground }]}>
              We'll use this to identify you on bills you create or join.
            </Text>
            <AutoFocusTextInput
              ref={inputRef}
              style={[
                styles.modalInput,
                {
                  borderColor: nameInput.trim() ? colors.primary : colors.border,
                  color: colors.foreground,
                },
              ]}
              placeholder="First name"
              placeholderTextColor={colors.mutedForeground}
              value={nameInput}
              onChangeText={setNameInput}
              autoCapitalize="words"
              autoCorrect={false}
              returnKeyType="done"
              onSubmitEditing={handleNameSubmit}
              autoFocus
            />
            <TouchableOpacity
              style={[
                styles.modalConfirmBtn,
                { backgroundColor: nameInput.trim() ? colors.primary : colors.muted },
              ]}
              onPress={handleNameSubmit}
              activeOpacity={0.85}
            >
              <Text
                style={[
                  styles.modalConfirmText,
                  { color: nameInput.trim() ? "#fff" : colors.mutedForeground },
                ]}
              >
                Continue
              </Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={handleSkip} style={styles.skipBtn}>
              <Text style={[styles.skipText, { color: colors.mutedForeground }]}>
                Skip for now
              </Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  container: {
    flex: 1,
    paddingHorizontal: SPACING.xl,
    justifyContent: "space-between",
  },
  hero: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: SPACING.md,
  },
  logo: {
    width: 96,
    height: 96,
    borderRadius: RADIUS.xl,
    marginBottom: SPACING.sm,
  },
  appName: {
    fontSize: FONT_SIZE.wordmark,
    fontFamily: "Inter_700Bold",
    letterSpacing: -0.5,
  },
  greeting: {
    fontSize: FONT_SIZE.title,
    fontFamily: "Inter_600SemiBold",
    textAlign: "center",
  },
  tagline: {
    fontSize: FONT_SIZE.body,
    fontFamily: "Inter_400Regular",
    textAlign: "center",
    lineHeight: 22,
  },
  actions: { gap: SPACING.md },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.lg,
  },
  primaryBtnText: {
    color: "#fff",
    fontSize: FONT_SIZE.bodyLarge,
    fontFamily: "Inter_600SemiBold",
  },
  secondaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.lg,
    borderWidth: 1.5,
  },
  secondaryBtnText: {
    fontSize: FONT_SIZE.bodyLarge,
    fontFamily: "Inter_600SemiBold",
  },
  ghostBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.lg,
    borderWidth: 1.5,
  },
  ghostBtnText: {
    fontSize: FONT_SIZE.bodyLarge,
    fontFamily: "Inter_600SemiBold",
  },
  footer: {
    alignItems: "center",
    paddingTop: SPACING.xxl,
  },
  footerLink: {
    fontSize: FONT_SIZE.bodySmall,
    fontFamily: "Inter_400Regular",
  },
  settingsBtn: {
    position: "absolute",
    right: SPACING.xl,
    width: 44,
    height: 44,
    borderRadius: 22, // TODO: one-off (circular: half of 44px)
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    alignItems: "center",
    justifyContent: "center",
    padding: SPACING.xxl,
  },
  modalCard: {
    width: "100%",
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    padding: SPACING.xxl,
    alignItems: "center",
    gap: SPACING.md,
  },
  modalIconWrap: {
    width: 60,
    height: 60,
    borderRadius: RADIUS.md,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: SPACING.xs,
  },
  modalTitle: {
    fontSize: FONT_SIZE.headingSmall,
    fontFamily: "Inter_700Bold",
    textAlign: "center",
  },
  modalSub: {
    fontSize: FONT_SIZE.bodySmall,
    fontFamily: "Inter_400Regular",
    textAlign: "center",
    lineHeight: 20,
  },
  modalInput: {
    width: "100%",
    borderWidth: 1.5,
    borderRadius: RADIUS.sm,
    paddingHorizontal: SPACING.lg,
    paddingVertical: 14,
    fontSize: FONT_SIZE.bodyLarge,
    fontFamily: "Inter_400Regular",
    marginTop: SPACING.xs,
  },
  modalConfirmBtn: {
    width: "100%",
    borderRadius: RADIUS.sm,
    paddingVertical: 15,
    alignItems: "center",
    marginTop: SPACING.xs,
  },
  modalConfirmText: {
    fontSize: FONT_SIZE.bodyLarge,
    fontFamily: "Inter_600SemiBold",
  },
  skipBtn: { paddingVertical: SPACING.sm },
  skipText: {
    fontSize: FONT_SIZE.bodySmall,
    fontFamily: "Inter_400Regular",
  },
});
