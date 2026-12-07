import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet, Pressable, TextInput, ActivityIndicator } from "react-native";
import { useRouter } from "expo-router";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import * as Location from "expo-location";
import { spacing, radius, font, type } from "@/src/theme/tokens";
import { useTheme } from "@/src/hooks/useTheme";
import { apiFetch } from "@/src/lib/api";
import { Btn, IconBtn } from "@/src/components/ui";
import { useAuth } from "@/src/context/AuthContext";
import { useToast } from "@/src/components/Toast";

type Cat = { id: string; name: string; icon: string };
type Svc = { id: string; name: string; price: string; duration: string };

const LOCATION_TYPES = [
  { value: "business", label: "Salon/Studio", icon: "store" },
  { value: "home_based", label: "Home-Based", icon: "home" },
  { value: "mobile", label: "Mobile/Travel", icon: "car" },
] as const;

const PRIVACY_OPTIONS = [
  { value: "exact", label: "Show exact distance", description: "Clients see precise distance (e.g., 2.3 mi)" },
  { value: "approximate", label: "Show approximate distance", description: "Rounded to nearest 5 miles (e.g., ~5 mi)" },
  { value: "city_only", label: "Show city only", description: "No distance shown, just city name" },
] as const;

export default function ProOnboard() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { refresh, user } = useAuth();
  const toast = useToast();
  const { colors } = useTheme();
  const [cats, setCats] = useState<Cat[]>([]);
  const [business, setBusiness] = useState("");
  const [username, setUsername] = useState(user?.username || "");
  const [bio, setBio] = useState("");
  const [selectedCats, setSelectedCats] = useState<string[]>([]);
  const [city, setCity] = useState(user?.city || "");
  const [state, setState] = useState(user?.state || "");
  const [radius_, setRadius] = useState("25");
  const [booking, setBooking] = useState("");
  const [ig, setIg] = useState("");
  const [tiktok, setTiktok] = useState("");
  const [services, setServices] = useState<Svc[]>([{ id: "1", name: "", price: "", duration: "" }]);
  const [saving, setSaving] = useState(false);

  // Location fields
  const [lat, setLat] = useState<number | null>(null);
  const [lng, setLng] = useState<number | null>(null);
  const [locationType, setLocationType] = useState<string>("business");
  const [locationPrivacy, setLocationPrivacy] = useState<string>("exact");
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  useEffect(() => { apiFetch<Cat[]>("/categories", { auth: false }).then(setCats).catch(() => {}); }, []);

  const toggleCat = (id: string) => setSelectedCats((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const addService = () => setServices((s) => [...s, { id: Date.now().toString(), name: "", price: "", duration: "" }]);
  const updateService = (i: number, k: keyof Svc, v: string) => setServices((s) => s.map((x, idx) => (idx === i ? { ...x, [k]: v } : x)));
  const removeService = (i: number) => setServices((s) => s.filter((_, idx) => idx !== i));

  const captureLocation = async () => {
    setGpsLoading(true);
    setGpsError(null);
    try {
      // Check/request permission
      let perm = await Location.getForegroundPermissionsAsync();
      if (!perm.granted) {
        perm = await Location.requestForegroundPermissionsAsync();
      }
      if (!perm.granted) {
        setGpsError("Location permission denied");
        setGpsLoading(false);
        return;
      }

      // Get position
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setLat(pos.coords.latitude);
      setLng(pos.coords.longitude);

      // Reverse geocode to get city/state
      try {
        const [place] = await Location.reverseGeocodeAsync({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        });
        if (place) {
          if (place.city || place.subregion) setCity(place.city || place.subregion || "");
          if (place.region) setState(place.region);
        }
      } catch {
        // Keep coords without updating city
      }

      toast.show("Location captured", "success");
    } catch (e: any) {
      setGpsError("Could not get location");
    } finally {
      setGpsLoading(false);
    }
  };

  const submit = async () => {
    if (!business.trim() || !username.trim()) { toast.show("Business name & username required", "error"); return; }
    if (selectedCats.length === 0) { toast.show("Pick at least one category", "error"); return; }
    setSaving(true);
    try {
      await apiFetch("/professional/onboard", {
        method: "POST",
        body: {
          business_name: business.trim(),
          username: username.trim(),
          bio: bio.trim(),
          category_ids: selectedCats,
          city: city.trim() || null,
          state: state.trim() || null,
          service_radius: parseInt(radius_) || 25,
          booking_url: booking.trim() || null,
          instagram: ig.trim() || null,
          tiktok: tiktok.trim() || null,
          lat: lat,
          lng: lng,
          location_type: locationType,
          location_privacy: locationPrivacy,
          services: services.filter((s) => s.name.trim()).map((s) => ({ name: s.name.trim(), price: s.price ? parseFloat(s.price) : null, duration: s.duration || null, category_id: selectedCats[0] })),
        },
      });
      await refresh();
      toast.show("Professional profile created!", "success");
      router.replace("/professional/dashboard");
    } catch (e: any) {
      toast.show(e.message || "Failed", "error");
    } finally { setSaving(false); }
  };

  const hasLocation = lat !== null && lng !== null;

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface, paddingTop: insets.top + spacing.sm }}>
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <IconBtn icon="chevron-left" onPress={() => router.back()} />
        <Text style={[styles.title, { color: colors.onSurface }]}>Become a Pro</Text>
      </View>
      <KeyboardAwareScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: 120 }} bottomOffset={90} showsVerticalScrollIndicator={false}>
        <Text style={[type.body, { marginBottom: spacing.lg, color: colors.onSurface }]}>Set up your professional profile so customers can discover and book you.</Text>

        <Field label="Business / Professional name" value={business} onChange={setBusiness} placeholder="Braids by Kay" testID="onboard-business" colors={colors} />
        <Field label="Username" value={username} onChange={setUsername} placeholder="braidsbykay" testID="onboard-username" autoCap="none" colors={colors} />
        <Field label="Bio" value={bio} onChange={setBio} placeholder="Boho + Knotless Specialist" multiline testID="onboard-bio" colors={colors} />

        <Text style={[styles.label, { color: colors.onSurface }]}>Beauty categories</Text>
        <View style={styles.chips}>
          {cats.map((c) => (
            <Pressable key={c.id} testID={`onboard-cat-${c.name}`} onPress={() => toggleCat(c.id)} style={[styles.chip, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }, selectedCats.includes(c.id) && { backgroundColor: colors.surfaceInverse, borderColor: colors.surfaceInverse }]}>
              <Text style={[styles.chipText, { color: colors.onSurface }, selectedCats.includes(c.id) && { color: colors.onSurfaceInverse }]}>{c.name}</Text>
            </Pressable>
          ))}
        </View>

        {/* Location Section */}
        <Text style={[styles.sectionTitle, { color: colors.onSurface }]}>Location</Text>

        <View style={{ flexDirection: "row", gap: spacing.md }}>
          <View style={{ flex: 1 }}><Field label="City" value={city} onChange={setCity} placeholder="Cincinnati" testID="onboard-city" colors={colors} /></View>
          <View style={{ width: 90 }}><Field label="State" value={state} onChange={setState} placeholder="OH" testID="onboard-state" colors={colors} /></View>
        </View>

        {/* GPS Capture Button */}
        <Pressable
          testID="onboard-capture-location"
          onPress={captureLocation}
          disabled={gpsLoading}
          style={[
            styles.gpsBtn,
            { backgroundColor: colors.surfaceSecondary, borderColor: hasLocation ? colors.brandDeep : colors.border },
          ]}
        >
          {gpsLoading ? (
            <ActivityIndicator size="small" color={colors.brandDeep} />
          ) : (
            <MaterialCommunityIcons
              name={hasLocation ? "check-circle" : "crosshairs-gps"}
              size={20}
              color={hasLocation ? colors.brandDeep : colors.muted}
            />
          )}
          <Text style={[styles.gpsBtnText, { color: colors.onSurface }]}>
            {hasLocation ? "Location captured" : "Use My Current Location"}
          </Text>
          {hasLocation && (
            <Text style={[styles.gpsBtnHint, { color: colors.muted }]}>
              Tap to update
            </Text>
          )}
        </Pressable>
        {gpsError && <Text style={[styles.errorText, { color: colors.error }]}>{gpsError}</Text>}
        <Text style={[styles.hint, { color: colors.faint }]}>
          Your precise location helps customers find you. Without it, search is based on city name only.
        </Text>

        {/* Location Type */}
        <Text style={[styles.label, { color: colors.onSurface, marginTop: spacing.lg }]}>Business type</Text>
        <View style={styles.chips}>
          {LOCATION_TYPES.map((lt) => (
            <Pressable
              key={lt.value}
              onPress={() => setLocationType(lt.value)}
              style={[
                styles.typeChip,
                { backgroundColor: colors.surfaceSecondary, borderColor: colors.border },
                locationType === lt.value && { backgroundColor: colors.surfaceInverse, borderColor: colors.surfaceInverse },
              ]}
            >
              <MaterialCommunityIcons
                name={lt.icon as any}
                size={18}
                color={locationType === lt.value ? colors.onSurfaceInverse : colors.muted}
              />
              <Text
                style={[
                  styles.chipText,
                  { color: colors.onSurface },
                  locationType === lt.value && { color: colors.onSurfaceInverse },
                ]}
              >
                {lt.label}
              </Text>
            </Pressable>
          ))}
        </View>

        {/* Privacy Setting (shown for home-based) */}
        {locationType === "home_based" && (
          <View style={{ marginTop: spacing.md }}>
            <Text style={[styles.label, { color: colors.onSurface }]}>Distance privacy</Text>
            <Text style={[styles.hint, { color: colors.faint, marginBottom: spacing.sm }]}>
              Control how your location appears to customers
            </Text>
            {PRIVACY_OPTIONS.map((opt) => (
              <Pressable
                key={opt.value}
                onPress={() => setLocationPrivacy(opt.value)}
                style={[
                  styles.radioRow,
                  { backgroundColor: colors.surfaceSecondary, borderColor: locationPrivacy === opt.value ? colors.brandDeep : colors.border },
                ]}
              >
                <View style={[styles.radio, { borderColor: locationPrivacy === opt.value ? colors.brandDeep : colors.muted }]}>
                  {locationPrivacy === opt.value && <View style={[styles.radioDot, { backgroundColor: colors.brandDeep }]} />}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.radioLabel, { color: colors.onSurface }]}>{opt.label}</Text>
                  <Text style={[styles.radioDesc, { color: colors.muted }]}>{opt.description}</Text>
                </View>
              </Pressable>
            ))}
          </View>
        )}

        <Field label="Service radius (miles)" value={radius_} onChange={setRadius} placeholder="25" keyboard="numeric" testID="onboard-radius" colors={colors} />

        <Text style={[styles.sectionTitle, { color: colors.onSurface, marginTop: spacing.md }]}>Services & Pricing</Text>
        {services.map((s, i) => (
          <View key={s.id} style={[styles.serviceCard, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]}>
            <TextInput testID={`service-name-${i}`} value={s.name} onChangeText={(v) => updateService(i, "name", v)} placeholder="Service name (e.g. Boho Knotless)" placeholderTextColor={colors.faint} style={[styles.svcInput, { backgroundColor: colors.surface, color: colors.onSurface }]} />
            <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.sm }}>
              <TextInput testID={`service-price-${i}`} value={s.price} onChangeText={(v) => updateService(i, "price", v)} placeholder="Price $" keyboardType="numeric" placeholderTextColor={colors.faint} style={[styles.svcInput, { flex: 1, backgroundColor: colors.surface, color: colors.onSurface }]} />
              <TextInput testID={`service-dur-${i}`} value={s.duration} onChangeText={(v) => updateService(i, "duration", v)} placeholder="Duration" placeholderTextColor={colors.faint} style={[styles.svcInput, { flex: 1, backgroundColor: colors.surface, color: colors.onSurface }]} />
              {services.length > 1 && (
                <Pressable onPress={() => removeService(i)} style={[styles.svcRemove, { backgroundColor: colors.surface }]}>
                  <MaterialCommunityIcons name="trash-can-outline" size={18} color={colors.error} />
                </Pressable>
              )}
            </View>
          </View>
        ))}
        <Pressable testID="add-service" onPress={addService} style={styles.addSvc}>
          <MaterialCommunityIcons name="plus" size={18} color={colors.brandDeep} />
          <Text style={[styles.addSvcText, { color: colors.brandDeep }]}>Add another service</Text>
        </Pressable>

        <Text style={[styles.sectionTitle, { color: colors.onSurface, marginTop: spacing.md }]}>Links & Social</Text>
        <Field label="Booking URL" value={booking} onChange={setBooking} placeholder="https://calendly.com/you" autoCap="none" testID="onboard-booking" colors={colors} />
        <View style={{ flexDirection: "row", gap: spacing.md }}>
          <View style={{ flex: 1 }}><Field label="Instagram" value={ig} onChange={setIg} placeholder="handle" autoCap="none" testID="onboard-ig" colors={colors} /></View>
          <View style={{ flex: 1 }}><Field label="TikTok" value={tiktok} onChange={setTiktok} placeholder="handle" autoCap="none" testID="onboard-tiktok" colors={colors} /></View>
        </View>
      </KeyboardAwareScrollView>
      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.md, borderTopColor: colors.border, backgroundColor: colors.surface }]}>
        <Btn testID="onboard-submit" label="Create Professional Profile" onPress={submit} loading={saving} />
      </View>
    </View>
  );
}

