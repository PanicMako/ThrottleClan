import React, { useEffect, useState } from 'react';
import { StyleSheet, View, Text, SafeAreaView, Linking } from 'react-native';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import { Ionicons } from '@expo/vector-icons';
import { useRoute } from '@react-navigation/native';
import { useTheme } from '../context/ThemeContext';
import AnimatedButton from '../components/AnimatedButton';
import * as Haptics from 'expo-haptics';

const INDIA_REGION = {
  latitude: 22.0,
  longitude: 79.0,
  latitudeDelta: 30.0,
  longitudeDelta: 30.0,
};

export default function MapScreen({ navigation }: any) {
  const { theme } = useTheme();
  const route = useRoute<any>();
  const [routeCoordinates, setRouteCoordinates] = useState<any[]>([]);
  const [distance, setDistance] = useState('');
  const [duration, setDuration] = useState('');

  useEffect(() => {
    if (route.params?.routeData?.coordinates) {
      setRouteCoordinates(route.params.routeData.coordinates);
      setDistance(route.params.routeData.distance || 'N/A');
      setDuration(route.params.routeData.duration || 'N/A');
    }
  }, [route.params]);
 
  const handleStartNavigation = () => {
    if (routeCoordinates.length > 0) {
      const destination = routeCoordinates[routeCoordinates.length - 1];
      const url = `https://www.google.com/maps/dir/?api=1&destination=${destination.latitude},${destination.longitude}`;
      Linking.openURL(url);
    }
  };

  // Adjust map style based on dark mode
  const currentMapStyle = theme.isDark ? darkMapStyle : lightMapStyle;

  return (
    <View style={styles.container}>
      <MapView
        style={styles.map}
        initialRegion={INDIA_REGION}
        provider={PROVIDER_GOOGLE}
        showsUserLocation={true}
        showsMyLocationButton={false}
        customMapStyle={currentMapStyle}
      >
        {routeCoordinates.length > 0 && (
          <>
            {/* Start Marker */}
            <Marker coordinate={routeCoordinates[0]}>
              <View style={[styles.markerNode, { backgroundColor: theme.primary, borderColor: theme.background }]}>
                <Ionicons name="flag" size={12} color={theme.onPrimary} />
              </View>
            </Marker>
            
            {/* Waypoint Markers (skip first and last if more than 2 points, but wait, OSRM returns hundreds of points for a route! We should only mark the waypoints, not every point in the geometry. For now, since we only have the raw geometry, we will just draw the polyline and maybe start/end markers) */}
            
            {/* End Marker */}
            <Marker coordinate={routeCoordinates[routeCoordinates.length - 1]}>
              <View style={[styles.markerNode, { backgroundColor: theme.primary, borderColor: theme.background }]}>
                <Ionicons name="location" size={12} color={theme.onPrimary} />
              </View>
            </Marker>

            {/* Route Line */}
            <Polyline
              coordinates={routeCoordinates}
              strokeColor={theme.primary}
              strokeWidth={4}
            />
          </>
        )}
      </MapView>

      <SafeAreaView style={styles.overlayContainer}>
        <View style={styles.topBar}>
          <View style={[styles.brandBadge, { backgroundColor: theme.surface }]}>
            <Text style={[styles.brandText, { color: theme.text }]}>THROTTLECLAN</Text>
          </View>
          <AnimatedButton style={[styles.iconButton, { backgroundColor: theme.surface }]}>
            <Ionicons name="options" size={24} color={theme.text} />
          </AnimatedButton>
        </View>

        <View style={styles.bottomBar}>
          {routeCoordinates.length > 0 ? (
            <View style={[styles.tripInfoCard, { backgroundColor: theme.surface }]}>
              <View style={styles.tripStats}>
                <Text style={[styles.statTitle, { color: theme.textSecondary }]}>Distance</Text>
                <Text style={[styles.statValue, { color: theme.text }]}>{distance}</Text>
              </View>
              <View style={styles.tripStats}>
                <Text style={[styles.statTitle, { color: theme.textSecondary }]}>Est. Time</Text>
                <Text style={[styles.statValue, { color: theme.text }]}>{duration}</Text>
              </View>
              <AnimatedButton 
                style={[styles.startRideBtn, { backgroundColor: theme.primary }]}
                hapticStyle={Haptics.ImpactFeedbackStyle.Medium}
                onPress={handleStartNavigation}
              >
                <Text style={[styles.startRideText, { color: theme.onPrimary }]}>Start</Text>
              </AnimatedButton>
            </View>
          ) : (
            <AnimatedButton 
              style={[styles.floatingPlanBtn, { backgroundColor: theme.primary }]}
              onPress={() => navigation.navigate('PlanTab')}
            >
              <Ionicons name="add" size={24} color={theme.onPrimary} />
              <Text style={[styles.floatingPlanText, { color: theme.onPrimary }]}>New Journey</Text>
            </AnimatedButton>
          )}
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  map: {
    ...StyleSheet.absoluteFillObject,
  },
  overlayContainer: {
    flex: 1,
    justifyContent: 'space-between',
    pointerEvents: 'box-none',
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingTop: 20,
    pointerEvents: 'box-none',
  },
  brandBadge: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 100,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 10,
    elevation: 4,
  },
  brandText: {
    fontWeight: '800',
    fontFamily: 'OpenSans_800ExtraBold',
    fontSize: 16,
    letterSpacing: 1,
  },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 10,
    elevation: 4,
  },
  bottomBar: {
    paddingHorizontal: 24,
    paddingBottom: 110, // Avoid pill navbar
    alignItems: 'center',
    pointerEvents: 'box-none',
  },
  floatingPlanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 16,
    borderRadius: 100,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 15,
    shadowOffset: { width: 0, height: 8 },
    elevation: 5,
  },
  floatingPlanText: {
    fontWeight: '700',
    fontFamily: 'OpenSans_700Bold',
    fontSize: 16,
    marginLeft: 8,
  },
  tripInfoCard: {
    width: '100%',
    borderRadius: 24,
    padding: 24,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 10,
  },
  tripStats: {
    alignItems: 'flex-start',
  },
  statTitle: {
    fontSize: 12,
    textTransform: 'uppercase',
    fontFamily: 'OpenSans_600SemiBold',
    letterSpacing: 1,
    marginBottom: 4,
  },
  statValue: {
    fontSize: 18,
    fontWeight: '800',
    fontFamily: 'OpenSans_800ExtraBold',
  },
  startRideBtn: {
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 100,
  },
  startRideText: {
    fontWeight: '700',
    fontFamily: 'OpenSans_700Bold',
  },
  markerNode: {
    width: 24,
    height: 24,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 5,
  },
});

