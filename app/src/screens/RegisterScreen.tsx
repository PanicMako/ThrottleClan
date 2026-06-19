import React, { useState } from 'react';
import { StyleSheet, View, Text, TextInput, SafeAreaView, Alert } from 'react-native';
import { authService, setAuthTokenHeader } from '../services/api';
import { useTheme } from '../context/ThemeContext';
import AnimatedButton from '../components/AnimatedButton';
import * as Haptics from 'expo-haptics';

export default function RegisterScreen({ navigation, route }: any) {
  const { theme } = useTheme();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { setAuthToken } = route.params || {};

  const handleRegister = async () => {
    try {
      if (!name || !email || !password) {
        Alert.alert('Error', 'Please fill in all fields');
        return;
      }
      const res = await authService.register({ name, email, password });
      if (res.token && setAuthToken) {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        setAuthTokenHeader(res.token);
        setAuthToken(res.token);
      } else {
        Alert.alert('Registration Failed', 'Could not create account');
      }
    } catch (e) {
      Alert.alert('Registration Failed', 'Could not connect to the server');
    }
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <View style={styles.container}>
        <View style={styles.brandContainer}>
          <Text style={[styles.brandName, { color: theme.text }]}>THROTTLECLAN</Text>
          <Text style={[styles.tagline, { color: theme.textSecondary }]}>Join the Clan.</Text>
        </View>

        <View style={styles.formContainer}>
          <View style={[styles.inputGroup, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <TextInput
              style={[styles.input, { color: theme.text }]}
              placeholder="Full Name"
              placeholderTextColor={theme.textTertiary}
              value={name}
              onChangeText={setName}
            />
          </View>
          <View style={[styles.inputGroup, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <TextInput
              style={[styles.input, { color: theme.text }]}
              placeholder="Email Address"
              placeholderTextColor={theme.textTertiary}
              autoCapitalize="none"
              keyboardType="email-address"
              value={email}
              onChangeText={setEmail}
            />
          </View>
          <View style={[styles.inputGroup, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <TextInput
              style={[styles.input, { color: theme.text }]}
              placeholder="Password"
              placeholderTextColor={theme.textTertiary}
              secureTextEntry
              value={password}
              onChangeText={setPassword}
            />
          </View>
          <AnimatedButton style={[styles.primaryBtn, { backgroundColor: theme.primary }]} onPress={handleRegister}>
            <Text style={[styles.primaryBtnText, { color: theme.onPrimary }]}>Sign Up</Text>
          </AnimatedButton>
        </View>

        <View style={styles.footer}>
          <AnimatedButton onPress={() => navigation.goBack()}>
            <Text style={[styles.footerLink, { color: theme.text }]}>Log In</Text>
          </AnimatedButton>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  container: {
    flex: 1,
    padding: 24,
    justifyContent: 'center',
  },
  brandContainer: {
    alignItems: 'center',
    marginBottom: 60,
  },
  brandName: {
    fontSize: 36,
    fontFamily: 'OpenSans_800ExtraBold',
    letterSpacing: 2,
    marginBottom: 8,
  },
  tagline: {
    fontSize: 16,
    fontFamily: 'OpenSans_400Regular',
  },
  formContainer: {
    marginBottom: 40,
  },
  inputGroup: {
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 16,
    height: 60,
    marginBottom: 16,
    justifyContent: 'center',
  },
  input: {
    fontSize: 16,
    fontFamily: 'OpenSans_400Regular',
  },
  primaryBtn: {
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowOffset: { width: 0, height: 10 },
    shadowRadius: 20,
    elevation: 5,
  },
  primaryBtnText: {
    fontSize: 18,
    fontFamily: 'OpenSans_700Bold',
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
  },
  footerLink: {
    fontSize: 14,
    fontFamily: 'OpenSans_700Bold',
  },
});
