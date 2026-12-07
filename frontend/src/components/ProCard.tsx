import React from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { useRouter } from "expo-router";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { spacing, radius, font } from "@/src/theme/tokens";
import { Avatar, VerifiedBadge } from "@/src/components/ui";
import { useTheme } from "@/src/hooks/useTheme";

export type Pro = {
  id: string;
  username: string;
  business_name: string;
  avatar_url?: string | null;
  bio?: string;
  city?: string | null;
  state?: string | null;
  verification_status?: string;
  starting_price?: number | null;
  distance?: number | null;
  distance_mi?: number | string | null;  // Can be number, "< 5" (approximate), or null (city_only)
  services_preview?: string[];
  location_type?: string;
  category_ids?: string[];
};

export function ProRow({ pro, reasons }: { pro: Pro; reasons?: Record<string, any> }) {
  const router = useRouter();
  const { colors } = useTheme();
  const specialty =
    reasons?.service_match === true
      ? "Exact match"
      : reasons?.style_match
      ? "Style match"
      : pro.services_preview?.length
      ? pro.services_preview.slice(0, 2).join(", ")
      : (pro.bio || "").split(".")[0];

  // Handle distance display - can be number, "< 5" string, or null
  const displayDistance = pro.distance_mi ?? pro.distance;
  const hasDistance = displayDistance != null;
  const distanceText = typeof displayDistance === "string" ? displayDistance : `${displayDistance}`;

  // Location display: show city if no distance (city_only privacy)
  const locationDisplay = hasDistance ? `${distanceText} mi` : (pro.city || null);

  return (
    <Pressable
      testID={`pro-row-${pro.id}`}
      onPress={() => router.push(`/professional/${pro.id}`)}
      style={[styles.row, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]}
    >
      <Avatar uri={pro.avatar_url} name={pro.business_name} size={54} />
      <View style={{ flex: 1, marginLeft: spacing.md }}>
        <View style={styles.nameRow}>
          <Text style={[styles.name, { color: colors.onSurface }]} numberOfLines={1}>
            {pro.business_name}
          </Text>
          <VerifiedBadge status={pro.verification_status} />
        </View>
        <Text style={[styles.specialty, { color: colors.muted }]} numberOfLines={1}>
          {specialty || `@${pro.username}`}
        </Text>
        <View style={styles.metaRow}>
          {locationDisplay && (
            <View style={styles.metaItem}>
              <MaterialCommunityIcons name="map-marker-outline" size={13} color={colors.muted} />
              <Text style={[styles.metaText, { color: colors.muted }]}>{locationDisplay}</Text>
            </View>
          )}
          {pro.starting_price != null && (
            <Text style={[styles.price, { color: colors.brandDeep }]}>From ${pro.starting_price}</Text>
          )}
        </View>
      </View>
      <MaterialCommunityIcons name="chevron-right" size={22} color={colors.faint} />
    </Pressable>
  );
}

export function ProCardCompact({ pro }: { pro: Pro }) {
  const router = useRouter();
  const { colors } = useTheme();
  return (
    <Pressable
      testID={`pro-card-${pro.id}`}
      onPress={() => router.push(`/professional/${pro.id}`)}
      style={[styles.card, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]}
    >
      <Avatar uri={pro.avatar_url} name={pro.business_name} size={64} ring />
      <View style={styles.cardNameRow}>
        <Text style={[styles.cardName, { color: colors.onSurface }]} numberOfLines={1}>
          {pro.business_name}
        </Text>
        <VerifiedBadge status={pro.verification_status} size={13} />
      </View>
      <Text style={[styles.cardCity, { color: colors.muted }]} numberOfLines={1}>
        {pro.city || `@${pro.username}`}
      </Text>
      {pro.starting_price != null && <Text style={[styles.cardPrice, { color: colors.brandDeep }]}>From ${pro.starting_price}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: radius.lg,
    padding: spacing.md,
    borderWidth: 1,
  },
  nameRow: { flexDirection: "row", alignItems: "center" },
  name: { fontFamily: font.bold, fontSize: 15, flexShrink: 1 },
  specialty: { fontFamily: font.regular, fontSize: 12.5, marginTop: 1 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginTop: 5 },
  metaItem: { flexDirection: "row", alignItems: "center", gap: 3 },
  metaText: { fontFamily: font.medium, fontSize: 12 },
  price: { fontFamily: font.bold, fontSize: 12.5 },
  card: {
    width: 128,
    borderRadius: radius.lg,
    padding: spacing.md,
    alignItems: "center",
    borderWidth: 1,
  },
  cardNameRow: { flexDirection: "row", alignItems: "center", marginTop: spacing.sm },
  cardName: { fontFamily: font.semibold, fontSize: 13, textAlign: "center" },
  cardCity: { fontFamily: font.regular, fontSize: 11, marginTop: 1 },
  cardPrice: { fontFamily: font.bold, fontSize: 12, marginTop: 4 },
});
