import React, { useState, useEffect } from 'react';
import { StyleSheet, View, Text, TextInput, ScrollView, SafeAreaView, Alert, ActivityIndicator, LayoutAnimation, Platform, UIManager, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import { XMLParser } from 'fast-xml-parser';
import * as Haptics from 'expo-haptics';
import { useTheme } from '../context/ThemeContext';
import AnimatedButton from '../components/AnimatedButton';
import { tripService } from '../services/api';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

export default function PlanTripScreen({ navigation }: any) {
  const { theme } = useTheme();
  
  // Using coordinates directly for the OSRM demo to avoid complex geocoding input setup
  // In a real app, users would type addresses, and we'd geocode them to lat/lon first
  const [startPoint, setStartPoint] = useState('77.2090,28.6139'); // Delhi Lon,Lat
  const [endPoint, setEndPoint] = useState('72.8777,19.0760'); // Mumbai Lon,Lat
  const [waypoints, setWaypoints] = useState<string[]>([]);
  const [routeType, setRouteType] = useState('fastest');
  const [isLoading, setIsLoading] = useState(false);
  const [savedTrips, setSavedTrips] = useState<any[]>([]);
  const [startSearchText, setStartSearchText] = useState('Delhi');
  const [endSearchText, setEndSearchText] = useState('Mumbai');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [activeSearchField, setActiveSearchField] = useState<'start' | 'end' | null>(null);

  const fetchAutocomplete = async (text: string, field: 'start' | 'end') => {
    if (text.length < 3) {
      setSearchResults([]);
      setActiveSearchField(null);
      return;
    }
    try {
      const response = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(text)}`);
      const data = await response.json();
      setSearchResults(data.features || []);
      setActiveSearchField(field);
    } catch (error) {
      console.error('Autocomplete error:', error);
    }
  };

  useEffect(() => {
    fetchSavedTrips();
  }, []);

  const fetchSavedTrips = async () => {
    try {
      const trips = await tripService.getUserTrips();
      setSavedTrips(trips);
    } catch (error) {
      console.error('Failed to fetch saved trips:', error);
    }
  };

  const addWaypoint = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setWaypoints([...waypoints, '75.8189,26.9124']); // Jaipur Lon,Lat mock
  };

  const updateWaypoint = (text: string, index: number) => {
    const newWaypoints = [...waypoints];
    newWaypoints[index] = text;
    setWaypoints(newWaypoints);
  };

  const removeWaypoint = (index: number) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    const newWaypoints = [...waypoints];
    newWaypoints.splice(index, 1);
    setWaypoints(newWaypoints);
  };

  const fetchOSRMRoute = async () => {
    try {
      setIsLoading(true);
      const coordinatesString = [startPoint, ...waypoints, endPoint].join(';');
      
      // OSRM Public API
      const url = `https://router.project-osrm.org/route/v1/driving/${coordinatesString}?geometries=geojson&overview=full`;
      
      console.log('OSRM URL:', url);
      const response = await fetch(url);
      const data = await response.json();
      console.log('OSRM Response:', data);

      if (data.code === 'Ok' && data.routes.length > 0) {
        const route = data.routes[0];
        
        // GeoJSON coordinates are [longitude, latitude]
        const formattedCoordinates = route.geometry.coordinates.map((coord: number[]) => ({
          latitude: coord[1],
          longitude: coord[0]
        }));

        const routeData = {
          coordinates: formattedCoordinates,
          type: routeType,
          distance: (route.distance / 1000).toFixed(1) + ' km',
          duration: (route.duration / 3600).toFixed(1) + ' hrs'
        };

        // Save trip to backend
        try {
          await tripService.createTrip({
            title: `Trip to ${endPoint}`,
            description: `Route from ${startPoint} to ${endPoint}`,
            routeData: routeData,
            profileType: routeType,
          });
        } catch (saveError) {
          console.error('Failed to save trip:', saveError);
          // We won't block the user if saving fails
        }

        navigation.navigate('MapTab', { routeData });
      } else {
        Alert.alert('Routing Error', `Could not generate a route. (OSRM Code: ${data.code}). Make sure coordinates are in Lon,Lat format.`);
      }
    } catch (e) {
      Alert.alert('Network Error', 'Failed to connect to routing service.');
    } finally {
      setIsLoading(false);
    }
  };

  const handlePlanRoute = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (!startPoint || !endPoint) {
      Alert.alert('Missing Info', 'Please provide start and end coordinates (Lon,Lat).');
      return;
    }
    fetchOSRMRoute();
  };

  const handleImportGPX = async () => {
    // Keep existing GPX logic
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
            longitude: parseFloat(pt['@_lon'])
          }));

          Alert.alert('GPX Imported', `Loaded ${routeCoordinates.length} waypoints successfully.`);
          
          navigation.navigate('MapTab', { 
            routeData: {
              coordinates: routeCoordinates,
              type: 'gpx',
              distance: 'N/A',
              duration: 'N/A'
            }
          });
        }
      }
    } catch (error) {
      console.error(error);
      Alert.alert('Error', 'Failed to read the GPX file.');
    }
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <ScrollView style={styles.container}>
        <View style={styles.headerContainer}>
          <Text style={[styles.header, { color: theme.text }]}>Plan Trip</Text>
          <AnimatedButton style={[styles.importBtn, { backgroundColor: theme.surfaceAlt }]} onPress={handleImportGPX}>
            <Ionicons name="document-text-outline" size={20} color={theme.text} />
            <Text style={[styles.importText, { color: theme.text }]}>Import GPX</Text>
          </AnimatedButton>
        </View>
        
        <View style={[styles.formContainer, { backgroundColor: theme.surface }]}>
          <View style={[styles.inputGroup, { backgroundColor: theme.background, borderColor: theme.border }]}>
            <View style={styles.iconContainer}>
              <Ionicons name="radio-button-on" size={20} color={theme.text} />
            </View>
            <TextInput 
              style={[styles.input, { color: theme.text }]} 
              placeholder="Search Start Location" 
              placeholderTextColor={theme.textTertiary}
              value={startSearchText}
              onChangeText={(text) => {
                setStartSearchText(text);
                fetchAutocomplete(text, 'start');
              }}
            />
          </View>

          {activeSearchField === 'start' && searchResults.length > 0 && (
            <View style={[styles.dropdown, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              {searchResults.map((result: any, index: number) => (
                <TouchableOpacity
                  key={index}
                  style={styles.dropdownItem}
                  onPress={() => {
                    const [lon, lat] = result.geometry.coordinates;
                    setStartPoint(`${lon},${lat}`);
                    setStartSearchText(result.properties.name || result.properties.city || 'Selected Location');
                    setSearchResults([]);
                    setActiveSearchField(null);
                  }}
                >
                  <Text style={{ color: theme.text, fontFamily: 'OpenSans_400Regular' }}>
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
                <View style={styles.iconContainer}>
                  <Ionicons name="ellipse-outline" size={20} color={theme.textSecondary} />
                </View>
                <TextInput 
                  style={[styles.input, { color: theme.text }]} 
                  placeholder={`Stop ${index + 1} (Lon,Lat)`} 
                  placeholderTextColor={theme.textTertiary}
                  value={wp}
                  onChangeText={(text) => updateWaypoint(text, index)}
                />
                <AnimatedButton onPress={() => removeWaypoint(index)} style={styles.removeBtn}>
                  <Ionicons name="close-circle" size={20} color={theme.textSecondary} />
                </AnimatedButton>
              </View>
              <View style={[styles.timelineLine, { backgroundColor: theme.border }]} />
            </View>
          ))}

          <View style={[styles.inputGroup, { backgroundColor: theme.background, borderColor: theme.border }]}>
            <View style={styles.iconContainer}>
              <Ionicons name="location" size={24} color={theme.text} />
            </View>
            <TextInput 
              style={[styles.input, { color: theme.text }]} 
              placeholder="Search End Location" 
              placeholderTextColor={theme.textTertiary}
              value={endSearchText}
              onChangeText={(text) => {
                setEndSearchText(text);
                fetchAutocomplete(text, 'end');
              }}
            />
          </View>

          {activeSearchField === 'end' && searchResults.length > 0 && (
            <View style={[styles.dropdown, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              {searchResults.map((result: any, index: number) => (
                <TouchableOpacity
                  key={index}
                  style={styles.dropdownItem}
                  onPress={() => {
                    const [lon, lat] = result.geometry.coordinates;
                    setEndPoint(`${lon},${lat}`);
                    setEndSearchText(result.properties.name || result.properties.city || 'Selected Location');
                    setSearchResults([]);
                    setActiveSearchField(null);
                  }}
                >
                  <Text style={{ color: theme.text, fontFamily: 'OpenSans_400Regular' }}>
                    {result.properties.name}{result.properties.city ? `, ${result.properties.city}` : ''}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          <AnimatedButton style={styles.addStopBtn} onPress={addWaypoint}>
            <Ionicons name="add" size={20} color={theme.text} />
            <Text style={[styles.addStopText, { color: theme.text }]}>Add Stop</Text>
          </AnimatedButton>
        </View>

        <Text style={[styles.sectionTitle, { color: theme.text }]}>Routing Algorithm</Text>
        <View style={styles.profileCards}>
          {['fastest', 'winding', 'twisty'].map((type) => {
            const isActive = routeType === type;
            return (
              <AnimatedButton 
                key={type}
                style={[
                  styles.profileCard, 
                  { backgroundColor: theme.surface, borderColor: theme.border },
                  isActive && { backgroundColor: theme.primary, borderColor: theme.primary }
                ]}
                onPress={() => setRouteType(type)}
              >
                <Ionicons 
                  name={type === 'fastest' ? 'flash' : type === 'winding' ? 'git-commit' : 'infinite'} 
                  size={24} 
                  color={isActive ? theme.onPrimary : theme.text} 
                  style={styles.profileIcon}
                />
                <Text style={[
                  styles.profileText, 
                  { color: theme.text },
                  isActive && { color: theme.onPrimary }
                ]}>
                  {type.charAt(0).toUpperCase() + type.slice(1)}
                </Text>
              </AnimatedButton>
            );
          })}
        </View>

        <AnimatedButton 
          style={[styles.planButton, { backgroundColor: theme.primary }]} 
          onPress={handlePlanRoute}
          disabled={isLoading}
          hapticStyle={Haptics.ImpactFeedbackStyle.Medium}
        >
          {isLoading ? (
            <ActivityIndicator color={theme.onPrimary} />
          ) : (
            <>
              <Text style={[styles.planButtonText, { color: theme.onPrimary }]}>Generate Route</Text>
              <Ionicons name="arrow-forward" size={20} color={theme.onPrimary} />
            </>
          )}
         </AnimatedButton>

        <Text style={[styles.sectionTitle, { color: theme.text, marginTop: 40 }]}>Saved Trips</Text>
        {savedTrips.length === 0 ? (
          <Text style={{ color: theme.textSecondary, fontFamily: 'OpenSans_400Regular', marginBottom: 40 }}>No saved trips yet.</Text>
        ) : (
          <View style={{ marginBottom: 40 }}>
            {savedTrips.map((trip) => {
              const routeData = typeof trip.routeData === 'string' ? JSON.parse(trip.routeData) : trip.routeData;
              return (
                <AnimatedButton 
                  key={trip.id}
                  style={[styles.tripCard, { backgroundColor: theme.surface, borderColor: theme.border }]}
                  onPress={() => {
                    navigation.navigate('MapTab', { routeData });
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.tripTitle, { color: theme.text }]}>{trip.title}</Text>
                    <Text style={[styles.tripSubtitle, { color: theme.textSecondary }]}>
                      {routeData.distance} • {routeData.duration}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={20} color={theme.textSecondary} />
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
  tripCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 12,
  },
  tripTitle: {
    fontSize: 16,
    fontWeight: '700',
    fontFamily: 'OpenSans_700Bold',
    marginBottom: 4,
  },
  tripSubtitle: {
    fontSize: 14,
    fontFamily: 'OpenSans_400Regular',
  },
  safeArea: {
    flex: 1,
  },
  container: {
    flex: 1,
    padding: 24,
  },
  headerContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 40,
    marginTop: 20,
  },
  header: {
    fontSize: 32,
    fontWeight: '800',
    fontFamily: 'OpenSans_800ExtraBold',
    letterSpacing: -1,
  },
  importBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  importText: {
    marginLeft: 6,
    fontSize: 14,
    fontWeight: '600',
    fontFamily: 'OpenSans_600SemiBold',
  },
  formContainer: {
    borderRadius: 24,
    padding: 20,
    marginBottom: 40,
  },
  inputGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 16,
    height: 60,
  },
  iconContainer: {
    width: 30,
    alignItems: 'center',
    marginRight: 10,
  },
  input: {
    flex: 1,
    fontSize: 16,
    fontFamily: 'OpenSans_400Regular',
  },
  removeBtn: {
    padding: 10,
  },
  timelineLine: {
    height: 20,
    width: 2,
    marginLeft: 30,
  },
  waypointWrapper: {},
  addStopBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 20,
    marginLeft: 10,
  },
  addStopText: {
    marginLeft: 8,
    fontSize: 16,
    fontWeight: '600',
    fontFamily: 'OpenSans_600SemiBold',
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: '700',
    fontFamily: 'OpenSans_700Bold',
    marginBottom: 20,
  },
  profileCards: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 50,
  },
  profileCard: {
    flex: 1,
    padding: 20,
    borderRadius: 20,
    alignItems: 'center',
    marginHorizontal: 5,
    borderWidth: 1,
  },
  profileIcon: {
    marginBottom: 10,
  },
  profileText: {
    fontSize: 14,
    fontWeight: '600',
    fontFamily: 'OpenSans_600SemiBold',
  },
  planButton: {
    flexDirection: 'row',
    padding: 20,
    borderRadius: 100,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 100, // accommodate pill navbar
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowOffset: { width: 0, height: 10 },
    shadowRadius: 20,
    elevation: 5,
  },
  planButtonText: {
    fontSize: 18,
    fontWeight: '700',
    fontFamily: 'OpenSans_700Bold',
    marginRight: 10,
  },
  dropdown: {
    borderWidth: 1,
    borderRadius: 12,
    marginTop: 4,
    maxHeight: 200,
    overflow: 'hidden',
    zIndex: 1000,
  },
  dropdownItem: {
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(128,128,128,0.2)',
  },
});
