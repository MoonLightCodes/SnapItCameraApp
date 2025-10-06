import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  View,
  TouchableOpacity,
  StyleSheet,
  Alert,
  Text,
  ScrollView,
} from "react-native";
import { Camera as ExpoCamera, CameraType } from "expo-camera";
import { Ionicons } from "@expo/vector-icons";
import * as Location from "expo-location";
import * as MediaLibrary from "expo-media-library";
import { Storage } from "../utils/storage";
import { AppSettings, LocationData, MediaType } from "../types";
import { useFocusEffect } from "expo-router";

interface CameraViewProps {
  settings: AppSettings;
}

// Video quality mapping
const VIDEO_QUALITY_MAPPING = {
  '720p': ExpoCamera.Constants.VideoQuality['720p'],
  '1080p': ExpoCamera.Constants.VideoQuality['1080p'],
  '4K': ExpoCamera.Constants.VideoQuality['2160p'],
  'auto': ExpoCamera.Constants.VideoQuality['1080p'], // Default to 1080p for auto
};

const CameraView: React.FC<CameraViewProps> = ({ settings }) => {
  const [facing, setFacing] = useState<CameraType>(CameraType.back);
  const [isRecording, setIsRecording] = useState(false);
  const [hasCameraPermission, setHasCameraPermission] = useState<boolean | null>(null);
  const [hasAudioPermission, setHasAudioPermission] = useState<boolean | null>(null);
  const [hasLocationPermission, setHasLocationPermission] = useState<boolean>(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [currentTime, setCurrentTime] = useState<string>("");
  const [currentDate, setCurrentDate] = useState<string>("");
  const [currentLocation, setCurrentLocation] = useState<LocationData | null>(null);
  const [currentAddress, setCurrentAddress] = useState<string>("");
  const [recordingDuration, setRecordingDuration] = useState<number>(0);
  const [cameraKey, setCameraKey] = useState<number>(0);

  const cameraRef = useRef<ExpoCamera>(null);
  const recordingStartTime = useRef<number>(0);
  const timeIntervalRef = useRef<NodeJS.Timeout>();
  const recordingIntervalRef = useRef<NodeJS.Timeout>();
  const locationWatchRef = useRef<Location.LocationSubscription>();
  const isMountedRef = useRef<boolean>(true);

  // Update date and time
  const updateDateTime = useCallback(() => {
    if (!isMountedRef.current) return;
    const now = new Date();
    const timeString =
      settings.timestampFormat === "12h"
        ? now.toLocaleTimeString("en-US", {
            hour12: true,
            hour: "2-digit",
            minute: "2-digit",
          })
        : now.toLocaleTimeString("en-US", {
            hour12: false,
            hour: "2-digit",
            minute: "2-digit",
          });
    const dateString = now.toLocaleDateString("en-US", {
      weekday: "short",
      year: "numeric",
      month: "short",
      day: "numeric",
    });
    setCurrentTime(timeString);
    setCurrentDate(dateString);
  }, [settings.timestampFormat]);

  // Format duration
  const formatRecordingDuration = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, "0")}:${secs
      .toString()
      .padStart(2, "0")}`;
  };

  // Reverse geocode
  const getAddressFromCoords = async (
    location: LocationData
  ): Promise<string> => {
    try {
      const address = await Location.reverseGeocodeAsync({
        latitude: location.latitude,
        longitude: location.longitude,
      });
      if (address.length > 0) {
        const addr = address[0];
        const parts = [];
        if (addr.street) parts.push(addr.street);
        if (addr.city) parts.push(addr.city);
        if (addr.region) parts.push(addr.region);
        if (addr.country) parts.push(addr.country);
        return parts.join(", ");
      }
      return "Unknown location";
    } catch (error) {
      console.error("Error getting address:", error);
      return "Unable to get address";
    }
  };

  // Init camera
  const initializeCamera = useCallback(async () => {
    if (!isMountedRef.current) return;
    console.log("Initializing camera...");
    try {
      setCameraReady(false);
      setIsRecording(false);
      setRecordingDuration(0);

      const { status: cameraStatus } =
        await ExpoCamera.requestCameraPermissionsAsync();
      setHasCameraPermission(cameraStatus === "granted");

      const { status: audioStatus } =
        await ExpoCamera.requestMicrophonePermissionsAsync();
      setHasAudioPermission(audioStatus === "granted");

      if (settings.locationTagging) {
        const { status: locationStatus } =
          await Location.requestForegroundPermissionsAsync();
        setHasLocationPermission(locationStatus === "granted");
        if (locationStatus === "granted") {
          try {
            const location = await Location.getCurrentPositionAsync({
              accuracy: Location.Accuracy.Balanced,
            });
            setCurrentLocation(location.coords);
            const address = await getAddressFromCoords(location.coords);
            setCurrentAddress(address);
          } catch (locationError) {
            console.error("Error getting location:", locationError);
          }

          if (locationWatchRef.current) {
            locationWatchRef.current.remove();
          }
          locationWatchRef.current = await Location.watchPositionAsync(
            {
              accuracy: Location.Accuracy.Balanced,
              timeInterval: 30000,
              distanceInterval: 10,
            },
            (newLocation) => {
              if (isMountedRef.current) {
                setCurrentLocation(newLocation.coords);
                getAddressFromCoords(newLocation.coords).then(
                  setCurrentAddress
                );
              }
            }
          );
        }
      }

      updateDateTime();
      if (timeIntervalRef.current) clearInterval(timeIntervalRef.current);
      timeIntervalRef.current = setInterval(updateDateTime, 1000);

      setCameraKey((prev) => prev + 1);
    } catch (error) {
      console.error("Error initializing camera:", error);
    }
  }, [settings.locationTagging, updateDateTime]);

  // Cleanup
  const cleanup = useCallback(() => {
    if (timeIntervalRef.current) clearInterval(timeIntervalRef.current);
    if (recordingIntervalRef.current)
      clearInterval(recordingIntervalRef.current);
    if (locationWatchRef.current) locationWatchRef.current.remove();
    setCameraReady(false);
    setIsRecording(false);
    setRecordingDuration(0);
  }, []);

  // Focus effect
  useFocusEffect(
    useCallback(() => {
      isMountedRef.current = true;
      initializeCamera();
      return () => {
        isMountedRef.current = false;
        cleanup();
      };
    }, [initializeCamera, cleanup])
  );

  const toggleCameraFacing = () => {
    setFacing((current) =>
      current === CameraType.back ? CameraType.front : CameraType.back
    );
  };

  const takePicture = async () => {
    if (cameraRef.current && cameraReady && isMountedRef.current) {
      try {
        // Use optimized quality for images (0.7 for balance between quality and size)
        const photo = await cameraRef.current.takePictureAsync({
          quality: 0.7,
          exif: true,
          skipProcessing: false, // Enable processing for better optimization
        });
        if (photo?.uri) {
          await Storage.saveMedia({
            uri: photo.uri,
            type: "image",
            duration: 0,
            location: currentLocation,
            address: currentAddress,
            timestamp: new Date().toISOString(),
            resolution: 'Photo',
            date: new Date().toLocaleDateString(),
            time: new Date().toLocaleTimeString(),
          });
          Alert.alert("Success", "Photo saved!", [{ text: "OK" }]);
        }
      } catch (error) {
        console.error("Error taking picture:", error);
        Alert.alert("Error", "Failed to take picture");
      }
    }
  };

  const startRecording = async () => {
    if (
      cameraRef.current &&
      !isRecording &&
      cameraReady &&
      isMountedRef.current
    ) {
      if (!hasAudioPermission) {
        Alert.alert(
          "Microphone Permission Required",
          "This app needs microphone access to record video with audio.",
          [{ text: "OK" }]
        );
        return;
      }
      try {
        console.log("Starting recording...");
        setIsRecording(true);
        setRecordingDuration(0);
        recordingStartTime.current = Date.now();
        recordingIntervalRef.current = setInterval(() => {
          if (isMountedRef.current) setRecordingDuration((prev) => prev + 1);
        }, 1000);

        // Use the selected video resolution
        const videoQuality = VIDEO_QUALITY_MAPPING[settings.videoResolution];
        console.log(`Recording with quality: ${settings.videoResolution} (${videoQuality})`);

        const video = await cameraRef.current.recordAsync({
          quality: videoQuality,
          maxDuration: 300, // 5 minutes max
        });

        if (video?.uri) {
          await handleVideoRecorded(video);
        }
      } catch (error) {
        console.error("Error starting recording:", error);
        Alert.alert("Error", "Failed to start recording");
      }
    }
  };

  const stopRecording = async () => {
    if (cameraRef.current && isRecording) {
      try {
        cameraRef.current.stopRecording();
        setIsRecording(false);
        if (recordingIntervalRef.current)
          clearInterval(recordingIntervalRef.current);
      } catch (error) {
        console.error("Error stopping recording:", error);
      }
    }
  };

  const handleVideoRecorded = async (video: { uri: string }) => {
    if (!video?.uri) return;
    const duration = Math.floor(
      (Date.now() - recordingStartTime.current) / 1000
    );
    try {
      await Storage.saveMedia({
        uri: video.uri,
        type: "video",
        duration,
        location: currentLocation,
        address: currentAddress,
        timestamp: new Date().toISOString(),
        resolution: settings.videoResolution,
        date: new Date().toLocaleDateString(),
        time: new Date().toLocaleTimeString(),
      });
      Alert.alert("Success", "Video saved!", [{ text: "OK" }]);
    } catch (error) {
      console.error("Error saving video:", error);
      Alert.alert("Error", "Failed to save video");
    }
  };

  const handleCameraReady = () => setCameraReady(true);

  // Permissions UI
  if (hasCameraPermission === null || hasAudioPermission === null) {
    return (
      <View style={styles.permissionContainer}>
        <Text style={styles.permissionText}>Requesting permissions...</Text>
        <TouchableOpacity
          style={styles.permissionButton}
          onPress={initializeCamera}
        >
          <Text style={styles.permissionButtonText}>Retry</Text>
        </TouchableOpacity>
      </View>
    );
  }
  if (hasCameraPermission === false) {
    return (
      <View style={styles.permissionContainer}>
        <Text style={styles.permissionText}>
          We need your permission to use the camera
        </Text>
        <TouchableOpacity
          style={styles.permissionButton}
          onPress={initializeCamera}
        >
          <Text style={styles.permissionButtonText}>
            Grant Camera Permission
          </Text>
        </TouchableOpacity>
      </View>
    );
  }
  if (hasAudioPermission === false) {
    return (
      <View style={styles.permissionContainer}>
        <Text style={styles.permissionText}>
          We need microphone access to record videos with audio
        </Text>
        <TouchableOpacity
          style={styles.permissionButton}
          onPress={initializeCamera}
        >
          <Text style={styles.permissionButtonText}>
            Grant Microphone Permission
          </Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ExpoCamera
        key={cameraKey}
        ref={cameraRef}
        style={styles.camera}
        type={facing}
        onCameraReady={handleCameraReady}
      >
        {/* Top Overlay */}
        <View style={styles.topOverlay}>
          <View style={styles.datetimeContainer}>
            <Text style={styles.dateText}>{currentDate}</Text>
            <Text style={styles.timeText}>{currentTime}</Text>
            <Text style={styles.resolutionText}>
              {settings.videoResolution} {settings.defaultMode === 'video' ? 'Video' : 'Photo'}
            </Text>
          </View>
          {isRecording && (
            <View style={styles.recordingContainer}>
              <View style={styles.recordingIndicator}>
                <View style={styles.recordingDot} />
                <Text style={styles.recordingText}>REC</Text>
              </View>
              <Text style={styles.durationText}>
                {formatRecordingDuration(recordingDuration)}
              </Text>
            </View>
          )}
        </View>

        {/* Location Overlay */}
        {settings.locationTagging && currentLocation && (
          <View style={styles.locationOverlay}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.locationScrollContent}
            >
              <View style={styles.locationContainer}>
                <Ionicons name="location" size={16} color="white" />
                <Text style={styles.locationText}>
                  {currentAddress ||
                    `${currentLocation.latitude.toFixed(
                      6
                    )}, ${currentLocation.longitude.toFixed(6)}`}
                </Text>
              </View>
            </ScrollView>
          </View>
        )}

        <View style={styles.controlsContainer}>
          <View style={styles.topControls}>
            <TouchableOpacity
              style={styles.iconButton}
              onPress={toggleCameraFacing}
            >
              <Ionicons name="camera-reverse" size={28} color="white" />
            </TouchableOpacity>
          </View>

          <View style={styles.bottomControls}>
            <View style={styles.captureContainer}>
              {settings.defaultMode === "video" ? (
                <TouchableOpacity
                  style={[
                    styles.videoButton,
                    isRecording && styles.recordingButton,
                  ]}
                  onPress={isRecording ? stopRecording : startRecording}
                  disabled={!cameraReady}
                >
                  <View
                    style={[
                      styles.videoButtonInner,
                      isRecording && styles.recordingButtonInner,
                    ]}
                  />
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  style={styles.photoButton}
                  onPress={takePicture}
                  disabled={!cameraReady}
                >
                  <View style={styles.photoButtonInner} />
                </TouchableOpacity>
              )}
            </View>
          </View>
        </View>
      </ExpoCamera>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  camera: { flex: 1 },
  topOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: "rgba(0,0,0,0.4)",
    paddingTop: 60,
    paddingHorizontal: 20,
    paddingBottom: 10,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  datetimeContainer: { flex: 1 },
  dateText: { color: "white", fontSize: 14, fontWeight: "500" },
  timeText: { color: "white", fontSize: 18, fontWeight: "600" },
  resolutionText: { color: "white", fontSize: 12, fontWeight: "400", marginTop: 4 },
  recordingContainer: {
    alignItems: "center",
    backgroundColor: "rgba(255,0,0,0.3)",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    marginLeft: 10,
  },
  recordingIndicator: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 2,
  },
  recordingDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#ff3b30",
    marginRight: 4,
  },
  recordingText: { color: "white", fontSize: 12, fontWeight: "bold" },
  durationText: { color: "white", fontSize: 14, fontWeight: "bold" },
  locationOverlay: {
    position: "absolute",
    top: 120,
    left: 0,
    right: 0,
    backgroundColor: "rgba(0,0,0,0.4)",
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  locationScrollContent: { flexGrow: 1, justifyContent: "center" },
  locationContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.5)",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    minWidth: "100%",
  },
  locationText: {
    color: "white",
    fontSize: 14,
    marginLeft: 6,
    fontWeight: "500",
    flexShrink: 1,
  },
  permissionContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "black",
    padding: 20,
  },
  permissionText: {
    color: "white",
    fontSize: 18,
    textAlign: "center",
    marginBottom: 20,
  },
  permissionButton: {
    backgroundColor: "#007AFF",
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 8,
  },
  permissionButtonText: { color: "white", fontSize: 16, fontWeight: "bold" },
  controlsContainer: {
    flex: 1,
    backgroundColor: "transparent",
    justifyContent: "space-between",
  },
  topControls: {
    flexDirection: "row",
    justifyContent: "flex-end",
    padding: 20,
    paddingTop: 550,
  },
  bottomControls: {
    bottom: "10%",
    padding: 20,
    paddingBottom: 40,
    alignItems: "center",
    marginBottom: 10,
  },
  captureContainer: { alignItems: "center" },
  iconButton: {
    padding: 12,
    backgroundColor: "rgba(0,0,0,0.3)",
    borderRadius: 50,
  },
  videoButton: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: "rgba(255,255,255,0.3)",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 4,
    borderColor: "white",
  },
  recordingButton: {
    backgroundColor: "rgba(255,0,0,0.3)",
    borderColor: "#ff3b30",
  },
  videoButtonInner: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: "#ff3b30",
  },
  recordingButtonInner: {
    width: 30,
    height: 30,
    borderRadius: 4,
    backgroundColor: "#ff3b30",
  },
  photoButton: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: "rgba(255,255,255,0.3)",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 4,
    borderColor: "white",
  },
  photoButtonInner: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: "white",
  },
});

export default CameraView;