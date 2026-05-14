import React, { useState } from 'react';
import { StyleSheet, View, Text, FlatList, SafeAreaView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import AnimatedButton from '../components/AnimatedButton';
import * as Haptics from 'expo-haptics';

const mockRiders = [
  { id: '1', name: 'You', location: 'Near Jaipur', active: true },
  { id: '2', name: 'Rahul', location: '10km ahead', active: true },
  { id: '3', name: 'Priya', location: 'Offline', active: false },
];

export default function GroupTrackingScreen({ navigation }: any) {
  const { theme } = useTheme();
  const [isTracking, setIsTracking] = useState(false);

  const toggleTracking = () => setIsTracking(!isTracking);

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <View style={styles.container}>
        <View style={styles.headerContainer}>
          <AnimatedButton onPress={() => navigation.goBack()} style={[styles.backButton, { backgroundColor: theme.surface }]}>
            <Ionicons name="arrow-back" size={24} color={theme.text} />
          </AnimatedButton>
          <Text style={[styles.header, { color: theme.text }]}>Weekend Ride</Text>
        </View>
        
        <View style={[styles.statusCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.statusHeader}>
            <Ionicons name="radio-outline" size={24} color={isTracking ? theme.primary : theme.textTertiary} />
            <Text style={[styles.statusText, { color: theme.text }]}>
              Live Tracking is {isTracking ? 'ON' : 'OFF'}
            </Text>
          </View>
          <AnimatedButton 
            style={[
              styles.toggleButton, 
              { backgroundColor: theme.primary },
              isTracking && { backgroundColor: theme.background, borderColor: theme.primary, borderWidth: 2 }
            ]}
            onPress={toggleTracking}
            hapticStyle={Haptics.ImpactFeedbackStyle.Medium}
          >
            <Text style={[
              styles.toggleButtonText, 
              { color: theme.onPrimary },
              isTracking && { color: theme.text }
            ]}>
              {isTracking ? 'Stop Sharing Location' : 'Share Location'}
            </Text>
          </AnimatedButton>
        </View>

        <Text style={[styles.subHeader, { color: theme.text }]}>Riders</Text>
        <FlatList
          data={mockRiders}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <View style={[styles.riderCard, { borderBottomColor: theme.border }]}>
              <View style={styles.riderInfo}>
                <View style={[styles.avatarPlaceholder, { backgroundColor: theme.surfaceAlt }]}>
                  <Text style={[styles.avatarText, { color: theme.textSecondary }]}>{item.name.charAt(0)}</Text>
                  <View style={[
                    styles.statusDot, 
                    { borderColor: theme.background },
                    item.active ? { backgroundColor: theme.primary } : { backgroundColor: theme.textTertiary }
                  ]} />
                </View>
                <View>
                  <Text style={[styles.riderName, { color: theme.text }]}>{item.name}</Text>
                  <Text style={[styles.riderLocation, { color: theme.textSecondary }]}>{item.location}</Text>
                </View>
              </View>
              <AnimatedButton style={[styles.pingButton, { backgroundColor: theme.surface }]}>
                <Ionicons name="notifications-outline" size={20} color={theme.text} />
              </AnimatedButton>
            </View>
          )}
        />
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
    fontFamily: 'OpenSans_800ExtraBold',
    letterSpacing: -1,
  },
  statusCard: {
    padding: 24,
    borderRadius: 24,
    marginBottom: 40,
    borderWidth: 1,
  },
  statusHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
  },
  statusText: {
    fontSize: 18,
    fontWeight: '600',
    fontFamily: 'OpenSans_600SemiBold',
    marginLeft: 10,
  },
  toggleButton: {
    paddingVertical: 16,
    borderRadius: 100,
    alignItems: 'center',
  },
  toggleButtonText: {
    fontWeight: '700',
    fontFamily: 'OpenSans_700Bold',
    fontSize: 16,
  },
  subHeader: {
    fontSize: 20,
    fontWeight: '700',
    fontFamily: 'OpenSans_700Bold',
    marginBottom: 20,
  },
  riderCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 16,
    borderBottomWidth: 1,
  },
  riderInfo: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarPlaceholder: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
    position: 'relative',
  },
  avatarText: {
    fontSize: 18,
    fontWeight: '700',
    fontFamily: 'OpenSans_700Bold',
  },
  statusDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    position: 'absolute',
    bottom: -2,
    right: -2,
    borderWidth: 2,
  },
  riderName: {
    fontSize: 16,
    fontWeight: '700',
    fontFamily: 'OpenSans_700Bold',
    marginBottom: 4,
  },
  riderLocation: {
    fontSize: 14,
    fontFamily: 'OpenSans_400Regular',
  },
  pingButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
