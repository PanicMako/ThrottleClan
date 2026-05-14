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
      
      if (res && res.user && res.user.id) {
        if (setAuthToken) {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          setAuthTokenHeader(res.token);
          setAuthToken(res.token);
        }
      } else {
        Alert.alert('Registration Failed', 'Could not create account');
      }
    } catch (e) {
      console.error(e);
      Alert.alert('Registration Failed', 'Could not connect to the server');
    }
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <View style={styles.container}>
        <View style={styles.headerContainer}>
          <Text style={[styles.header, { color: theme.text }]}>Join the Clan</Text>
          <Text style={[styles.subHeader, { color: theme.textSecondary }]}>Create your ThrottleClan account</Text>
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
          <Text style={[styles.footerText, { color: theme.textSecondary }]}>Already have an account? </Text>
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
  headerContainer: {
    marginBottom: 40,
  },
  header: {
    fontSize: 32,
    fontWeight: '800',
    fontFamily: 'OpenSans_800ExtraBold',
    letterSpacing: -1,
    marginBottom: 8,
  },
  subHeader: {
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
    fontWeight: '500',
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
    fontWeight: '700',
    fontFamily: 'OpenSans_700Bold',
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
  },
  footerText: {
    fontSize: 14,
    fontFamily: 'OpenSans_400Regular',
  },
  footerLink: {
    fontSize: 14,
    fontWeight: '700',
    fontFamily: 'OpenSans_700Bold',
  },
});
