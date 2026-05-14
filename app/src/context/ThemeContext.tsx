import React, { createContext, useContext, useState, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const lightTheme = {
  background: '#ffffff',
  surface: '#fafafa',
  surfaceAlt: '#f0f0f0',
  text: '#000000',
  textSecondary: '#666666',
  textTertiary: '#999999',
  border: '#eaeaea',
  primary: '#000000',
  onPrimary: '#ffffff',
  isDark: false,
};

export const darkTheme = {
  background: '#000000',
  surface: '#111111',
  surfaceAlt: '#1a1a1a',
  text: '#ffffff',
  textSecondary: '#a0a0a0',
  textTertiary: '#666666',
  border: '#333333',
  primary: '#ffffff',
  onPrimary: '#000000',
  isDark: true,
};

type Theme = typeof lightTheme;

interface ThemeContextType {
  theme: Theme;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextType>({
  theme: lightTheme,
  toggleTheme: () => {},
});

export const useTheme = () => useContext(ThemeContext);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    const loadTheme = async () => {
      const savedTheme = await AsyncStorage.getItem('theme');
      if (savedTheme === 'dark') {
        setIsDark(true);
      }
    };
    loadTheme();
  }, []);

  const toggleTheme = async () => {
    const newValue = !isDark;
    setIsDark(newValue);
    await AsyncStorage.setItem('theme', newValue ? 'dark' : 'light');
  };

  const theme = isDark ? darkTheme : lightTheme;

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};