const lightMapStyle = [
  { "elementType": "geometry", "stylers": [{ "color": "#f5f5f5" }] },
  { "elementType": "labels.icon", "stylers": [{ "visibility": "off" }] },
  { "elementType": "labels.text.fill", "stylers": [{ "color": "#616161" }] },
  { "elementType": "labels.text.stroke", "stylers": [{ "color": "#f5f5f5" }] },
  { "featureType": "road", "elementType": "geometry", "stylers": [{ "color": "#ffffff" }] },
  { "featureType": "road.highway", "elementType": "geometry", "stylers": [{ "color": "#dadada" }] },
  { "featureType": "water", "elementType": "geometry", "stylers": [{ "color": "#c9c9c9" }] },
];

const darkMapStyle = [
  { "elementType": "geometry", "stylers": [{ "color": "#212121" }] },
  { "elementType": "labels.icon", "stylers": [{ "visibility": "off" }] },
  { "elementType": "labels.text.fill", "stylers": [{ "color": "#757575" }] },
  { "elementType": "labels.text.stroke", "stylers": [{ "color": "#212121" }] },
  { "featureType": "road", "elementType": "geometry", "stylers": [{ "color": "#2c2c2c" }] },
  { "featureType": "road.highway", "elementType": "geometry", "stylers": [{ "color": "#3c3c3c" }] },
  { "featureType": "water", "elementType": "geometry", "stylers": [{ "color": "#000000" }] },
];
