import React, { useState } from 'react';
import { View, ActivityIndicator } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { Map, Route, Users, Settings } from 'lucide-react-native';
import { useFonts, OpenSans_400Regular, OpenSans_600SemiBold, OpenSans_700Bold, OpenSans_800ExtraBold } from '@expo-google-fonts/open-sans';

import MapScreen from './src/screens/MapScreen';
import PlanTripScreen from './src/screens/PlanTripScreen';
import CommunityScreen from './src/screens/CommunityScreen';
import CommunityDetailScreen from './src/screens/CommunityDetailScreen';
import RideDetailScreen from './src/screens/RideDetailScreen';
import ChecklistScreen from './src/screens/ChecklistScreen';
import LoginScreen from './src/screens/LoginScreen';
import RegisterScreen from './src/screens/RegisterScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import { ThemeProvider, useTheme } from './src/context/ThemeContext';

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

function MainTabs({ route }: any) {
  const { theme } = useTheme();
  const { setAuthToken } = route.params || {};

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarShowLabel: false,
        tabBarStyle: {
          backgroundColor: '#000000',
          position: 'absolute',
          bottom: 30,
          left: 40,
          right: 40,
          elevation: 10,
          shadowColor: '#000',
          shadowOpacity: 0.3,
          shadowRadius: 20,
          shadowOffset: { width: 0, height: 10 },
          height: 64,
          borderRadius: 32,
          borderTopWidth: 0,
          paddingBottom: 0,
        },
        tabBarIcon: ({ focused }) => {
          const color = focused ? '#ffffff' : '#666666';
          const size = 24;

          if (route.name === 'MapTab') return <Map size={size} color={color} />;
          if (route.name === 'PlanTab') return <Route size={size} color={color} />;
          if (route.name === 'CommunityTab') return <Users size={size} color={color} />;
          if (route.name === 'SettingsTab') return <Settings size={size} color={color} />;
          return null;
        },
      })}
    >
      <Tab.Screen name="MapTab" component={MapScreen} />
      <Tab.Screen name="PlanTab" component={PlanTripScreen} />
      <Tab.Screen name="CommunityTab" component={CommunityScreen} />
      <Tab.Screen name="SettingsTab" component={SettingsScreen} initialParams={{ setAuthToken }} />
    </Tab.Navigator>
  );
}

function AppNavigator() {
  const [authToken, setAuthToken] = useState<string | null>(null);

  return (
    <NavigationContainer>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        {authToken == null ? (
          <>
            <Stack.Screen
              name="Login"
              component={LoginScreen}
              initialParams={{ setAuthToken }}
            />
            <Stack.Screen
              name="Register"
              component={RegisterScreen}
              initialParams={{ setAuthToken }}
            />
          </>
        ) : (
          <>
            <Stack.Screen name="Main" component={MainTabs} initialParams={{ setAuthToken }} />
            <Stack.Screen name="CommunityDetail" component={CommunityDetailScreen} />
            <Stack.Screen name="RideDetail" component={RideDetailScreen} />
            <Stack.Screen name="Checklist" component={ChecklistScreen} />
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}

export default function App() {
  let [fontsLoaded] = useFonts({
    OpenSans_400Regular,
    OpenSans_600SemiBold,
    OpenSans_700Bold,
    OpenSans_800ExtraBold,
  });

  if (!fontsLoaded) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#000' }}>
        <ActivityIndicator size="large" color="#fff" />
      </View>
    );
  }

  return (
    <ThemeProvider>
      <AppNavigator />
    </ThemeProvider>
  );
}
