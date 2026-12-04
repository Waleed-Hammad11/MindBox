import React from 'react';
import { View, TouchableOpacity, Text, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../src/theme';
import { useSettingsStore } from '../src/state';
import { FolderBrowser, ScreenTransition, AnimatedPressable } from '../src/components';

export default function HomeScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { setTheme } = useSettingsStore();

  const toggleTheme = () => {
    void setTheme(theme.isDark ? 'light' : 'dark');
  };

  const searchPill = (
    <AnimatedPressable
      style={[
        styles.searchPill,
        {
          backgroundColor: theme.panel3,
          borderColor: theme.border,
          marginLeft: 16 + insets.left,
          marginRight: 16 + insets.right,
        },
      ]}
      onPress={() => router.push('/search')}
      scaleTo={0.985}
      accessibilityLabel="Search notes"
    >
      <Feather name="search" size={17} color={theme.muted} />
      <Text style={[styles.searchPlaceholder, { color: theme.muted }]}>
        Search notes
      </Text>
    </AnimatedPressable>
  );

  return (
    <ScreenTransition direction="fade" style={{ backgroundColor: theme.background }}>
      <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View
        style={[
          styles.header,
          {
            backgroundColor: theme.panel,
            borderBottomColor: theme.border,
            paddingTop: Math.max(10, insets.top + 6),
            paddingLeft: Math.max(16, insets.left + 8),
            paddingRight: Math.max(16, insets.right + 8),
          },
        ]}
      >
        <View style={styles.brandRow}>
          <View style={[styles.logoBox, { backgroundColor: theme.accent }]}>
            <Text style={[styles.logoLetter, { color: theme.onAccent }]}>M</Text>
          </View>
          <Text style={[styles.brandTitle, { color: theme.text }]}>
            MindBox
          </Text>
        </View>

        <View style={styles.headerActions}>
          <TouchableOpacity
            onPress={toggleTheme}
            style={styles.headerBtn}
            accessibilityLabel="Toggle theme"
          >
            <Feather
              name={theme.isDark ? 'sun' : 'moon'}
              size={19}
              color={theme.text}
            />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => router.push('/search')}
            style={styles.headerBtn}
            accessibilityLabel="Search notes"
          >
            <Feather name="search" size={20} color={theme.text} />
          </TouchableOpacity>
        </View>
      </View>

      <FolderBrowser folderId={null} listHeaderElement={searchPill} />
      </View>
    </ScreenTransition>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  logoBox: {
    width: 30,
    height: 30,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  logoLetter: {
    fontSize: 16,
    fontWeight: '800',
  },
  brandTitle: {
    fontSize: 20,
    fontWeight: '700',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  headerBtn: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  searchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 14,
    marginBottom: 4,
    paddingHorizontal: 14,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    gap: 10,
  },
  searchPlaceholder: {
    fontSize: 15,
  },
});
