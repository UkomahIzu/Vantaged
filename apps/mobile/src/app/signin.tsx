import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';

import { Radius, Spacing, Tokens } from '@/constants/theme';
import { useOwnerMobile } from '@/pages/owner dashboard';

export default function SignInScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { signIn, signInWithGoogle } = useOwnerMobile();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSignIn = async () => {
    setErrorMsg(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setErrorMsg('Please enter both your email address and password.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await signIn(trimmedEmail, password);
      if (!result.ok) {
        const isNetworkErr =
          result.error.toLowerCase().includes('reach') ||
          result.error.toLowerCase().includes('timed out');
        setErrorMsg(
          isNetworkErr
            ? result.error
            : 'Invalid email or password. Please check your credentials and try again.'
        );
        return;
      }
      router.replace('/dashboard');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setErrorMsg(
        'Enter your registered Google email in the Email Address field below, then tap Continue with Google.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const result = await signInWithGoogle(trimmedEmail);
      if (!result.ok) {
        setErrorMsg(result.error);
        return;
      }
      router.replace('/dashboard');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.keyboardContainer}>
      <StatusBar style="dark" />
      <ScrollView
        contentContainerStyle={[
          styles.container,
          {
            paddingTop: insets.top + Spacing[4],
            paddingBottom: Math.max(insets.bottom, Spacing[5]) + Spacing[3],
          },
        ]}
        keyboardShouldPersistTaps="handled">
        {/* Brand Header */}
        <View style={styles.header}>
          <Image
            source={require('@/assets/images/vantaged-measurement-logo.png')}
            style={styles.logo}
            contentFit="contain"
          />
          <Text style={styles.title}>Welcome back</Text>
          <Text style={styles.subtitle}>
            Sign in with your Vantaged Owner account (shared across web &amp; mobile)
          </Text>
        </View>

        {/* Error Banner */}
        {errorMsg && (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>{errorMsg}</Text>
          </View>
        )}

        {/* Google SSO Button */}
        <Pressable
          disabled={submitting}
          style={({ pressed }) => [
            styles.googleButton,
            pressed && styles.googleButtonPressed,
            submitting && { opacity: 0.6 },
          ]}
          onPress={handleGoogleSignIn}
          accessibilityRole="button"
          accessibilityLabel="Continue with Google">
          <Image
            source={require('@/assets/images/google-icon.svg')}
            style={styles.googleIcon}
            contentFit="contain"
          />
          <Text style={styles.googleButtonText}>Continue with Google</Text>
        </Pressable>

        {/* Divider */}
        <View style={styles.dividerRow}>
          <View style={styles.dividerLine} />
          <Text style={styles.dividerText}>or continue with credentials</Text>
          <View style={styles.dividerLine} />
        </View>

        {/* Credentials Form */}
        <View style={styles.form}>
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Email Address</Text>
            <TextInput
              style={styles.input}
              placeholder="name@example.com"
              placeholderTextColor="#A3A0B8"
              value={email}
              onChangeText={(t) => {
                setEmail(t);
                if (errorMsg) setErrorMsg(null);
              }}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              editable={!submitting}
            />
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>Password</Text>
            <TextInput
              style={styles.input}
              placeholder="••••••••"
              placeholderTextColor="#A3A0B8"
              value={password}
              onChangeText={(t) => {
                setPassword(t);
                if (errorMsg) setErrorMsg(null);
              }}
              secureTextEntry
              editable={!submitting}
              onSubmitEditing={handleSignIn}
            />
          </View>

          <Pressable
            disabled={submitting}
            style={({ pressed }) => [
              styles.signInButton,
              pressed && styles.signInButtonPressed,
              submitting && { opacity: 0.7 },
            ]}
            onPress={handleSignIn}
            accessibilityRole="button"
            accessibilityLabel="Sign In">
            {submitting ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.signInButtonText}>Sign In</Text>
            )}
          </Pressable>

          {/* Don't have an account? Sign Up */}
          <View style={styles.signupRow}>
            <Text style={styles.dontHaveText}>Don&apos;t have an account? </Text>
            <Pressable
              onPress={() => router.push('/signup')}
              accessibilityRole="link"
              accessibilityLabel="Sign Up">
              <Text style={styles.signupLinkText}>Sign Up</Text>
            </Pressable>
          </View>

          {/* Back to Welcome */}
          <Pressable style={styles.backButton} onPress={() => router.push('/')}>
            <Text style={styles.backButtonText}>← Back to Welcome</Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  keyboardContainer: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  container: {
    flexGrow: 1,
    paddingHorizontal: Spacing[6],
    justifyContent: 'center',
  },
  header: {
    alignItems: 'center',
    marginBottom: Spacing[4],
  },
  logo: {
    width: 175,
    height: 44,
    marginBottom: Spacing[3],
  },
  title: {
    fontSize: 25,
    fontWeight: '800',
    color: '#261A66',
    marginBottom: 4,
    fontFamily: Platform.select({
      ios: 'Outfit-Bold',
      android: 'Outfit-Bold',
      default: 'Outfit, sans-serif',
    }),
  },
  subtitle: {
    fontSize: 13,
    color: '#7C7894',
    textAlign: 'center',
    maxWidth: 300,
    lineHeight: 18,
    fontFamily: Platform.select({
      ios: 'Outfit',
      android: 'Outfit',
      default: 'Outfit, sans-serif',
    }),
  },
  errorBanner: {
    backgroundColor: '#FFF1F2',
    borderWidth: 1,
    borderColor: '#FECDD3',
    borderRadius: Radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: Spacing[3],
  },
  errorText: {
    color: '#BE123C',
    fontSize: 12.5,
    lineHeight: 17,
    fontFamily: Platform.select({
      ios: 'Outfit-SemiBold',
      android: 'Outfit-SemiBold',
      default: 'Outfit, sans-serif',
    }),
  },
  googleButton: {
    height: 48,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E0EC',
    borderRadius: Radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    marginBottom: Spacing[4],
    shadowColor: '#261A66',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 1,
  },
  googleButtonPressed: {
    backgroundColor: '#F7F7FA',
    transform: [{ scale: 0.99 }],
  },
  googleIcon: {
    width: 19,
    height: 19,
  },
  googleButtonText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#261A66',
    fontFamily: Platform.select({
      ios: 'Outfit-Bold',
      android: 'Outfit-Bold',
      default: 'Outfit, sans-serif',
    }),
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Spacing[4],
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: '#E2E0EC',
  },
  dividerText: {
    paddingHorizontal: 12,
    fontSize: 11.5,
    color: '#A3A0B8',
    fontWeight: '500',
    fontFamily: Platform.select({
      ios: 'Outfit',
      android: 'Outfit',
      default: 'Outfit, sans-serif',
    }),
  },
  form: {
    gap: Spacing[3],
  },
  inputGroup: {
    gap: 5,
  },
  label: {
    fontSize: 11.5,
    color: '#261A66',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    includeFontPadding: false,
    ...(Platform.OS === 'web' ? { fontWeight: '700' as const } : {}),
    fontFamily: Platform.select({
      ios: 'Outfit-Bold',
      android: 'Outfit-Bold',
      default: 'Outfit, sans-serif',
    }),
  },
  input: {
    height: 48,
    borderWidth: 1,
    borderColor: '#E2E0EC',
    borderRadius: Radius.md,
    paddingHorizontal: 14,
    fontSize: 14,
    color: '#261A66',
    backgroundColor: '#F7F7FA',
    fontFamily: Platform.select({
      ios: 'Outfit',
      android: 'Outfit',
      default: 'Outfit, sans-serif',
    }),
  },
  signInButton: {
    backgroundColor: Tokens.color.orange[500],
    height: 50,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: Spacing[2],
    shadowColor: Tokens.color.orange[500],
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 4,
  },
  signInButtonPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.985 }],
  },
  signInButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.2,
    fontFamily: Platform.select({
      ios: 'Outfit-Bold',
      android: 'Outfit-Bold',
      default: 'Outfit, sans-serif',
    }),
  },
  signupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  dontHaveText: {
    color: '#7C7894',
    fontSize: 13,
    fontFamily: Platform.select({
      ios: 'Outfit',
      android: 'Outfit',
      default: 'Outfit, sans-serif',
    }),
  },
  signupLinkText: {
    color: Tokens.color.orange[500],
    fontSize: 13,
    fontWeight: '700',
    fontFamily: Platform.select({
      ios: 'Outfit-Bold',
      android: 'Outfit-Bold',
      default: 'Outfit, sans-serif',
    }),
  },
  backButton: {
    alignItems: 'center',
    paddingVertical: 8,
    marginTop: 2,
  },
  backButtonText: {
    fontSize: 12.5,
    color: '#7C7894',
    fontWeight: '600',
    fontFamily: Platform.select({
      ios: 'Outfit-Medium',
      android: 'Outfit-Medium',
      default: 'Outfit, sans-serif',
    }),
  },
});
