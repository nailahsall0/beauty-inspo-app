import React, { useState, useCallback, forwardRef, useImperativeHandle, useRef } from "react";
import { View, Text, TextInput, Pressable, StyleSheet, ActivityIndicator, Keyboard } from "react-native";
import BottomSheet, { BottomSheetView, BottomSheetBackdrop } from "@gorhom/bottom-sheet";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import * as Location from "expo-location";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { spacing, radius, font } from "@/src/theme/tokens";
import { useTheme } from "@/src/hooks/useTheme";
import { useLocation } from "@/src/context/LocationContext";
import { Btn } from "./ui";

export type LocationPickerRef = {
  open: () => void;
  close: () => void;
};

type GeocodeResult = {
  city: string;
  state: string;
  lat: number;
  lng: number;
  display: string;
};

type LocationPickerProps = {
  // If true, selecting a location will save it to the user's profile
  // If false (default), it only sets a temporary search location
  saveToProfile?: boolean;
};

export const LocationPicker = forwardRef<LocationPickerRef, LocationPickerProps>(function LocationPicker(
  { saveToProfile = false },
  ref
) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { useCurrentLocation, setManualLocation, setSearchLocation, coords, source, city, state, isSearchOverride } = useLocation();

  const sheetRef = useRef<BottomSheet>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<GeocodeResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useImperativeHandle(ref, () => ({
    open: () => sheetRef.current?.expand(),
    close: () => sheetRef.current?.close(),
  }));

  const handleSearch = useCallback(async () => {
    if (!query.trim()) return;
    Keyboard.dismiss();
    setSearching(true);
    setError(null);
    setResults([]);

    try {
      const locations = await Location.geocodeAsync(query.trim());

      if (locations.length === 0) {
        setError("No locations found. Try a different search.");
        setSearching(false);
        return;
      }

      // Reverse geocode each result to get city/state
      const resultsWithNames: GeocodeResult[] = [];
      for (const loc of locations.slice(0, 5)) {
        try {
          const [place] = await Location.reverseGeocodeAsync({
            latitude: loc.latitude,
            longitude: loc.longitude,
          });
          if (place) {
            const cityName = place.city || place.subregion || place.name || "Unknown";
            const stateName = place.region || "";
            const country = place.country || "";
            resultsWithNames.push({
              city: cityName,
              state: stateName,
              lat: loc.latitude,
              lng: loc.longitude,
              display: [cityName, stateName, country].filter(Boolean).join(", "),
            });
          }
        } catch {
          // Skip failed reverse geocode
        }
      }

      if (resultsWithNames.length === 0) {
        setError("Could not find location details. Try being more specific.");
      } else {
        setResults(resultsWithNames);
      }
    } catch (e: any) {
      setError("Failed to search. Please try again.");
    } finally {
      setSearching(false);
    }
  }, [query]);

  const handleSelectResult = useCallback(
    async (result: GeocodeResult) => {
      if (saveToProfile) {
        // Save to profile
        await setManualLocation(result.city, result.state, result.lat, result.lng, true);
      } else {
        // Just set temporary search location
        setSearchLocation(result.city, result.state, result.lat, result.lng);
      }
      sheetRef.current?.close();
      setQuery("");
      setResults([]);
    },
    [saveToProfile, setManualLocation, setSearchLocation]
  );

  const handleUseCurrentLocation = useCallback(async () => {
    setGpsLoading(true);
    setError(null);
    const success = await useCurrentLocation(saveToProfile);
    setGpsLoading(false);
    if (success) {
      sheetRef.current?.close();
      setQuery("");
      setResults([]);
    } else {
      setError("Could not get your location. Please check your settings.");
    }
  }, [useCurrentLocation, saveToProfile]);

  const renderBackdrop = useCallback(
    (props: any) => <BottomSheetBackdrop {...props} disappearsOnIndex={-1} appearsOnIndex={0} />,
    []
  );

  const currentLocationDisplay = city ? `${city}${state ? `, ${state}` : ""}` : null;
  const sourceLabel = isSearchOverride ? "Search" : source === "gps" ? "GPS" : "Manual";

  return (
    <BottomSheet
      ref={sheetRef}
      index={-1}
      snapPoints={["70%"]}
      enablePanDownToClose
      backdropComponent={renderBackdrop}
      backgroundStyle={{ backgroundColor: colors.surface }}
      handleIndicatorStyle={{ backgroundColor: colors.faint }}
    >
      <BottomSheetView style={[styles.container, { paddingBottom: insets.bottom + spacing.lg }]}>
        <Text style={[styles.title, { color: colors.onSurface }]}>
          {saveToProfile ? "Update Profile Location" : "Search Location"}
        </Text>
        {!saveToProfile && (
          <Text style={[styles.subtitle, { color: colors.faint }]}>
            This won't change your profile location
          </Text>
        )}

        {currentLocationDisplay && (
          <View style={[styles.currentLocation, { backgroundColor: colors.surfaceSecondary }]}>
            <MaterialCommunityIcons
              name={source === "gps" ? "crosshairs-gps" : "map-marker"}
              size={18}
              color={colors.brandDeep}
            />
            <Text style={[styles.currentText, { color: colors.onSurface }]}>
              {currentLocationDisplay}
            </Text>
            <Text style={[styles.currentSource, { color: colors.faint }]}>
              {sourceLabel}
            </Text>
          </View>
        )}

        <Pressable
          style={[styles.gpsButton, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]}
          onPress={handleUseCurrentLocation}
          disabled={gpsLoading}
        >
          {gpsLoading ? (
            <ActivityIndicator size="small" color={colors.brandDeep} />
          ) : (
            <MaterialCommunityIcons name="crosshairs-gps" size={20} color={colors.brandDeep} />
          )}
          <Text style={[styles.gpsText, { color: colors.onSurface }]}>Use My Current Location</Text>
        </Pressable>

        <View style={styles.divider}>
          <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
          <Text style={[styles.dividerText, { color: colors.faint }]}>or enter manually</Text>
          <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
        </View>

        <View style={[styles.searchRow, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]}>
          <MaterialCommunityIcons name="magnify" size={20} color={colors.faint} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="City, state, or ZIP code"
            placeholderTextColor={colors.faint}
            style={[styles.input, { color: colors.onSurface }]}
            returnKeyType="search"
            onSubmitEditing={handleSearch}
            autoCapitalize="words"
            autoCorrect={false}
          />
          {query.length > 0 && (
            <Pressable onPress={() => setQuery("")}>
              <MaterialCommunityIcons name="close-circle" size={18} color={colors.faint} />
            </Pressable>
          )}
        </View>

        <Btn
          label="Search"
          onPress={handleSearch}
          loading={searching}
          disabled={!query.trim()}
          style={{ marginTop: spacing.md }}
        />

        {error && (
          <Text style={[styles.error, { color: colors.error }]}>{error}</Text>
        )}

        {results.length > 0 && (
          <View style={styles.results}>
            <Text style={[styles.resultsLabel, { color: colors.faint }]}>Select a location</Text>
            {results.map((result, idx) => (
              <Pressable
                key={`${result.lat}-${result.lng}-${idx}`}
                style={[styles.resultItem, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]}
                onPress={() => handleSelectResult(result)}
              >
                <MaterialCommunityIcons name="map-marker" size={18} color={colors.brandDeep} />
                <Text style={[styles.resultText, { color: colors.onSurface }]} numberOfLines={1}>
                  {result.display}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
      </BottomSheetView>
    </BottomSheet>
  );
});

const styles = StyleSheet.create({
  container: {
    padding: spacing.lg,
  },
  title: {
    fontFamily: font.displaySemi,
    fontSize: 22,
    marginBottom: spacing.xs,
  },
  subtitle: {
    fontFamily: font.regular,
    fontSize: 13,
    marginBottom: spacing.lg,
  },
  currentLocation: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    marginBottom: spacing.lg,
  },
  currentText: {
    fontFamily: font.semibold,
    fontSize: 14,
    flex: 1,
  },
  currentSource: {
    fontFamily: font.regular,
    fontSize: 12,
  },
  gpsButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  gpsText: {
    fontFamily: font.semibold,
    fontSize: 14,
  },
  divider: {
    flexDirection: "row",
    alignItems: "center",
    marginVertical: spacing.lg,
    gap: spacing.md,
  },
  dividerLine: {
    flex: 1,
    height: 1,
  },
  dividerText: {
    fontFamily: font.regular,
    fontSize: 12,
  },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    height: 50,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  input: {
    flex: 1,
    fontFamily: font.medium,
    fontSize: 15,
    height: "100%",
  },
  error: {
    fontFamily: font.regular,
    fontSize: 13,
    marginTop: spacing.md,
    textAlign: "center",
  },
  results: {
    marginTop: spacing.lg,
  },
  resultsLabel: {
    fontFamily: font.semibold,
    fontSize: 12,
    marginBottom: spacing.sm,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  resultItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    marginBottom: spacing.sm,
  },
  resultText: {
    fontFamily: font.medium,
    fontSize: 14,
    flex: 1,
  },
});
