import React from 'react';
import { StyleSheet, View, Switch, SafeAreaView } from 'react-native';
import { Text } from 'react-native';
import { Sun, Moon, User, LogOut, Bell, ChevronRight } from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';
import AnimatedButton from '../components/AnimatedButton';
import * as Haptics from 'expo-haptics';

export default function SettingsScreen({ route }: any) {
  const { theme, toggleTheme } = useTheme();
  const { setAuthToken } = route.params || {};

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <View style={styles.container}>
        <View style={styles.headerContainer}>
          <Text style={[styles.header, { color: theme.text }]}>Settings</Text>
        </View>

        <View style={[styles.section, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.settingRow}>
            <View style={styles.settingLabelContainer}>
              {theme.isDark ? (
                <Moon size={24} color={theme.text} style={styles.settingIcon} />
              ) : (
                <Sun size={24} color={theme.text} style={styles.settingIcon} />
              )}
              <Text style={[styles.settingLabel, { color: theme.text }]}>Dark Mode</Text>
            </View>
            <Switch
              value={theme.isDark}
              onValueChange={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                toggleTheme();
              }}
              trackColor={{ false: '#767577', true: theme.isDark ? '#ffffff' : '#cccccc' }}
              thumbColor={theme.isDark ? '#000' : '#f4f3f4'}
            />
          </View>
        </View>

        <View style={[styles.section, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <AnimatedButton style={styles.settingRow}>
            <View style={styles.settingLabelContainer}>
              <User size={24} color={theme.text} style={styles.settingIcon} />
              <Text style={[styles.settingLabel, { color: theme.text }]}>Account</Text>
            </View>
            <ChevronRight size={20} color={theme.textSecondary} />
          </AnimatedButton>
          <View style={[styles.divider, { backgroundColor: theme.border }]} />
          <AnimatedButton style={styles.settingRow}>
            <View style={styles.settingLabelContainer}>
              <Bell size={24} color={theme.text} style={styles.settingIcon} />
              <Text style={[styles.settingLabel, { color: theme.text }]}>Notifications</Text>
            </View>
            <ChevronRight size={20} color={theme.textSecondary} />
          </AnimatedButton>
        </View>

        <AnimatedButton
          style={[styles.logoutBtn, { backgroundColor: theme.surfaceAlt }]}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            if (setAuthToken) setAuthToken(null);
          }}
        >
          <LogOut size={20} color="#ff4444" />
          <Text style={[styles.logoutText, { color: '#ff4444' }]}>Log Out</Text>
        </AnimatedButton>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  container: { flex: 1, padding: 24 },
  headerContainer: { marginBottom: 40, marginTop: 20 },
  header: { fontSize: 32, fontFamily: 'OpenSans_800ExtraBold', letterSpacing: -1 },
  section: { borderRadius: 24, borderWidth: 1, marginBottom: 24, overflow: 'hidden' },
  settingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 20 },
  settingLabelContainer: { flexDirection: 'row', alignItems: 'center' },
  settingIcon: { marginRight: 16 },
  settingLabel: { fontSize: 16, fontFamily: 'OpenSans_600SemiBold' },
  divider: { height: 1, marginLeft: 60 },
  logoutBtn: { flexDirection: 'row', padding: 20, borderRadius: 24, alignItems: 'center', justifyContent: 'center', gap: 8 },
  logoutText: { fontSize: 16, fontFamily: 'OpenSans_700Bold' },
});