function Field({ label, value, onChange, placeholder, multiline, keyboard, autoCap, testID, colors }: any) {
  return (
    <View style={{ marginBottom: multiline ? spacing.lg : spacing.md }}>
      <Text style={[styles.label, { color: colors.onSurface }]}>{label}</Text>
      <TextInput
        testID={testID}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.faint}
        multiline={multiline}
        keyboardType={keyboard}
        autoCapitalize={autoCap}
        style={[styles.input, { backgroundColor: colors.surfaceSecondary, color: colors.onSurface, borderColor: colors.border }, multiline && { minHeight: 100, height: "auto", textAlignVertical: "top", paddingTop: spacing.md, paddingBottom: spacing.md }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: spacing.lg, paddingBottom: spacing.md, borderBottomWidth: 1 },
  title: { fontFamily: font.displaySemi, fontSize: 24 },
  sectionTitle: { fontFamily: font.displaySemi, fontSize: 18, marginTop: spacing.lg, marginBottom: spacing.sm },
  label: { fontFamily: font.semibold, fontSize: 13, marginBottom: 6, marginTop: spacing.sm },
  input: { borderRadius: radius.md, paddingHorizontal: spacing.lg, height: 50, fontFamily: font.medium, fontSize: 15, borderWidth: 1 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginBottom: spacing.md },
  chip: { paddingHorizontal: spacing.lg, height: 42, borderRadius: radius.pill, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  typeChip: { flexDirection: "row", paddingHorizontal: spacing.md, height: 42, borderRadius: radius.pill, borderWidth: 1, alignItems: "center", justifyContent: "center", gap: spacing.xs },
  chipText: { fontFamily: font.semibold, fontSize: 14 },
  serviceCard: { borderRadius: radius.lg, padding: spacing.md, borderWidth: 1, marginBottom: spacing.sm },
  svcInput: { borderRadius: radius.md, paddingHorizontal: spacing.md, height: 46, fontFamily: font.medium, fontSize: 14 },
  svcRemove: { width: 46, height: 46, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  addSvc: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", marginTop: spacing.sm, marginBottom: spacing.md },
  addSvcText: { fontFamily: font.bold, fontSize: 14 },
  footer: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, borderTopWidth: 1 },
  gpsBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    marginBottom: spacing.xs,
  },
  gpsBtnText: { fontFamily: font.semibold, fontSize: 14, flex: 1 },
  gpsBtnHint: { fontFamily: font.regular, fontSize: 12 },
  hint: { fontFamily: font.regular, fontSize: 12, lineHeight: 16 },
  errorText: { fontFamily: font.regular, fontSize: 12, marginTop: spacing.xs },
  radioRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    marginBottom: spacing.sm,
  },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  radioLabel: { fontFamily: font.semibold, fontSize: 14 },
  radioDesc: { fontFamily: font.regular, fontSize: 12, marginTop: 2 },
});
