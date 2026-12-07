import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

/**
 * Storage utility that provides consistent API for both
 * regular AsyncStorage and SecureStore (for sensitive data like tokens).
 */
export const storage = {
  /**
   * Get an item from AsyncStorage
   */
  async getItem<T = string>(key: string, defaultValue?: T): Promise<T | undefined> {
    try {
      const value = await AsyncStorage.getItem(key);
      if (value === null) return defaultValue;
      try {
        return JSON.parse(value) as T;
      } catch {
        return value as unknown as T;
      }
    } catch {
      return defaultValue;
    }
  },

  /**
   * Set an item in AsyncStorage
   */
  async setItem(key: string, value: unknown): Promise<void> {
    try {
      const str = typeof value === "string" ? value : JSON.stringify(value);
      await AsyncStorage.setItem(key, str);
    } catch {
      // Silently fail
    }
  },

  /**
   * Remove an item from AsyncStorage
   */
  async removeItem(key: string): Promise<void> {
    try {
      await AsyncStorage.removeItem(key);
    } catch {
      // Silently fail
    }
  },

  /**
   * Get a secure item (uses SecureStore on native, AsyncStorage on web)
   */
  async secureGet(key: string, defaultValue: string = ""): Promise<string> {
    try {
      if (Platform.OS === "web") {
        return (await AsyncStorage.getItem(key)) || defaultValue;
      }
      const value = await SecureStore.getItemAsync(key);
      return value || defaultValue;
    } catch {
      return defaultValue;
    }
  },

  /**
   * Set a secure item (uses SecureStore on native, AsyncStorage on web)
   */
  async secureSet(key: string, value: string): Promise<void> {
    try {
      if (Platform.OS === "web") {
        await AsyncStorage.setItem(key, value);
        return;
      }
      await SecureStore.setItemAsync(key, value);
    } catch {
      // Silently fail
    }
  },

  /**
   * Remove a secure item
   */
  async secureRemove(key: string): Promise<void> {
    try {
      if (Platform.OS === "web") {
        await AsyncStorage.removeItem(key);
        return;
      }
      await SecureStore.deleteItemAsync(key);
    } catch {
      // Silently fail
    }
  },
};
