import React from 'react';
import { StyleSheet, View, Text, Switch, SafeAreaView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import AnimatedButton from '../components/AnimatedButton';
import * as Haptics from 'expo-haptics';

export default function SettingsScreen({ navigation, route }: any) {
  const { theme, toggleTheme } = useTheme();
  const { setAuthToken } = route.params || {};

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <View style={styles.container}>
        <View style={styles.headerContainer}>
          <AnimatedButton onPress={() => navigation.goBack()} style={[styles.backButton, { backgroundColor: theme.surface }]}>
            <Ionicons name="arrow-back" size={24} color={theme.text} />
          </AnimatedButton>
          <Text style={[styles.header, { color: theme.text }]}>Settings</Text>
        </View>

        <View style={[styles.section, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.settingRow}>
            <View style={styles.settingLabelContainer}>
              <Ionicons name="moon" size={24} color={theme.text} style={styles.settingIcon} />
              <Text style={[styles.settingLabel, { color: theme.text }]}>Dark Mode</Text>
            </View>
            <Switch
              value={theme.isDark}
              onValueChange={(val) => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                toggleTheme();
              }}
              trackColor={{ false: '#767577', true: '#81b0ff' }}
              thumbColor={theme.isDark ? '#fff' : '#f4f3f4'}
            />
          </View>
        </View>

        <View style={[styles.section, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <AnimatedButton style={styles.settingRow}>
            <View style={styles.settingLabelContainer}>
              <Ionicons name="person" size={24} color={theme.text} style={styles.settingIcon} />
              <Text style={[styles.settingLabel, { color: theme.text }]}>Account</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={theme.textSecondary} />
          </AnimatedButton>
          <View style={[styles.divider, { backgroundColor: theme.border }]} />
          <AnimatedButton style={styles.settingRow}>
            <View style={styles.settingLabelContainer}>
              <Ionicons name="notifications" size={24} color={theme.text} style={styles.settingIcon} />
              <Text style={[styles.settingLabel, { color: theme.text }]}>Notifications</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={theme.textSecondary} />
          </AnimatedButton>
        </View>

        <AnimatedButton 
          style={[styles.logoutBtn, { backgroundColor: theme.surfaceAlt }]}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            if (setAuthToken) setAuthToken(null);
          }}
        >
          <Text style={[styles.logoutText, { color: '#ff4444' }]}>Log Out</Text>
        </AnimatedButton>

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
  },
  headerContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 40,
    marginTop: 20,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  header: {
    fontSize: 32,
    fontWeight: '800',
    letterSpacing: -1,
    fontFamily: 'OpenSans_700Bold',
  },
  section: {
    borderRadius: 24,
    borderWidth: 1,
    marginBottom: 24,
    overflow: 'hidden',
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 20,
  },
  settingLabelContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  settingIcon: {
    marginRight: 16,
  },
  settingLabel: {
    fontSize: 16,
    fontWeight: '600',
    fontFamily: 'OpenSans_600SemiBold',
  },
  divider: {
    height: 1,
    marginLeft: 60,
  },
  logoutBtn: {
    padding: 20,
    borderRadius: 24,
    alignItems: 'center',
  },
  logoutText: {
    fontSize: 16,
    fontWeight: '700',
    fontFamily: 'OpenSans_700Bold',
  },
});
