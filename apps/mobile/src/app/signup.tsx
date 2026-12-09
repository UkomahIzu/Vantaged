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

export default function SignUpScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { signUp } = useOwnerMobile();

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [nin, setNin] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSignUp = async () => {
    setErrorMsg(null);
    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();

    if (!trimmedName || !trimmedEmail || !password) {
      setErrorMsg('Please fill in your full name, email address, and password.');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('Password must be at least 6 characters long.');
      return;
    }
    if (nin.trim() && nin.trim().length !== 11) {
      setErrorMsg('Please enter a valid 11-digit NIN.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await signUp({
        fullName: trimmedName,
        email: trimmedEmail,
        password,
        phone: phone.trim(),
        countryCode: '+234',
        idMethod: 'NIN',
        idNumber: nin.trim(),
      });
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
            paddingTop: Math.max(insets.top, Spacing[3]) + Spacing[2],
            paddingBottom: Math.max(insets.bottom, Spacing[4]) + Spacing[3],
          },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        {/* Brand Header */}
        <View style={styles.header}>
          <Image
            source={require('../../assets/images/vantaged-measurement-logo.png')}
            style={styles.logo}
            contentFit="contain"
          />
          <Text style={styles.title}>Create your account</Text>
          <Text style={styles.subtitle}>
            Your Vantaged account syncs seamlessly across both web and mobile
          </Text>
        </View>

        {errorMsg && (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>{errorMsg}</Text>
          </View>
        )}

        {/* Form Inputs */}
        <View style={styles.form}>
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Full Name</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. Adebayo Olumide"
              placeholderTextColor="#A3A0B8"
              value={fullName}
              onChangeText={(t) => {
                setFullName(t);
                if (errorMsg) setErrorMsg(null);
              }}
              editable={!submitting}
            />
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>Phone Number</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. 08031234567"
              placeholderTextColor="#A3A0B8"
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              editable={!submitting}
            />
          </View>

          <View style={styles.inputGroup}>
            <View style={styles.labelRow}>
              <Text style={styles.label}>NIN (National Identity Number)</Text>
              <Text style={styles.labelHint}>11 digits</Text>
            </View>
            <TextInput
              style={styles.input}
              placeholder="11-digit NIN (e.g. 12345678901)"
              placeholderTextColor="#A3A0B8"
              value={nin}
              onChangeText={(text) => setNin(text.replace(/[^0-9]/g, '').slice(0, 11))}
              keyboardType="number-pad"
              maxLength={11}
              editable={!submitting}
            />
          </View>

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
              placeholder="At least 6 characters"
              placeholderTextColor="#A3A0B8"
              value={password}
              onChangeText={(t) => {
                setPassword(t);
                if (errorMsg) setErrorMsg(null);
              }}
              secureTextEntry
              editable={!submitting}
              onSubmitEditing={handleSignUp}
            />
          </View>

          <Pressable
            disabled={submitting}
            style={({ pressed }) => [
              styles.signUpButton,
              pressed && styles.signUpButtonPressed,
              submitting && { opacity: 0.7 },
            ]}
            onPress={handleSignUp}
            accessibilityRole="button"
            accessibilityLabel="Sign Up">
            {submitting ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.signUpButtonText}>Create Owner Account</Text>
            )}
          </Pressable>

          {/* Footer Links */}
          <View style={styles.footerLinks}>
            <View style={styles.loginRow}>
              <Text style={styles.alreadyText}>Already have an account? </Text>
              <Pressable
                onPress={() => router.push('/signin')}
                accessibilityRole="link"
                accessibilityLabel="Log In">
                <Text style={styles.loginLinkText}>Log In</Text>
              </Pressable>
            </View>

            <Pressable style={styles.backButton} onPress={() => router.push('/')}>
              <Text style={styles.backButtonText}>← Back to Welcome</Text>
            </Pressable>
          </View>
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
    paddingHorizontal: Spacing[5],
    justifyContent: 'center',
  },
  header: {
    alignItems: 'center',
    marginBottom: 14,
  },
  logo: {
    width: 175,
    height: 44,
    marginBottom: 6,
  },
  title: {
    fontSize: 22,
    color: '#261A66',
    marginBottom: 2,
    includeFontPadding: false,
    ...(Platform.OS === 'web' ? { fontWeight: '800' as const } : {}),
    fontFamily: Platform.select({
      ios: 'Outfit-Bold',
      android: 'Outfit-Bold',
      default: 'Outfit, sans-serif',
    }),
  },
  subtitle: {
    fontSize: 12.5,
    color: '#7C7894',
    textAlign: 'center',
    maxWidth: 290,
    lineHeight: 17,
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
    paddingVertical: 9,
    marginBottom: 12,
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
  form: {
    gap: 10,
  },
  inputGroup: {
    gap: 4,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  label: {
    fontSize: 11,
    color: '#261A66',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    includeFontPadding: false,
    ...(Platform.OS === 'web' ? { fontWeight: '700' as const } : {}),
    fontFamily: Platform.select({
      ios: 'Outfit-Bold',
      android: 'Outfit-Bold',
      default: 'Outfit, sans-serif',
    }),
  },
  labelHint: {
    fontSize: 10,
    color: '#A3A0B8',
    fontFamily: Platform.select({
      ios: 'Outfit',
      android: 'Outfit',
      default: 'Outfit, sans-serif',
    }),
  },
  input: {
    height: 44,
    borderWidth: 1,
    borderColor: '#E2E0EC',
    borderRadius: Radius.md,
    paddingHorizontal: 13,
    fontSize: 13.5,
    color: '#261A66',
    backgroundColor: '#F7F7FA',
    fontFamily: Platform.select({
      ios: 'Outfit',
      android: 'Outfit',
      default: 'Outfit, sans-serif',
    }),
  },
  signUpButton: {
    backgroundColor: Tokens.color.orange[500],
    height: 48,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
    paddingHorizontal: Spacing[4],
    shadowColor: Tokens.color.orange[500],
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 4,
  },
  signUpButtonPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.985 }],
  },
  signUpButtonText: {
    width: '100%',
    textAlign: 'center',
    color: '#FFFFFF',
    fontSize: 15,
    includeFontPadding: false,
    ...(Platform.OS === 'web' ? { fontWeight: '700' as const } : {}),
    fontFamily: Platform.select({
      ios: 'Outfit-Bold',
      android: 'Outfit-Bold',
      default: 'Outfit, sans-serif',
    }),
  },
  footerLinks: {
    gap: 4,
    marginTop: 6,
    alignItems: 'center',
  },
  loginRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  alreadyText: {
    color: '#7C7894',
    fontSize: 12.5,
    fontFamily: Platform.select({
      ios: 'Outfit',
      android: 'Outfit',
      default: 'Outfit, sans-serif',
    }),
  },
  loginLinkText: {
    color: Tokens.color.orange[500],
    fontSize: 12.5,
    ...(Platform.OS === 'web' ? { fontWeight: '700' as const } : {}),
    fontFamily: Platform.select({
      ios: 'Outfit-Bold',
      android: 'Outfit-Bold',
      default: 'Outfit, sans-serif',
    }),
  },
  backButton: {
    alignItems: 'center',
    paddingVertical: 4,
  },
  backButtonText: {
    fontSize: 12,
    color: '#7C7894',
    fontFamily: Platform.select({
      ios: 'Outfit-Medium',
      android: 'Outfit-Medium',
      default: 'Outfit, sans-serif',
    }),
  },
});
