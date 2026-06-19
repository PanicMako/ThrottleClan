import React, { useState, useEffect } from 'react';
import { StyleSheet, View, Text, TextInput, ScrollView, SafeAreaView, Alert, ActivityIndicator, TouchableOpacity } from 'react-native';
import { Route, MapPin, Plus, X, FileDown, ArrowRight, Zap, GitFork, Infinity } from 'lucide-react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import { XMLParser } from 'fast-xml-parser';
import * as Haptics from 'expo-haptics';
import { useTheme } from '../context/ThemeContext';
import AnimatedButton from '../components/AnimatedButton';
import { tripService, routingService } from '../services/api';

export default function PlanTripScreen({ navigation }: any) {
  const { theme } = useTheme();

  const [startSearchText, setStartSearchText] = useState('');
  const [endSearchText, setEndSearchText] = useState('');
  const [startPoint, setStartPoint] = useState<{ lat: number; lon: number } | null>(null);
  const [endPoint, setEndPoint] = useState<{ lat: number; lon: number } | null>(null);
  const [waypoints, setWaypoints] = useState<{ lat: number; lon: number }[]>([]);
  const [routeType, setRouteType] = useState('fastest');
  const [isLoading, setIsLoading] = useState(false);
  const [savedTrips, setSavedTrips] = useState<any[]>([]);
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [activeSearchField, setActiveSearchField] = useState<'start' | 'end' | null>(null);

  const fetchAutocomplete = async (text: string) => {
    if (text.length < 3) {
      setSearchResults([]);
      setActiveSearchField(null);
      return;
    }
    try {
      const response = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(text)}`);
      const data = await response.json();
      setSearchResults(data.features || []);
    } catch (error) {
      console.error('Autocomplete error:', error);
    }
  };

  useEffect(() => {
    fetchSavedTrips();
  }, []);

  const parseCoord = (val: string) => {
    const parts = val.split(',').map(Number);
    if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
      return { lon: parts[0], lat: parts[1] };
    }
    return null;
  };

  const fetchSavedTrips = async () => {
    try {
      const trips = await tripService.getTrips();
      setSavedTrips(Array.isArray(trips) ? trips : []);
    } catch (error) {
      console.error('Failed to fetch saved trips:', error);
    }
  };

  const addWaypoint = () => {
    setWaypoints([...waypoints, { lat: 0, lon: 0 }]);
  };

  const updateWaypoint = (index: number, field: 'lat' | 'lon', value: string) => {
    const newWaypoints = [...waypoints];
    newWaypoints[index] = { ...newWaypoints[index], [field]: parseFloat(value) || 0 };
    setWaypoints(newWaypoints);
  };

  const removeWaypoint = (index: number) => {
    const newWaypoints = [...waypoints];
    newWaypoints.splice(index, 1);
    setWaypoints(newWaypoints);
  };

  const handleGenerateRoute = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (!startPoint || !endPoint) {
      Alert.alert('Missing Info', 'Please select start and end locations.');
      return;
    }
    try {
      setIsLoading(true);
      const res = await routingService.getRoute({
        start: { lat: startPoint.lat, lon: startPoint.lon },
        end: { lat: endPoint.lat, lon: endPoint.lon },
        waypoints: waypoints.filter(w => w.lat !== 0 && w.lon !== 0),
        profileType: routeType,
      });

      const routeData = {
        coordinates: res.coordinates.map((c: any) => ({
          latitude: c.lat,
          longitude: c.lon,
        })),
        type: routeType,
        distance: res.distance,
        duration: res.duration,
      };

      try {
        await tripService.createTrip({
          title: `Trip to ${endSearchText || 'Destination'}`,
          description: `Route from ${startSearchText || 'Start'} to ${endSearchText || 'Destination'}`,
          routeData: routeData,
          profileType: routeType,
        });
        fetchSavedTrips();
      } catch (saveError) {
        console.error('Failed to save trip:', saveError);
      }

      navigation.navigate('MapTab', { routeData });
    } catch (e) {
      Alert.alert('Error', 'Failed to generate route.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleImportGPX = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const fileUri = result.assets[0].uri;
        const fileContent = await FileSystem.readAsStringAsync(fileUri);

        const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_' });
        const jsonObj = parser.parse(fileContent);

        if (jsonObj?.gpx?.trk?.trkseg?.trkpt) {
          const points = Array.isArray(jsonObj.gpx.trk.trkseg.trkpt)
            ? jsonObj.gpx.trk.trkseg.trkpt
            : [jsonObj.gpx.trk.trkseg.trkpt];

          const routeCoordinates = points.map((pt: any) => ({
            latitude: parseFloat(pt['@_lat']),
            longitude: parseFloat(pt['@_lon']),
          }));

          Alert.alert('GPX Imported', `Loaded ${routeCoordinates.length} waypoints.`);
          navigation.navigate('MapTab', {
            routeData: {
              coordinates: routeCoordinates,
              type: 'gpx',
              distance: 'N/A',
              duration: 'N/A',
            },
          });
        }
      }
    } catch (error) {
      Alert.alert('Error', 'Failed to read the GPX file.');
    }
  };

  const selectLocation = (result: any, field: 'start' | 'end') => {
    const [lon, lat] = result.geometry.coordinates;
    const point = { lat, lon };
    if (field === 'start') {
      setStartPoint(point);
      setStartSearchText(result.properties.name || result.properties.city || 'Selected');
    } else {
      setEndPoint(point);
      setEndSearchText(result.properties.name || result.properties.city || 'Selected');
    }
    setSearchResults([]);
    setActiveSearchField(null);
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <ScrollView style={styles.container}>
        <View style={styles.headerContainer}>
          <Text style={[styles.header, { color: theme.text }]}>Plan Trip</Text>
          <AnimatedButton style={[styles.importBtn, { backgroundColor: theme.surfaceAlt }]} onPress={handleImportGPX}>
            <FileDown size={20} color={theme.text} />
            <Text style={[styles.importText, { color: theme.text }]}>GPX</Text>
          </AnimatedButton>
        </View>

        <View style={[styles.formContainer, { backgroundColor: theme.surface }]}>
          <View style={[styles.inputGroup, { backgroundColor: theme.background, borderColor: theme.border }]}>
            <MapPin size={20} color={theme.text} style={styles.inputIcon} />
            <TextInput
              style={[styles.input, { color: theme.text }]}
              placeholder="Start Location"
              placeholderTextColor={theme.textTertiary}
              value={startSearchText}
              onFocus={() => setActiveSearchField('start')}
              onChangeText={(text) => {
                setStartSearchText(text);
                setActiveSearchField('start');
                fetchAutocomplete(text);
              }}
            />
          </View>

          {activeSearchField === 'start' && searchResults.length > 0 && (
            <View style={[styles.dropdown, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              {searchResults.map((result: any, index: number) => (
                <TouchableOpacity
                  key={index}
                  style={styles.dropdownItem}
                  onPress={() => selectLocation(result, 'start')}
                >
                  <Text style={{ color: theme.text, fontFamily: 'OpenSans_400Regular', fontSize: 14 }}>
                    {result.properties.name}{result.properties.city ? `, ${result.properties.city}` : ''}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          <View style={[styles.timelineLine, { backgroundColor: theme.border }]} />

          {waypoints.map((wp, index) => (
            <View key={index} style={styles.waypointWrapper}>
              <View style={[styles.inputGroup, { backgroundColor: theme.background, borderColor: theme.border }]}>
                <MapPin size={20} color={theme.textSecondary} style={styles.inputIcon} />
                <TextInput
                  style={[styles.input, { color: theme.text, flex: 0.5 }]}
                  placeholder="Lat"
                  placeholderTextColor={theme.textTertiary}
                  value={wp.lat !== 0 ? String(wp.lat) : ''}
                  onChangeText={(text) => updateWaypoint(index, 'lat', text)}
                  keyboardType="numeric"
                />
                <Text style={[styles.coordSep, { color: theme.textTertiary }]}>,</Text>
                <TextInput
                  style={[styles.input, { color: theme.text, flex: 0.5 }]}
                  placeholder="Lon"
                  placeholderTextColor={theme.textTertiary}
                  value={wp.lon !== 0 ? String(wp.lon) : ''}
                  onChangeText={(text) => updateWaypoint(index, 'lon', text)}
                  keyboardType="numeric"
                />
                <AnimatedButton onPress={() => removeWaypoint(index)} style={styles.removeBtn}>
                  <X size={20} color={theme.textSecondary} />
                </AnimatedButton>
              </View>
              <View style={[styles.timelineLine, { backgroundColor: theme.border }]} />
            </View>
          ))}

          <View style={[styles.inputGroup, { backgroundColor: theme.background, borderColor: theme.border }]}>
            <MapPin size={24} color={theme.text} style={styles.inputIcon} />
            <TextInput
              style={[styles.input, { color: theme.text }]}
              placeholder="End Location"
              placeholderTextColor={theme.textTertiary}
              value={endSearchText}
              onFocus={() => setActiveSearchField('end')}
              onChangeText={(text) => {
                setEndSearchText(text);
                setActiveSearchField('end');
                fetchAutocomplete(text);
              }}
            />
          </View>

          {activeSearchField === 'end' && searchResults.length > 0 && (
            <View style={[styles.dropdown, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              {searchResults.map((result: any, index: number) => (
                <TouchableOpacity
                  key={index}
                  style={styles.dropdownItem}
                  onPress={() => selectLocation(result, 'end')}
                >
                  <Text style={{ color: theme.text, fontFamily: 'OpenSans_400Regular', fontSize: 14 }}>
                    {result.properties.name}{result.properties.city ? `, ${result.properties.city}` : ''}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          <AnimatedButton style={styles.addStopBtn} onPress={addWaypoint}>
            <Plus size={20} color={theme.text} />
            <Text style={[styles.addStopText, { color: theme.text }]}>Add Stop</Text>
          </AnimatedButton>
        </View>

        <Text style={[styles.sectionTitle, { color: theme.text }]}>Routing Algorithm</Text>
        <View style={styles.profileCards}>
          {['fastest', 'winding', 'twisty'].map((type) => {
            const isActive = routeType === type;
            const IconComponent = type === 'fastest' ? Zap : type === 'winding' ? GitFork : Infinity;
            return (
              <AnimatedButton
                key={type}
                style={[
                  styles.profileCard,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                  isActive && { backgroundColor: theme.primary, borderColor: theme.primary },
                ]}
                onPress={() => setRouteType(type)}
              >
                <IconComponent size={24} color={isActive ? theme.onPrimary : theme.text} style={styles.profileIcon} />
                <Text style={[
                  styles.profileText,
                  { color: theme.text },
                  isActive && { color: theme.onPrimary },
                ]}>
                  {type.charAt(0).toUpperCase() + type.slice(1)}
                </Text>
              </AnimatedButton>
            );
          })}
        </View>

        <AnimatedButton
          style={[styles.planButton, { backgroundColor: theme.primary }]}
          onPress={handleGenerateRoute}
          disabled={isLoading}
          hapticStyle={Haptics.ImpactFeedbackStyle.Medium}
        >
          {isLoading ? (
            <ActivityIndicator color={theme.onPrimary} />
          ) : (
            <>
              <Text style={[styles.planButtonText, { color: theme.onPrimary }]}>Generate Route</Text>
              <ArrowRight size={20} color={theme.onPrimary} />
            </>
          )}
        </AnimatedButton>

        <Text style={[styles.sectionTitle, { color: theme.text, marginTop: 40 }]}>Saved Trips</Text>
        {savedTrips.length === 0 ? (
          <Text style={{ color: theme.textSecondary, fontFamily: 'OpenSans_400Regular', marginBottom: 40 }}>No saved trips yet.</Text>
        ) : (
          <View style={{ marginBottom: 40 }}>
            {savedTrips.map((trip: any) => {
              const routeData = typeof trip.routeData === 'string' ? JSON.parse(trip.routeData) : trip.routeData;
              return (
                <AnimatedButton
                  key={trip.id}
                  style={[styles.tripCard, { backgroundColor: theme.surface, borderColor: theme.border }]}
                  onPress={() => navigation.navigate('MapTab', { routeData })}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.tripTitle, { color: theme.text }]}>{trip.title}</Text>
                    <Text style={[styles.tripSubtitle, { color: theme.textSecondary }]}>
                      {routeData.distance} • {routeData.duration}
                    </Text>
                  </View>
                  <ArrowRight size={20} color={theme.textSecondary} />
                </AnimatedButton>
              );
            })}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  container: { flex: 1, padding: 24 },
  headerContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 40,
    marginTop: 20,
  },
  header: { fontSize: 32, fontFamily: 'OpenSans_800ExtraBold', letterSpacing: -1 },
  importBtn: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  importText: { marginLeft: 6, fontSize: 14, fontFamily: 'OpenSans_600SemiBold' },
  formContainer: { borderRadius: 24, padding: 20, marginBottom: 40 },
  inputGroup: { flexDirection: 'row', alignItems: 'center', borderRadius: 16, borderWidth: 1, paddingHorizontal: 16, height: 60 },
  inputIcon: { marginRight: 10 },
  input: { flex: 1, fontSize: 16, fontFamily: 'OpenSans_400Regular' },
  coordSep: { marginHorizontal: 4, fontFamily: 'OpenSans_400Regular' },
  removeBtn: { padding: 10 },
  timelineLine: { height: 20, width: 2, marginLeft: 30 },
  waypointWrapper: {},
  addStopBtn: { flexDirection: 'row', alignItems: 'center', marginTop: 20, marginLeft: 10 },
  addStopText: { marginLeft: 8, fontSize: 16, fontFamily: 'OpenSans_600SemiBold' },
  sectionTitle: { fontSize: 20, fontFamily: 'OpenSans_700Bold', marginBottom: 20 },
  profileCards: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 50 },
  profileCard: { flex: 1, padding: 20, borderRadius: 20, alignItems: 'center', marginHorizontal: 5, borderWidth: 1 },
  profileIcon: { marginBottom: 10 },
  profileText: { fontSize: 14, fontFamily: 'OpenSans_600SemiBold' },
  planButton: {
    flexDirection: 'row', padding: 20, borderRadius: 100, alignItems: 'center', justifyContent: 'center', marginBottom: 100,
    shadowColor: '#000', shadowOpacity: 0.2, shadowOffset: { width: 0, height: 10 }, shadowRadius: 20, elevation: 5,
  },
  planButtonText: { fontSize: 18, fontFamily: 'OpenSans_700Bold', marginRight: 10 },
  dropdown: { borderWidth: 1, borderRadius: 12, marginTop: 4, maxHeight: 200, overflow: 'hidden', zIndex: 1000 },
  dropdownItem: { padding: 12, borderBottomWidth: 1, borderBottomColor: 'rgba(128,128,128,0.2)' },
  tripCard: {
    flexDirection: 'row', alignItems: 'center', padding: 16, borderRadius: 16, borderWidth: 1, marginBottom: 12,
  },
  tripTitle: { fontSize: 16, fontFamily: 'OpenSans_700Bold', marginBottom: 4 },
  tripSubtitle: { fontSize: 14, fontFamily: 'OpenSans_400Regular' },
});
