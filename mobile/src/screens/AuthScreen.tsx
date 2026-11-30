import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { User, Mail, Lock, Building2, Users, ArrowRight } from 'lucide-react-native';
import { api } from '../services/api';
import { colors, cardShadow, softShadow } from '../theme';

interface AuthScreenProps {
  onLogin: (user: any) => void;
}

const GoogleIcon = () => (
  <Svg width={20} height={20} viewBox="0 0 48 48" fill="none">
    <Path
      d="M47.532 24.552c0-1.636-.132-3.2-.396-4.704H24.48v9.02h12.984c-.576 2.964-2.268 5.484-4.812 7.152v5.916h7.776c4.56-4.2 7.104-10.404 7.104-17.384z"
      fill="#4285F4"
    />
    <Path
      d="M24.48 48c6.48 0 11.928-2.148 15.9-5.832l-7.776-5.916c-2.148 1.44-4.908 2.292-8.124 2.292-6.24 0-11.532-4.224-13.428-9.888H3.024v6.12C6.996 42.948 15.168 48 24.48 48z"
      fill="#34A853"
    />
    <Path
      d="M11.052 28.656A14.86 14.86 0 0 1 10.2 24c0-1.62.276-3.204.852-4.656v-6.12H3.024A23.964 23.964 0 0 0 .48 24c0 3.876.924 7.548 2.544 10.776l7.776-6.12h.252z"
      fill="#FBBC05"
    />
    <Path
      d="M24.48 9.456c3.516 0 6.672 1.212 9.156 3.576l6.852-6.852C36.396 2.4 30.96 0 24.48 0 15.168 0 6.996 5.052 3.024 13.224l8.028 6.12c1.896-5.664 7.188-9.888 13.428-9.888z"
      fill="#EA4335"
    />
  </Svg>
);

