import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { AppSettings, Theme } from '../types';
import { Storage } from '../utils/storage';
import { useColorScheme } from 'react-native';

interface SettingsContextType {
  settings: AppSettings;
  updateSettings: (newSettings: AppSettings) => void;
  isDark: boolean;
  currentTheme: Theme;
}

const defaultSettings: AppSettings = {
  theme: 'system',
  defaultMode: 'video',
  videoResolution: '1080p',
  timestampFormat: '24h',
  timezone: 'device',
  locationTagging: true,
  autoDeleteDays: 0,
};

const SettingsContext = createContext<SettingsContextType | undefined>(undefined);

export const SettingsProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [settings, setSettings] = useState<AppSettings>(defaultSettings);
  const systemColorScheme = useColorScheme();
  
  const currentTheme = settings.theme === 'system' 
    ? (systemColorScheme || 'light') 
    : settings.theme;
  
  const isDark = currentTheme === 'dark';

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    try {
      const savedSettings = await Storage.getSettings();
      setSettings(savedSettings);
    } catch (error) {
      console.error('Error loading settings:', error);
    }
  };

  const updateSettings = async (newSettings: AppSettings) => {
    try {
      setSettings(newSettings);
      await Storage.saveSettings(newSettings);
    } catch (error) {
      console.error('Error saving settings:', error);
    }
  };

  return (
    <SettingsContext.Provider value={{ settings, updateSettings, isDark, currentTheme }}>
      {children}
    </SettingsContext.Provider>
  );
};

export const useSettings = (): SettingsContextType => {
  const context = useContext(SettingsContext);
  if (context === undefined) {
    throw new Error('useSettings must be used within a SettingsProvider');
  }
  return context;
};