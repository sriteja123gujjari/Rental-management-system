import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, ActivityIndicator, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { supabase, api } from './src/services/api';
import { MEMBERS as FALLBACK_MEMBERS, DEFAULT_PREDEFINED_EXPENSES } from './src/const';
import AuthScreen from './src/screens/AuthScreen';
import SetupScreen from './src/screens/SetupScreen';
import DashboardScreen from './src/screens/DashboardScreen';
import { colors } from './src/theme';

export default function App() {
  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [logoutKey, setLogoutKey] = useState(0);

  const [setupStatus, setSetupStatus] = useState<'loading' | 'needed' | 'complete'>('loading');
  const [userMembers, setUserMembers] = useState<string[]>([]);
  const [userExpenses, setUserExpenses] = useState<string[]>([]);
  const [familyId, setFamilyId] = useState<string>('');

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        setUser(null);
        setSetupStatus('loading');
        setUserMembers([]);
        setUserExpenses([]);
        setFamilyId('');
        setLoading(false);
        setLogoutKey((prev) => prev + 1);
        return;
      }

      if (
        event === 'SIGNED_IN' ||
        event === 'TOKEN_REFRESHED' ||
        event === 'INITIAL_SESSION'
      ) {
        setUser(session?.user ?? null);
        setLoading(false);
      }
    });

    const timeout = setTimeout(() => {
      setLoading(false);
    }, 2500);

    return () => {
      subscription.unsubscribe();
      clearTimeout(timeout);
    };
  }, []);

  const checkSetupStatus = useCallback(async (currentUser: any) => {
    if (!currentUser) {
      setSetupStatus('loading');
      return;
    }

    setSetupStatus('loading');

    try {
      const rawFId =
        currentUser.user_metadata?.family_id ||
        currentUser.user_metadata?.familyId ||
        '';
      const fId = rawFId.trim().toUpperCase();
      setFamilyId(fId);

      if (fId) {
        const prefs = await api.getUserSetup(currentUser.id, fId);

        if (prefs && prefs.setup_complete) {
          setUserMembers(prefs.members || []);
          setUserExpenses(prefs.predefined_expenses || []);
          setSetupStatus('complete');
          return;
        }

        const hasExistingData = await api.checkExistingFamilyData(fId);

        if (hasExistingData) {
          await api.saveUserSetup(currentUser.id, fId, {
            members: FALLBACK_MEMBERS,
            predefinedExpenses: DEFAULT_PREDEFINED_EXPENSES,
            setupComplete: true,
          });

          setUserMembers(FALLBACK_MEMBERS);
          setUserExpenses(DEFAULT_PREDEFINED_EXPENSES);
          setSetupStatus('complete');
          return;
        }
      }

      setSetupStatus('needed');
    } catch (err) {
      console.error('Setup check failed:', err);
      setSetupStatus('needed');
    }
  }, []);

  useEffect(() => {
    if (user) {
      checkSetupStatus(user);
    }
  }, [user, checkSetupStatus]);

  const handleLogout = async () => {
    try {
      await supabase.auth.signOut();
    } catch (err) {
      console.error('Error during signOut:', err);
    }
    setUser(null);
    setSetupStatus('loading');
    setUserMembers([]);
    setUserExpenses([]);
    setFamilyId('');
    setLogoutKey((prev) => prev + 1);
  };

  const handleSetupComplete = (
    members: string[],
    expenses: string[],
    newFamilyId: string
  ) => {
    setUserMembers(members);
    setUserExpenses(expenses);
    setFamilyId(newFamilyId);
    setSetupStatus('complete');
  };

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      {loading ? (
        <View style={styles.centerScreen}>
          <ActivityIndicator size="large" color={colors.indigo600} />
        </View>
      ) : !user ? (
        <AuthScreen key={`auth-${logoutKey}`} onLogin={(u) => setUser(u)} />
      ) : setupStatus === 'loading' ? (
        <View style={styles.centerScreen}>
          <ActivityIndicator size="large" color={colors.indigo600} />
          <Text style={styles.setupLoadingText}>Setting up your account...</Text>
        </View>
      ) : setupStatus === 'needed' ? (
        <SetupScreen
          user={user}
          familyId={familyId}
          onSetupComplete={handleSetupComplete}
          onLogout={handleLogout}
        />
      ) : (
        <DashboardScreen
          user={user}
          onLogout={handleLogout}
          userMembers={userMembers}
          predefinedExpenses={userExpenses}
          familyId={familyId}
        />
      )}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  centerScreen: {
    flex: 1,
    backgroundColor: colors.bgGray,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  setupLoadingText: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.slate500,
  },
});
