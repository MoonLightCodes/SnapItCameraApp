import AsyncStorage from '@react-native-async-storage/async-storage';
import * as MediaLibrary from 'expo-media-library';
import { Platform } from 'react-native';
import { AppSettings, SavedMedia, LocationData, MediaType } from '../types';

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

// Enhanced gallery saving with album support
async function saveToGalleryWithAlbum(mediaUri: string, type: MediaType): Promise<boolean> {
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

    // Create asset
    const asset = await MediaLibrary.createAssetAsync(mediaUri);
    
    // Create or get album
    const albumName = type === 'video' ? 'SnapIt Videos' : 'SnapIt Photos';
    
    try {
      // Try to get existing album
      let album = await MediaLibrary.getAlbumAsync(albumName);
      
      if (!album) {
        // Create new album if it doesn't exist
        album = await MediaLibrary.createAlbumAsync(albumName, asset, false);
      } else {
        // Add to existing album
        await MediaLibrary.addAssetsToAlbumAsync([asset], album, false);
      }
      
      console.log(`${type} saved to gallery album: ${albumName}`);
    } catch (albumError) {
      console.warn('Could not save to album, saving to default gallery:', albumError);
      // If album operations fail, at least the asset is saved to default gallery
    }

    return true;
  } catch (error) {
    console.error(`Error saving ${type} to gallery:`, error);
    return false;
  }
}

export const Storage = {
  // Settings functions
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

  // Media functions - UPDATED for both videos and images
  async getMedia(): Promise<SavedMedia[]> {
    try {
      const media = await AsyncStorage.getItem(MEDIA_KEY);
      const allMedia = media ? JSON.parse(media) : [];
      
      // Return all media with proper typing and fallbacks
      return allMedia.map((item: any) => ({
        ...item,
        date: item.date || new Date(item.createdAt).toLocaleDateString(),
        time: item.time || new Date(item.createdAt).toLocaleTimeString(),
        location: item.location ? (item.location as LocationData) : null,
        address: item.address || null,
      }));
    } catch (error) {
      console.error('Error getting media:', error);
      return [];
    }
  },

  async getVideos(): Promise<SavedMedia[]> {
    try {
      const allMedia = await this.getMedia();
      return allMedia.filter(item => item.type === 'video');
    } catch (error) {
      console.error('Error getting videos:', error);
      return [];
    }
  },

  async getPhotos(): Promise<SavedMedia[]> {
    try {
      const allMedia = await this.getMedia();
      return allMedia.filter(item => item.type === 'image');
    } catch (error) {
      console.error('Error getting photos:', error);
      return [];
    }
  },

  async saveMedia(mediaData: Omit<SavedMedia, 'id' | 'createdAt'>): Promise<string> {
    try {
      const allMediaJson = await AsyncStorage.getItem(MEDIA_KEY);
      const allMedia = allMediaJson ? JSON.parse(allMediaJson) : [];
      
      const newMedia: SavedMedia = {
        ...mediaData,
        id: Date.now().toString(),
        createdAt: new Date().toISOString(),
      };
      
      allMedia.unshift(newMedia); // Add to beginning for newest first
      await AsyncStorage.setItem(MEDIA_KEY, JSON.stringify(allMedia));
      console.log('Media saved successfully:', newMedia.id);
      
      // Save to gallery with album
      saveToGalleryWithAlbum(mediaData.uri, mediaData.type);
      
      return newMedia.id;
    } catch (error) {
      console.error('Error saving media:', error);
      throw error;
    }
  },

  async deleteMedia(id: string): Promise<void> {
    try {
      const allMediaJson = await AsyncStorage.getItem(MEDIA_KEY);
      if (allMediaJson) {
        const allMedia = JSON.parse(allMediaJson);
        const filtered = allMedia.filter((item: SavedMedia) => item.id !== id);
        await AsyncStorage.setItem(MEDIA_KEY, JSON.stringify(filtered));
        console.log('Media deleted:', id);
      }
    } catch (error) {
      console.error('Error deleting media:', error);
    }
  },
};