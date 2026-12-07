import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from "react";
import * as Location from "expo-location";
import { AppState, AppStateStatus } from "react-native";
import { storage } from "@/src/utils/storage";
import { apiFetch } from "@/src/lib/api";
import { useAuth } from "./AuthContext";

const LOCATION_STORAGE_KEY = "brookie_location_preference";

export type LocationSource = "gps" | "manual" | null;

export type Coords = {
  lat: number;
  lng: number;
};

export type LocationContextValue = {
  coords: Coords | null;
  source: LocationSource;
  city: string | null;
  state: string | null;
  loading: boolean;
  permissionStatus: Location.PermissionStatus | null;
  error: string | null;

  // Methods
  useCurrentLocation: () => Promise<boolean>;
  setManualLocation: (city: string, state: string, lat: number, lng: number) => Promise<void>;
  refreshGPS: () => Promise<void>;
  clearLocation: () => Promise<void>;
};

const LocationContext = createContext<LocationContextValue | null>(null);

type SavedPreference = {
  source: LocationSource;
  coords: Coords | null;
  city: string | null;
  state: string | null;
};

export function LocationProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [coords, setCoords] = useState<Coords | null>(null);
  const [source, setSource] = useState<LocationSource>(null);
  const [city, setCity] = useState<string | null>(null);
  const [state, setState] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [permissionStatus, setPermissionStatus] = useState<Location.PermissionStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const appStateRef = useRef<AppStateStatus>(AppState.currentState);

  // Load saved preference on mount
  useEffect(() => {
    (async () => {
      try {
        const saved = await storage.getItem<SavedPreference>(LOCATION_STORAGE_KEY);
        if (saved) {
          setSource(saved.source);
          setCoords(saved.coords);
          setCity(saved.city);
          setState(saved.state);

          // If GPS source, refresh coords but don't block
          if (saved.source === "gps") {
            const perm = await Location.getForegroundPermissionsAsync();
            setPermissionStatus(perm.status);
            if (perm.granted) {
              // Refresh in background
              fetchCurrentPosition().catch(() => {});
            }
          }
        } else if (user?.city) {
          // Fall back to user profile city
          setCity(user.city);
          setState(user.state || null);
          if (user.lat && user.lng) {
            setCoords({ lat: user.lat, lng: user.lng });
          }
        }
      } catch {
        // Silently fail
      } finally {
        setLoading(false);
      }
    })();
  }, [user]);

  // Refresh GPS on app focus (only if source is GPS)
  useEffect(() => {
    const handleAppStateChange = (nextState: AppStateStatus) => {
      if (
        appStateRef.current.match(/inactive|background/) &&
        nextState === "active" &&
        source === "gps"
      ) {
        // App came to foreground with GPS source - refresh position
        fetchCurrentPosition().catch(() => {});
      }
      appStateRef.current = nextState;
    };

    const subscription = AppState.addEventListener("change", handleAppStateChange);
    return () => subscription.remove();
  }, [source]);

  // Save preference whenever it changes
  const savePreference = useCallback(async (pref: SavedPreference) => {
    await storage.setItem(LOCATION_STORAGE_KEY, pref);
    // Also update backend if user is logged in
    if (pref.coords) {
      try {
        await apiFetch("/users/me", {
          method: "PUT",
          body: {
            lat: pref.coords.lat,
            lng: pref.coords.lng,
            city: pref.city,
            state: pref.state,
            location_preference: pref.source,
          },
        });
      } catch {
        // Backend update is best-effort
      }
    }
  }, []);

  const fetchCurrentPosition = useCallback(async (): Promise<Coords | null> => {
    try {
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const newCoords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      setCoords(newCoords);
      setError(null);

      // Reverse geocode to get city/state
      try {
        const [place] = await Location.reverseGeocodeAsync({
          latitude: newCoords.lat,
          longitude: newCoords.lng,
        });
        if (place) {
          const newCity = place.city || place.subregion || null;
          const newState = place.region || null;
          setCity(newCity);
          setState(newState);
          return newCoords;
        }
      } catch {
        // Reverse geocode failed - keep coords without city
      }
      return newCoords;
    } catch (e: any) {
      setError("Unable to get current location");
      return null;
    }
  }, []);

  const useCurrentLocation = useCallback(async (): Promise<boolean> => {
    setLoading(true);
    setError(null);

    try {
      // Check/request permission
      let perm = await Location.getForegroundPermissionsAsync();
      if (!perm.granted) {
        perm = await Location.requestForegroundPermissionsAsync();
      }
      setPermissionStatus(perm.status);

      if (!perm.granted) {
        setError(perm.canAskAgain ? "Location permission required" : "Location permission denied");
        setLoading(false);
        return false;
      }

      // Get position
      const newCoords = await fetchCurrentPosition();
      if (!newCoords) {
        setLoading(false);
        return false;
      }

      // Save preference
      setSource("gps");
      await savePreference({
        source: "gps",
        coords: newCoords,
        city,
        state,
      });

      setLoading(false);
      return true;
    } catch (e: any) {
      setError(e.message || "Failed to get location");
      setLoading(false);
      return false;
    }
  }, [fetchCurrentPosition, savePreference, city, state]);

  const setManualLocation = useCallback(
    async (newCity: string, newState: string, lat: number, lng: number) => {
      setLoading(true);
      setError(null);

      try {
        const newCoords = { lat, lng };
        setCoords(newCoords);
        setCity(newCity);
        setState(newState);
        setSource("manual");

        await savePreference({
          source: "manual",
          coords: newCoords,
          city: newCity,
          state: newState,
        });
      } catch (e: any) {
        setError(e.message || "Failed to set location");
      } finally {
        setLoading(false);
      }
    },
    [savePreference]
  );

  const refreshGPS = useCallback(async () => {
    if (source !== "gps") return;

    const perm = await Location.getForegroundPermissionsAsync();
    if (!perm.granted) return;

    setLoading(true);
    const newCoords = await fetchCurrentPosition();
    if (newCoords) {
      await savePreference({
        source: "gps",
        coords: newCoords,
        city,
        state,
      });
    }
    setLoading(false);
  }, [source, fetchCurrentPosition, savePreference, city, state]);

  const clearLocation = useCallback(async () => {
    setCoords(null);
    setCity(null);
    setState(null);
    setSource(null);
    setError(null);
    await storage.removeItem(LOCATION_STORAGE_KEY);
  }, []);

  return (
    <LocationContext.Provider
      value={{
        coords,
        source,
        city,
        state,
        loading,
        permissionStatus,
        error,
        useCurrentLocation,
        setManualLocation,
        refreshGPS,
        clearLocation,
      }}
    >
      {children}
    </LocationContext.Provider>
  );
}

export function useLocation() {
  const ctx = useContext(LocationContext);
  if (!ctx) throw new Error("useLocation must be used inside LocationProvider");
  return ctx;
}
