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
  // Effective location (search override or saved)
  coords: Coords | null;
  source: LocationSource;
  city: string | null;
  state: string | null;
  loading: boolean;
  permissionStatus: Location.PermissionStatus | null;
  error: string | null;

  // Whether currently using a temporary search location
  isSearchOverride: boolean;

  // Saved profile location (not affected by search)
  savedCoords: Coords | null;
  savedCity: string | null;
  savedState: string | null;

  // Methods for saving to profile
  useCurrentLocation: (saveToProfile?: boolean) => Promise<boolean>;
  setManualLocation: (city: string, state: string, lat: number, lng: number, saveToProfile?: boolean) => Promise<void>;
  refreshGPS: () => Promise<void>;
  clearLocation: () => Promise<void>;

  // Methods for temporary search (doesn't save to profile)
  setSearchLocation: (city: string, state: string, lat: number, lng: number) => void;
  clearSearchLocation: () => void;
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
  // Saved profile location
  const [savedCoords, setSavedCoords] = useState<Coords | null>(null);
  const [savedSource, setSavedSource] = useState<LocationSource>(null);
  const [savedCity, setSavedCity] = useState<string | null>(null);
  const [savedState, setSavedState] = useState<string | null>(null);

  // Temporary search override (not saved to profile)
  const [searchCoords, setSearchCoords] = useState<Coords | null>(null);
  const [searchCity, setSearchCity] = useState<string | null>(null);
  const [searchState, setSearchState] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [permissionStatus, setPermissionStatus] = useState<Location.PermissionStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const appStateRef = useRef<AppStateStatus>(AppState.currentState);

  // Effective location: search override takes precedence over saved
  const isSearchOverride = searchCoords !== null;
  const coords = searchCoords || savedCoords;
  const city = searchCity || savedCity;
  const state = searchState || savedState;
  const source = isSearchOverride ? "manual" : savedSource;

  // Load saved preference on mount
  useEffect(() => {
    (async () => {
      try {
        const saved = await storage.getItem<SavedPreference>(LOCATION_STORAGE_KEY);
        if (saved) {
          setSavedSource(saved.source);
          setSavedCoords(saved.coords);
          setSavedCity(saved.city);
          setSavedState(saved.state);

          // If GPS source, refresh coords but don't block
          if (saved.source === "gps") {
            const perm = await Location.getForegroundPermissionsAsync();
            setPermissionStatus(perm.status);
            if (perm.granted) {
              // Refresh in background
              fetchCurrentPosition(false).catch(() => {});
            }
          }
        } else if (user?.city) {
          // Fall back to user profile city
          setSavedCity(user.city);
          setSavedState(user.state || null);
          if (user.lat && user.lng) {
            setSavedCoords({ lat: user.lat, lng: user.lng });
          }
        }
      } catch {
        // Silently fail
      } finally {
        setLoading(false);
      }
    })();
  }, [user]);

  // Refresh GPS on app focus (only if saved source is GPS and no search override)
  useEffect(() => {
    const handleAppStateChange = (nextState: AppStateStatus) => {
      if (
        appStateRef.current.match(/inactive|background/) &&
        nextState === "active" &&
        savedSource === "gps" &&
        !isSearchOverride
      ) {
        // App came to foreground with GPS source - refresh position
        fetchCurrentPosition(false).catch(() => {});
      }
      appStateRef.current = nextState;
    };

    const subscription = AppState.addEventListener("change", handleAppStateChange);
    return () => subscription.remove();
  }, [savedSource, isSearchOverride]);

  // Save preference to local storage and optionally to backend
  const savePreference = useCallback(async (pref: SavedPreference, syncToBackend: boolean = true) => {
    await storage.setItem(LOCATION_STORAGE_KEY, pref);
    // Also update backend if requested and user is logged in
    if (syncToBackend && pref.coords) {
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

  const fetchCurrentPosition = useCallback(async (updateSaved: boolean = true): Promise<{ coords: Coords; city: string | null; state: string | null } | null> => {
    try {
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const newCoords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      let newCity: string | null = null;
      let newState: string | null = null;

      // Reverse geocode to get city/state
      try {
        const [place] = await Location.reverseGeocodeAsync({
          latitude: newCoords.lat,
          longitude: newCoords.lng,
        });
        if (place) {
          newCity = place.city || place.subregion || null;
          newState = place.region || null;
        }
      } catch {
        // Reverse geocode failed - keep coords without city
      }

      if (updateSaved) {
        setSavedCoords(newCoords);
        setSavedCity(newCity);
        setSavedState(newState);
      }
      setError(null);

      return { coords: newCoords, city: newCity, state: newState };
    } catch (e: any) {
      setError("Unable to get current location");
      return null;
    }
  }, []);

  const useCurrentLocation = useCallback(async (saveToProfile: boolean = false): Promise<boolean> => {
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

      // Get position (always update saved state so we have fresh GPS coords)
      const result = await fetchCurrentPosition(true);
      if (!result) {
        setLoading(false);
        return false;
      }

      // Clear any search override since we're using current location
      setSearchCoords(null);
      setSearchCity(null);
      setSearchState(null);

      // Save preference (and optionally sync to backend)
      setSavedSource("gps");
      await savePreference({
        source: "gps",
        coords: result.coords,
        city: result.city,
        state: result.state,
      }, saveToProfile);

      setLoading(false);
      return true;
    } catch (e: any) {
      setError(e.message || "Failed to get location");
      setLoading(false);
      return false;
    }
  }, [fetchCurrentPosition, savePreference]);

  const setManualLocation = useCallback(
    async (newCity: string, newState: string, lat: number, lng: number, saveToProfile: boolean = false) => {
      setLoading(true);
      setError(null);

      try {
        const newCoords = { lat, lng };

        // Clear search override and set as saved location
        setSearchCoords(null);
        setSearchCity(null);
        setSearchState(null);

        setSavedCoords(newCoords);
        setSavedCity(newCity);
        setSavedState(newState);
        setSavedSource("manual");

        await savePreference({
          source: "manual",
          coords: newCoords,
          city: newCity,
          state: newState,
        }, saveToProfile);
      } catch (e: any) {
        setError(e.message || "Failed to set location");
      } finally {
        setLoading(false);
      }
    },
    [savePreference]
  );

  // Set temporary search location (doesn't save to profile)
  const setSearchLocation = useCallback((newCity: string, newState: string, lat: number, lng: number) => {
    setSearchCoords({ lat, lng });
    setSearchCity(newCity);
    setSearchState(newState);
  }, []);

  // Clear search override and use saved location
  const clearSearchLocation = useCallback(() => {
    setSearchCoords(null);
    setSearchCity(null);
    setSearchState(null);
  }, []);

  const refreshGPS = useCallback(async () => {
    if (savedSource !== "gps") return;

    const perm = await Location.getForegroundPermissionsAsync();
    if (!perm.granted) return;

    setLoading(true);
    const result = await fetchCurrentPosition(true);
    if (result) {
      // Don't sync to backend on refresh - just update local state
      await savePreference({
        source: "gps",
        coords: result.coords,
        city: result.city,
        state: result.state,
      }, false);
    }
    setLoading(false);
  }, [savedSource, fetchCurrentPosition, savePreference]);

  const clearLocation = useCallback(async () => {
    setSavedCoords(null);
    setSavedCity(null);
    setSavedState(null);
    setSavedSource(null);
    setSearchCoords(null);
    setSearchCity(null);
    setSearchState(null);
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
        isSearchOverride,
        savedCoords,
        savedCity,
        savedState,
        useCurrentLocation,
        setManualLocation,
        refreshGPS,
        clearLocation,
        setSearchLocation,
        clearSearchLocation,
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