export const AuthScreen: React.FC<AuthScreenProps> = ({ onLogin }) => {
  const [isLogin, setIsLogin] = useState(true);
  const [loading, setLoading] = useState(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [familyId, setFamilyId] = useState('');

  const handleGoogleLogin = async () => {
    setLoading(true);
    try {
      await api.signInWithGoogle();
    } catch (err: any) {
      Alert.alert('Google Login Error', err?.message || 'Unable to sign in with Google');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async () => {
    if (!email.trim() || !password) {
      Alert.alert('Missing Fields', 'Please enter your email and password.');
      return;
    }
    if (!isLogin && (!name.trim() || !familyId.trim())) {
      Alert.alert('Missing Fields', 'Please enter your full name and group name.');
      return;
    }
    if (password.length < 6) {
      Alert.alert('Invalid Password', 'Password must be at least 6 characters.');
      return;
    }

    setLoading(true);
    try {
      if (isLogin) {
        const user = await api.login({ email: email.trim(), password });
        onLogin(user);
      } else {
        await api.register({
          name: name.trim(),
          email: email.trim(),
          password,
          familyId: familyId.trim(),
        });
        const user = await api.login({ email: email.trim(), password });
        onLogin(user);
      }
    } catch (err: any) {
      Alert.alert('Authentication Error', err?.message || 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Decorative background circles */}
          <View style={styles.bgCircleTop} pointerEvents="none" />
          <View style={styles.bgCircleBottom} pointerEvents="none" />

          <View style={[styles.card, cardShadow]}>
            {/* Header */}
            <View style={styles.header}>
              <View style={styles.logoRing}>
                <View style={styles.logoBadge}>
                  <Building2 size={30} color={colors.white} strokeWidth={2.5} />
                </View>
              </View>
              <Text style={styles.title}>{isLogin ? 'Welcome Back' : 'Get Started'}</Text>
              <Text style={styles.subtitle}>
                {isLogin
                  ? 'Enter your credentials to access your dashboard'
                  : 'Create your family rental group in seconds'}
              </Text>
            </View>

            <View style={styles.body}>
              {/* Sign In / Register Toggle */}
              <View style={styles.toggleContainer}>
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => setIsLogin(true)}
                  style={[styles.toggleBtn, isLogin && styles.toggleBtnActive, isLogin && softShadow]}
                >
                  <Text style={[styles.toggleText, isLogin && styles.toggleTextActive]}>
                    Sign In
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => setIsLogin(false)}
                  style={[styles.toggleBtn, !isLogin && styles.toggleBtnActive, !isLogin && softShadow]}
                >
                  <Text style={[styles.toggleText, !isLogin && styles.toggleTextActive]}>
                    Register
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Google Button */}
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={handleGoogleLogin}
                disabled={loading}
                style={[styles.googleBtn, loading && styles.disabledBtn]}
              >
                <GoogleIcon />
                <Text style={styles.googleBtnText}>Continue with Google</Text>
              </TouchableOpacity>

              {/* Divider */}
              <View style={styles.dividerRow}>
                <View style={styles.dividerLine} />
                <Text style={styles.dividerText}>OR EMAIL</Text>
                <View style={styles.dividerLine} />
              </View>

              {/* Form Fields */}
              <View style={styles.form}>
                {!isLogin && (
                  <>
                    <View style={styles.inputWrapper}>
                      <User size={20} color={colors.slate400} style={styles.inputIcon} />
                      <TextInput
                        style={styles.input}
                        placeholder="Full Name"
                        placeholderTextColor={colors.slate400}
                        value={name}
                        onChangeText={setName}
                        autoCapitalize="words"
                      />
                    </View>
                    <View style={styles.inputWrapper}>
                      <Users size={20} color={colors.slate400} style={styles.inputIcon} />
                      <TextInput
                        style={styles.input}
                        placeholder="Group Name (e.g. Gujjari)"
                        placeholderTextColor={colors.slate400}
                        value={familyId}
                        onChangeText={setFamilyId}
                        autoCapitalize="characters"
                      />
                    </View>
                  </>
                )}

                <View style={styles.inputWrapper}>
                  <Mail size={20} color={colors.slate400} style={styles.inputIcon} />
                  <TextInput
                    style={styles.input}
                    placeholder="Email Address"
                    placeholderTextColor={colors.slate400}
                    value={email}
                    onChangeText={setEmail}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                </View>

                <View style={styles.inputWrapper}>
                  <Lock size={20} color={colors.slate400} style={styles.inputIcon} />
                  <TextInput
                    style={styles.input}
                    placeholder="Password"
                    placeholderTextColor={colors.slate400}
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry
                  />
                </View>

                <TouchableOpacity
                  activeOpacity={0.9}
                  onPress={handleSubmit}
                  disabled={loading}
                  style={[styles.submitBtn, loading && styles.disabledBtn]}
                >
                  {loading ? (
                    <ActivityIndicator color={colors.white} />
                  ) : (
                    <>
                      <Text style={styles.submitBtnText}>
                        {isLogin ? 'Sign In' : 'Create Account'}
                      </Text>
                      <ArrowRight size={20} color={colors.white} />
                    </>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.slate50 },
  flex: { flex: 1 },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 16,
    position: 'relative',
  },
  bgCircleTop: {
    position: 'absolute',
    top: -60,
    left: -60,
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: 'rgba(99, 102, 241, 0.08)',
  },
  bgCircleBottom: {
    position: 'absolute',
    bottom: -60,
    right: -60,
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: 'rgba(59, 130, 246, 0.08)',
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: 36,
    borderWidth: 1,
    borderColor: colors.slate100,
    overflow: 'hidden',
  },
  header: {
    alignItems: 'center',
    paddingTop: 36,
    paddingBottom: 20,
    paddingHorizontal: 24,
    backgroundColor: colors.white,
  },
  logoRing: {
    padding: 4,
    borderRadius: 24,
    backgroundColor: colors.indigo50,
    marginBottom: 18,
  },
  logoBadge: {
    padding: 14,
    backgroundColor: colors.indigo600,
    borderRadius: 20,
  },
  title: {
    fontSize: 28,
    fontWeight: '900',
    color: colors.slate900,
    letterSpacing: -0.5,
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.slate500,
    textAlign: 'center',
  },
  body: {
    paddingHorizontal: 24,
    paddingBottom: 32,
  },
  toggleContainer: {
    flexDirection: 'row',
    backgroundColor: colors.slate100,
    padding: 6,
    borderRadius: 18,
    gap: 8,
    marginBottom: 20,
  },
  toggleBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 14,
    alignItems: 'center',
  },
  toggleBtnActive: {
    backgroundColor: colors.white,
  },
  toggleText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.slate400,
  },
  toggleTextActive: {
    color: colors.slate900,
  },
  googleBtn: {
    height: 54,
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.slate100,
    borderRadius: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    marginBottom: 20,
  },
  googleBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.slate700,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: colors.slate100,
  },
  dividerText: {
    marginHorizontal: 14,
    fontSize: 11,
    fontWeight: '700',
    color: colors.slate400,
    letterSpacing: 1,
  },
  form: {
    gap: 14,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.slate50,
    borderWidth: 2,
    borderColor: colors.slate100,
    borderRadius: 18,
    height: 54,
    paddingHorizontal: 14,
  },
  inputIcon: {
    marginRight: 10,
  },
  input: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    color: colors.slate700,
  },
  submitBtn: {
    height: 54,
    backgroundColor: colors.slate900,
    borderRadius: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    marginTop: 8,
  },
  submitBtnText: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.white,
  },
  disabledBtn: {
    opacity: 0.6,
  },
});

export default AuthScreen;

