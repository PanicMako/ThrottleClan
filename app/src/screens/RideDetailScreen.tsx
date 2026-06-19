import React, { useState, useEffect } from 'react';
import { StyleSheet, View, ScrollView, SafeAreaView, Alert } from 'react-native';
import { Text } from 'react-native';
import { ArrowLeft, Users, Calendar, MapPin, Clock, Signal, Radio } from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';
import AnimatedButton from '../components/AnimatedButton';
import { rideService } from '../services/api';
import * as Haptics from 'expo-haptics';

export default function RideDetailScreen({ navigation, route }: any) {
  const { theme } = useTheme();
  const { rideId } = route.params || {};

  const [ride, setRide] = useState<any>(null);
  const [isJoined, setIsJoined] = useState(false);
  const [isTracking, setIsTracking] = useState(false);
  const [participants, setParticipants] = useState<any[]>([]);

  useEffect(() => {
    fetchRide();
  }, []);

  const fetchRide = async () => {
    try {
      const data = await rideService.getRide(rideId);
      setRide(data);
      setIsJoined(data.isJoined || false);
      setParticipants(data.participants || []);
    } catch (error) {
      console.error('Failed to fetch ride:', error);
    }
  };

  const handleJoinLeave = async () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      if (isJoined) {
        await rideService.leaveRide(rideId);
        setIsJoined(false);
      } else {
        await rideService.joinRide(rideId);
        setIsJoined(true);
      }
      fetchRide();
    } catch (error) {
      Alert.alert('Error', 'Failed to update ride participation');
    }
  };

  const handleToggleTracking = async () => {
    setIsTracking(!isTracking);
    if (!isTracking) {
      try {
        await rideService.getTracking(rideId);
      } catch (error) {
        console.error('Tracking error:', error);
      }
    }
  };

  if (!ride) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
        <View style={styles.container}>
          <Text style={{ color: theme.textSecondary, fontFamily: 'OpenSans_400Regular' }}>Loading...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <View style={styles.headerBar}>
        <AnimatedButton onPress={() => navigation.goBack()} style={[styles.backBtn, { backgroundColor: theme.surface }]}>
          <ArrowLeft size={24} color={theme.text} />
        </AnimatedButton>
        <Text style={[styles.headerTitle, { color: theme.text }]} numberOfLines={1}>{ride.title}</Text>
      </View>

      <ScrollView style={styles.container}>
        <View style={[styles.infoCard, { backgroundColor: theme.surface }]}>
          <Text style={[styles.description, { color: theme.textSecondary }]}>{ride.description || 'No description'}</Text>

          <View style={styles.detailRow}>
            <Calendar size={18} color={theme.textSecondary} />
            <Text style={[styles.detailText, { color: theme.text }]}>{ride.dateTime || 'Date TBD'}</Text>
          </View>
          <View style={styles.detailRow}>
            <MapPin size={18} color={theme.textSecondary} />
            <Text style={[styles.detailText, { color: theme.text }]}>{ride.startLocation || 'Location TBD'}</Text>
          </View>
          <View style={styles.detailRow}>
            <MapPin size={18} color={theme.textSecondary} />
            <Text style={[styles.detailText, { color: theme.text }]}>{ride.endLocation || 'Location TBD'}</Text>
          </View>
          <View style={styles.detailRow}>
            <Users size={18} color={theme.textSecondary} />
            <Text style={[styles.detailText, { color: theme.text }]}>Max Riders: {ride.maxRiders || 'Unlimited'}</Text>
          </View>
          {ride.difficulty && (
            <View style={[styles.difficultyBadge, {
              backgroundColor: ride.difficulty === 'hard' ? '#ff4444' : ride.difficulty === 'medium' ? '#ffaa00' : '#44bb66',
            }]}>
              <Text style={styles.difficultyText}>{ride.difficulty.toUpperCase()}</Text>
            </View>
          )}
        </View>

        <AnimatedButton
          style={[styles.joinBtn, { backgroundColor: isJoined ? theme.surfaceAlt : theme.primary }]}
          onPress={handleJoinLeave}
          hapticStyle={Haptics.ImpactFeedbackStyle.Medium}
        >
          <Text style={[styles.joinBtnText, { color: isJoined ? '#ff4444' : theme.onPrimary }]}>
            {isJoined ? 'Leave Ride' : 'Join Ride'}
          </Text>
        </AnimatedButton>

        {isJoined && (
          <AnimatedButton
            style={[styles.trackingBtn, { backgroundColor: isTracking ? theme.primary : theme.surface, borderColor: theme.primary, borderWidth: 1 }]}
            onPress={handleToggleTracking}
          >
            <Radio size={20} color={isTracking ? theme.onPrimary : theme.primary} />
            <Text style={[styles.trackingBtnText, { color: isTracking ? theme.onPrimary : theme.primary }]}>
              {isTracking ? 'Stop Live Tracking' : 'Start Live Tracking'}
            </Text>
          </AnimatedButton>
        )}

        {isTracking && (
          <View style={[styles.trackingSection, { backgroundColor: theme.surface }]}>
            <View style={styles.trackingHeader}>
              <Signal size={16} color={theme.primary} />
              <Text style={[styles.trackingTitle, { color: theme.text }]}>Live Tracking Active</Text>
            </View>
            {participants.map((p: any) => (
              <View key={p.id} style={[styles.participantRow, { borderBottomColor: theme.border }]}>
                <View style={[styles.avatar, { backgroundColor: theme.surfaceAlt }]}>
                  <Text style={[styles.avatarText, { color: theme.textSecondary }]}>
                    {(p.name || '?').charAt(0).toUpperCase()}
                  </Text>
                  <View style={[styles.onlineDot, {
                    backgroundColor: p.isOnline ? '#44bb66' : theme.textTertiary,
                    borderColor: theme.background,
                  }]} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.participantName, { color: theme.text }]}>{p.name || 'Unknown'}</Text>
                  <Text style={[styles.participantLocation, { color: theme.textSecondary }]}>
                    {p.lastLocation || 'Location unknown'}
                  </Text>
                </View>
                <View style={[styles.statusBadge, {
                  backgroundColor: p.isOnline ? '#44bb6622' : theme.surfaceAlt,
                }]}>
                  <Text style={[styles.statusText, {
                    color: p.isOnline ? '#44bb66' : theme.textTertiary,
                  }]}>{p.isOnline ? 'Online' : 'Offline'}</Text>
                </View>
              </View>
            ))}
          </View>
        )}

        <Text style={[styles.sectionTitle, { color: theme.text }]}>Participants ({participants.length})</Text>
        {participants.map((p: any) => (
          <View key={p.id} style={[styles.participantRow, { borderBottomColor: theme.border }]}>
            <View style={[styles.avatar, { backgroundColor: theme.surfaceAlt }]}>
              <Text style={[styles.avatarText, { color: theme.textSecondary }]}>
                {(p.name || '?').charAt(0).toUpperCase()}
              </Text>
            </View>
            <Text style={[styles.participantName, { color: theme.text }]}>{p.name || 'Unknown'}</Text>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  container: { flex: 1, padding: 24 },
  headerBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 24, paddingVertical: 12 },
  backBtn: { width: 40, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center', marginRight: 12 },
  headerTitle: { fontSize: 20, fontFamily: 'OpenSans_700Bold', flex: 1 },
  infoCard: { padding: 20, borderRadius: 24, marginBottom: 20 },
  description: { fontSize: 14, fontFamily: 'OpenSans_400Regular', lineHeight: 20, marginBottom: 16 },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
  detailText: { fontSize: 15, fontFamily: 'OpenSans_400Regular' },
  difficultyBadge: { alignSelf: 'flex-start', paddingHorizontal: 16, paddingVertical: 6, borderRadius: 20, marginTop: 8 },
  difficultyText: { color: '#fff', fontSize: 13, fontFamily: 'OpenSans_700Bold' },
  joinBtn: { padding: 18, borderRadius: 100, alignItems: 'center', marginBottom: 12 },
  joinBtnText: { fontSize: 18, fontFamily: 'OpenSans_700Bold' },
  trackingBtn: { flexDirection: 'row', padding: 16, borderRadius: 100, alignItems: 'center', justifyContent: 'center', marginBottom: 20 },
  trackingBtnText: { marginLeft: 8, fontSize: 16, fontFamily: 'OpenSans_700Bold' },
  trackingSection: { padding: 16, borderRadius: 20, marginBottom: 24 },
  trackingHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 16 },
  trackingTitle: { fontSize: 16, fontFamily: 'OpenSans_600SemiBold' },
  sectionTitle: { fontSize: 18, fontFamily: 'OpenSans_700Bold', marginBottom: 16 },
  participantRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, gap: 12 },
  avatar: { width: 40, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center', position: 'relative' },
  avatarText: { fontSize: 16, fontFamily: 'OpenSans_700Bold' },
  onlineDot: { width: 12, height: 12, borderRadius: 6, position: 'absolute', bottom: -2, right: -2, borderWidth: 2 },
  participantName: { fontSize: 15, fontFamily: 'OpenSans_600SemiBold' },
  participantLocation: { fontSize: 12, fontFamily: 'OpenSans_400Regular', marginTop: 2 },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  statusText: { fontSize: 12, fontFamily: 'OpenSans_600SemiBold' },
});
