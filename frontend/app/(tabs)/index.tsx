import React, { useCallback, useEffect, useState, useRef } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, RefreshControl, Linking, FlatList, ActivityIndicator } from "react-native";
import { useRouter, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { spacing, font, radius as rad } from "@/src/theme/tokens";
import { apiFetch } from "@/src/lib/api";
import { MasonryFeed, Post } from "@/src/components/Feed";
import { Loading, EmptyState, Btn } from "@/src/components/ui";
import { ProRow, Pro } from "@/src/components/ProCard";
import { LocationPicker, LocationPickerRef } from "@/src/components/LocationPicker";
import { useAuth } from "@/src/context/AuthContext";
import { useLocation } from "@/src/context/LocationContext";
import { useTheme } from "@/src/hooks/useTheme";

type Cat = { id: string; name: string; icon: string };

const RADIUS_OPTIONS = [10, 25, 50, 100];

type NearbyResponse = {
  professionals: Pro[];
  next_cursor: string | null;
  has_more: boolean;
  search_location: { lat: number; lng: number; source: string } | null;
  error?: string;
};

export default function Home() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { colors } = useTheme();
  const { coords, source, city, state, loading: locationLoading, permissionStatus, useCurrentLocation, isSearchOverride, clearSearchLocation, savedCity, savedState } = useLocation();
  const locationPickerRef = useRef<LocationPickerRef>(null);

  const [cats, setCats] = useState<Cat[]>([]);
  const [activeTab, setActiveTab] = useState<string>("foryou");
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [unread, setUnread] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);

  // Nearby professionals state
  const [radiusMi, setRadiusMi] = useState(25);
  const [professionals, setProfessionals] = useState<Pro[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const feedTabs = [
    { key: "foryou", label: "For You" },
    { key: "following", label: "Following" },
    { key: "nearby", label: "Nearby" },
  ];
  const isFeedKey = (k: string) => k === "foryou" || k === "following" || k === "nearby";

  // Load posts for non-nearby feeds
  const loadPosts = useCallback(async () => {
    if (activeTab === "nearby") return;
    try {
      const params = new URLSearchParams();
      if (isFeedKey(activeTab)) {
        params.append("feed_type", activeTab);
      } else {
        params.append("feed_type", "foryou");
        params.append("category_id", activeTab);
      }
      const feed = await apiFetch<Post[]>(`/posts/feed?${params.toString()}`);
      setPosts(feed);
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, [activeTab]);

  // Load nearby professionals
  const loadNearbyProfessionals = useCallback(async (cursor?: string) => {
    if (!coords) {
      setLoading(false);
      return;
    }

    try {
      const params = new URLSearchParams();
      params.append("lat", String(coords.lat));
      params.append("lng", String(coords.lng));
      params.append("radius", String(radiusMi));
      if (cursor) params.append("cursor", cursor);

      const res = await apiFetch<NearbyResponse>(`/professionals/nearby?${params.toString()}`);

      if (cursor) {
        // Append to existing
        setProfessionals((prev) => [...prev, ...res.professionals]);
      } else {
        // Replace
        setProfessionals(res.professionals);
      }
      setNextCursor(res.next_cursor);
      setHasMore(res.has_more);
    } catch {
      // silent
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [coords, radiusMi]);

  // Initial load
  useEffect(() => {
    apiFetch<Cat[]>("/categories", { auth: false }).then(setCats).catch(() => {});
  }, []);

  // Load data when tab or coords change
  useEffect(() => {
    setLoading(true);
    if (activeTab === "nearby") {
      setProfessionals([]);
      setNextCursor(null);
      setHasMore(false);
      loadNearbyProfessionals();
    } else {
      loadPosts();
    }
  }, [activeTab, loadPosts, loadNearbyProfessionals]);

  // Reload nearby when radius changes
  useEffect(() => {
    if (activeTab === "nearby" && coords) {
      setLoading(true);
      setProfessionals([]);
      setNextCursor(null);
      loadNearbyProfessionals();
    }
  }, [radiusMi]);

  useFocusEffect(
    useCallback(() => {
      apiFetch<{ count: number }>("/notifications/unread-count").then((d) => setUnread(d.count)).catch(() => {});
      apiFetch<{ count: number }>("/conversations/unread-count").then((d) => setUnreadMessages(d.count)).catch(() => {});
    }, [])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    if (activeTab === "nearby") {
      setProfessionals([]);
      setNextCursor(null);
      await loadNearbyProfessionals();
    } else {
      await loadPosts();
    }
    setRefreshing(false);
  };

  const loadMoreProfessionals = () => {
    if (!hasMore || loadingMore || !nextCursor) return;
    setLoadingMore(true);
    loadNearbyProfessionals(nextCursor);
  };

  const handleLocationRequest = async () => {
    setLoading(true);
    const success = await useCurrentLocation();
    if (!success) {
      setLoading(false);
    }
    // loadNearbyProfessionals will be triggered by coords change
  };

  const openLocationPicker = () => {
    locationPickerRef.current?.open();
  };

  const showNearbyControls = activeTab === "nearby";
  const locationDisplay = city ? `${city}${state ? `, ${state}` : ""}` : null;
  const needsLocation = activeTab === "nearby" && !coords && !locationLoading;
  const permissionBlocked = permissionStatus === "denied";

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      {/* Sticky header */}
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm, backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <View style={styles.headerTop}>
          <Text style={[styles.brand, { color: colors.onSurface }]}>brook.ie</Text>
          <View style={styles.headerActions}>
            <Pressable testID="home-search" onPress={() => router.push("/(tabs)/discover")} style={[styles.iconBtn, { backgroundColor: colors.surfaceSecondary }]}>
              <MaterialCommunityIcons name="magnify" size={22} color={colors.onSurface} />
            </Pressable>
            <Pressable testID="home-messages" onPress={() => router.push("/messages")} style={[styles.iconBtn, { backgroundColor: colors.surfaceSecondary }]}>
              <MaterialCommunityIcons name="message-outline" size={21} color={colors.onSurface} />
              {unreadMessages > 0 && <View style={[styles.badge, { backgroundColor: colors.pinkDeep, borderColor: colors.surface }]} />}
            </Pressable>
            <Pressable testID="home-notifications" onPress={() => router.push("/notifications")} style={[styles.iconBtn, { backgroundColor: colors.surfaceSecondary }]}>
              <MaterialCommunityIcons name="bell-outline" size={21} color={colors.onSurface} />
              {unread > 0 && <View style={[styles.badge, { backgroundColor: colors.pinkDeep, borderColor: colors.surface }]} />}
            </Pressable>
          </View>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabRow}>
          {feedTabs.map((t) => (
            <TopTab key={t.key} label={t.label} active={activeTab === t.key} onPress={() => setActiveTab(t.key)} colors={colors} />
          ))}
          {cats.map((c) => (
            <TopTab key={c.id} label={c.name} active={activeTab === c.id} onPress={() => setActiveTab(c.id)} colors={colors} />
          ))}
        </ScrollView>
      </View>

      {activeTab === "nearby" ? (
        // Nearby professionals view
        <View style={{ flex: 1 }}>
          {showNearbyControls && (
            <NearbyControls
              coords={coords}
              source={source}
              locationDisplay={locationDisplay}
              permissionBlocked={permissionBlocked}
              radiusMi={radiusMi}
              isSearchOverride={isSearchOverride}
              savedLocationDisplay={savedCity ? `${savedCity}${savedState ? `, ${savedState}` : ""}` : null}
              onSetRadius={setRadiusMi}
              onRequestLocation={handleLocationRequest}
              onChangeLocation={openLocationPicker}
              onClearSearch={clearSearchLocation}
              onOpenSettings={() => Linking.openSettings()}
              colors={colors}
            />
          )}

          {loading || locationLoading ? (
            <Loading />
          ) : needsLocation ? (
            <EmptyState
              icon="map-marker-radius-outline"
              title="Set your location"
              subtitle="Share your location to find beauty professionals nearby who can help you achieve your look."
              action={
                <View style={{ gap: spacing.sm }}>
                  <Btn label="Use My Location" onPress={handleLocationRequest} />
                  <Btn label="Enter City Manually" onPress={openLocationPicker} variant="outline" />
                </View>
              }
            />
          ) : professionals.length === 0 ? (
            <EmptyState
              icon="map-marker-off-outline"
              title={`No professionals within ${radiusMi} miles`}
              subtitle="Try expanding your search radius or searching a different area."
              action={
                <View style={{ gap: spacing.sm }}>
                  {radiusMi < 100 && (
                    <Btn
                      label={`Expand to ${radiusMi === 10 ? 25 : radiusMi === 25 ? 50 : 100} miles`}
                      onPress={() => setRadiusMi(radiusMi === 10 ? 25 : radiusMi === 25 ? 50 : 100)}
                    />
                  )}
                  <Btn label="Change Location" onPress={openLocationPicker} variant="outline" />
                </View>
              }
            />
          ) : (
            <FlatList
              data={professionals}
              keyExtractor={(item) => item.id}
              renderItem={({ item }) => (
                <View style={{ paddingHorizontal: spacing.lg, paddingVertical: spacing.xs }}>
                  <ProRow pro={item} />
                </View>
              )}
              contentContainerStyle={{ paddingVertical: spacing.sm, paddingBottom: spacing.xxxl }}
              refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brandDeep} />}
              onEndReached={loadMoreProfessionals}
              onEndReachedThreshold={0.3}
              ListFooterComponent={
                loadingMore ? (
                  <View style={{ paddingVertical: spacing.lg }}>
                    <ActivityIndicator color={colors.brandDeep} />
                  </View>
                ) : null
              }
            />
          )}
        </View>
      ) : (
        // Regular post feed
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: spacing.xxxl }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brandDeep} />}
        >
          {loading ? (
            <Loading />
          ) : posts.length === 0 ? (
            <EmptyState
              icon="mirror"
              title="No looks yet"
              subtitle={
                activeTab === "following"
                  ? "Follow creators and pros to see their looks here."
                  : "Try a different category or check back soon."
              }
              action={activeTab !== "foryou" ? <Btn label="Explore For You" onPress={() => setActiveTab("foryou")} variant="outline" /> : undefined}
            />
          ) : (
            <View style={{ marginTop: spacing.sm }}>
              <MasonryFeed posts={posts} tight />
            </View>
          )}
        </ScrollView>
      )}

      <LocationPicker ref={locationPickerRef} />
    </View>
  );
}

