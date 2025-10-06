import AsyncStorage from '@react-native-async-storage/async-storage';
import * as MediaLibrary from 'expo-media-library';
import { Platform } from 'react-native';
import { AppSettings, SavedVideo, LocationData } from '../types';

const SETTINGS_KEY = 'app_settings';
const MEDIA_KEY = 'saved_media';

const defaultSettings: AppSettings = {
  theme: 'system',
  defaultMode: 'video',
  videoResolution: '1080p',
  timestampFormat: '24h',
  timezone: 'device',
  locationTagging: false,
  autoDeleteDays: 0,
};

// Simple gallery saving function - no album management to avoid crashes
async function saveToGallery(mediaUri: string, type: 'video' | 'image'): Promise<boolean> {
  try {
    if (!mediaUri) {
      console.warn('No media URI provided');
      return false;
    }

    // Check permissions
    const { status } = await MediaLibrary.getPermissionsAsync();
    if (status !== 'granted') {
      const { status: newStatus } = await MediaLibrary.requestPermissionsAsync();
      if (newStatus !== 'granted') {
        console.warn('Media library permission denied');
        return false;
      }
    }

    // Simply save to gallery without album management
    await MediaLibrary.createAssetAsync(mediaUri);
    console.log(`${type} saved to gallery successfully`);
    return true;
  } catch (error) {
    console.error(`Error saving ${type} to gallery:`, error);
    return false;
  }
}

export const Storage = {
  // Settings functions (unchanged)
  async getSettings(): Promise<AppSettings> {
    try {
      const settings = await AsyncStorage.getItem(SETTINGS_KEY);
      return settings ? JSON.parse(settings) : defaultSettings;
    } catch (error) {
      console.error('Error getting settings:', error);
      return defaultSettings;
    }
  },

  async saveSettings(settings: AppSettings): Promise<void> {
    try {
      await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch (error) {
      console.error('Error saving settings:', error);
    }
  },

  // Media functions - UPDATED
  async getVideos(): Promise<SavedVideo[]> {
    try {
      const media = await AsyncStorage.getItem(MEDIA_KEY);
      const allMedia = media ? JSON.parse(media) : [];
      
      // Return all videos with proper typing and fallbacks
      return allMedia
        .filter((item: any) => item.type === 'video')
        .map((item: any) => ({
          ...item,
          date: item.date || new Date(item.createdAt).toLocaleDateString(),
          time: item.time || new Date(item.createdAt).toLocaleTimeString(),
          location: item.location ? (item.location as LocationData) : null,
        }));
    } catch (error) {
      console.error('Error getting videos:', error);
      return [];
    }
  },

  async getPhotos(): Promise<SavedVideo[]> {
    try {
      const media = await AsyncStorage.getItem(MEDIA_KEY);
      const allMedia = media ? JSON.parse(media) : [];
      
      // Return all photos with proper typing
      return allMedia
        .filter((item: any) => item.type === 'image')
        .map((item: any) => ({
          ...item,
          date: item.date || new Date(item.createdAt).toLocaleDateString(),
          time: item.time || new Date(item.createdAt).toLocaleTimeString(),
          location: item.location ? (item.location as LocationData) : null,
        }));
    } catch (error) {
      console.error('Error getting photos:', error);
      return [];
    }
  },

  async saveMedia(mediaData: Omit<SavedVideo, 'id' | 'createdAt'>): Promise<string> {
    try {
      const allMediaJson = await AsyncStorage.getItem(MEDIA_KEY);
      const allMedia = allMediaJson ? JSON.parse(allMediaJson) : [];
      
      const newMedia: SavedVideo = {
        ...mediaData,
        id: Date.now().toString(),
        createdAt: new Date().toISOString(),
      };
      
      allMedia.unshift(newMedia); // Add to beginning for newest first
      await AsyncStorage.setItem(MEDIA_KEY, JSON.stringify(allMedia));
      console.log('Media saved successfully:', newMedia.id);
      
      return newMedia.id;
    } catch (error) {
      console.error('Error saving media:', error);
      throw error;
    }
  },

  async deleteVideo(id: string): Promise<void> {
    try {
      const allMediaJson = await AsyncStorage.getItem(MEDIA_KEY);
      if (allMediaJson) {
        const allMedia = JSON.parse(allMediaJson);
        const filtered = allMedia.filter((item: SavedVideo) => item.id !== id);
        await AsyncStorage.setItem(MEDIA_KEY, JSON.stringify(filtered));
        console.log('Video deleted:', id);
      }
    } catch (error) {
      console.error('Error deleting video:', error);
    }
  },
};