function NearbyControls({
  coords,
  source,
  locationDisplay,
  permissionBlocked,
  radiusMi,
  isSearchOverride,
  savedLocationDisplay,
  onSetRadius,
  onRequestLocation,
  onChangeLocation,
  onClearSearch,
  onOpenSettings,
  colors,
}: {
  coords: { lat: number; lng: number } | null;
  source: "gps" | "manual" | null;
  locationDisplay: string | null;
  permissionBlocked: boolean;
  radiusMi: number;
  isSearchOverride: boolean;
  savedLocationDisplay: string | null;
  onSetRadius: (n: number) => void;
  onRequestLocation: () => void;
  onChangeLocation: () => void;
  onClearSearch: () => void;
  onOpenSettings: () => void;
  colors: any;
}) {
  if (!coords) return null;

  return (
    <View style={styles.nearbyWrap}>
      {/* Search override banner */}
      {isSearchOverride && savedLocationDisplay && (
        <View style={[styles.searchBanner, { backgroundColor: colors.brandMuted }]}>
          <MaterialCommunityIcons name="magnify" size={14} color={colors.brandDeep} />
          <Text style={[styles.searchBannerText, { color: colors.brandDeep }]}>
            Searching in a different area
          </Text>
          <Pressable onPress={onClearSearch} hitSlop={8}>
            <Text style={[styles.clearBtn, { color: colors.brandDeep }]}>Back to {savedLocationDisplay}</Text>
          </Pressable>
        </View>
      )}

      {/* Location status row */}
      <Pressable style={styles.locStatusRow} onPress={onChangeLocation}>
        <MaterialCommunityIcons
          name={isSearchOverride ? "magnify" : source === "gps" ? "crosshairs-gps" : "map-marker"}
          size={15}
          color={colors.brandDeep}
        />
        <Text style={[styles.locStatusText, { color: colors.onSurface }]}>
          {locationDisplay || "Current location"}
        </Text>
        <Text style={[styles.changeBtn, { color: colors.brandDeep }]}>Change</Text>
      </Pressable>

      {/* Radius chips */}
      <View style={styles.radiusRow}>
        <Text style={[styles.radiusLabel, { color: colors.onSurface }]}>Within</Text>
        {RADIUS_OPTIONS.map((r) => (
          <Pressable
            key={r}
            testID={`nearby-radius-${r}`}
            onPress={() => onSetRadius(r)}
            style={[
              styles.radiusChip,
              { borderColor: colors.border, backgroundColor: colors.surface },
              radiusMi === r && { backgroundColor: colors.surfaceInverse, borderColor: colors.surfaceInverse },
            ]}
          >
            <Text style={[styles.radiusChipText, { color: colors.faint }, radiusMi === r && { color: colors.onSurfaceInverse }]}>
              {r} mi
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function TopTab({ label, active, onPress, colors }: { label: string; active: boolean; onPress: () => void; colors: any }) {
  return (
    <Pressable testID={`home-tab-${label}`} onPress={onPress} style={styles.topTab}>
      <Text style={[styles.topTabText, { color: colors.faint }, active && { color: colors.onSurface }]}>{label}</Text>
      {active && <View style={[styles.topTabUnderline, { backgroundColor: colors.brandDeep }]} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: spacing.lg,
    paddingBottom: 0,
    borderBottomWidth: 1,
  },
  headerTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: spacing.md },
  brand: { fontFamily: font.display, fontSize: 30 },
  headerActions: { flexDirection: "row", gap: spacing.sm },
  iconBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
  },
  badge: { position: "absolute", top: 10, right: 11, width: 9, height: 9, borderRadius: 5, borderWidth: 1.5 },
  tabRow: { gap: spacing.xl, paddingRight: spacing.xl, alignItems: "flex-end" },
  topTab: { alignItems: "center", paddingBottom: spacing.sm },
  topTabText: { fontFamily: font.semibold, fontSize: 16 },
  topTabUnderline: { height: 2.5, width: 20, borderRadius: 2, marginTop: 6, position: "absolute", bottom: 2 },

  // Nearby controls
  nearbyWrap: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.sm, gap: spacing.sm },
  searchBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: rad.md,
    marginBottom: spacing.xs,
  },
  searchBannerText: { fontFamily: font.medium, fontSize: 12, flex: 1 },
  clearBtn: { fontFamily: font.semibold, fontSize: 12, textDecorationLine: "underline" },
  locStatusRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  locStatusText: { fontFamily: font.medium, fontSize: 13, flex: 1 },
  changeBtn: { fontFamily: font.semibold, fontSize: 13 },
  radiusRow: { flexDirection: "row", alignItems: "center", gap: spacing.xs, flexWrap: "wrap", marginTop: 2 },
  radiusLabel: { fontFamily: font.semibold, fontSize: 13, marginRight: 2 },
  radiusChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
    borderRadius: rad.pill,
    borderWidth: 1,
  },
  radiusChipText: { fontFamily: font.semibold, fontSize: 12.5 },
});
