import React from 'react';
import { View, TouchableOpacity, Text, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../src/theme';
import { useSettingsStore } from '../src/state';
import { useAutoHideHeader } from '../src/hooks/useAutoHideHeader';
import {
  CollapsibleHeader,
  FolderBrowser,
  ScreenTransition,
  AnimatedPressable,
} from '../src/components';

export default function HomeScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { setTheme } = useSettingsStore();
  const { isLandscape, headerHidden, onScrollY } = useAutoHideHeader();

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
      <CollapsibleHeader hidden={headerHidden}>
        <View
          style={[
            styles.header,
            isLandscape && styles.headerCompact,
            {
              backgroundColor: theme.panel,
              borderBottomColor: theme.border,
              paddingTop: isLandscape
                ? Math.max(4, insets.top + 2)
                : Math.max(10, insets.top + 6),
              paddingLeft: Math.max(16, insets.left + 8),
              paddingRight: Math.max(16, insets.right + 8),
            },
          ]}
        >
          <View style={styles.brandRow}>
            <View
              style={[
                styles.logoBox,
                isLandscape && styles.logoBoxCompact,
                { backgroundColor: theme.accent },
              ]}
            >
              <Text style={[styles.logoLetter, { color: theme.onAccent }]}>M</Text>
            </View>
            <Text style={[styles.brandTitle, isLandscape && styles.brandTitleCompact, { color: theme.text }]}>
              MindBox
            </Text>
          </View>

          <View style={styles.headerActions}>
            <TouchableOpacity
              onPress={toggleTheme}
              style={[styles.headerBtn, isLandscape && styles.headerBtnCompact]}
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
              style={[styles.headerBtn, isLandscape && styles.headerBtnCompact]}
              accessibilityLabel="Search notes"
            >
              <Feather name="search" size={20} color={theme.text} />
            </TouchableOpacity>
          </View>
        </View>
      </CollapsibleHeader>

      <FolderBrowser
        folderId={null}
        listHeaderElement={searchPill}
        onScrollY={onScrollY}
      />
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
  headerCompact: {
    paddingBottom: 6,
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
  logoBoxCompact: {
    width: 26,
    height: 26,
  },
  logoLetter: {
    fontSize: 16,
    fontWeight: '800',
  },
  brandTitle: {
    fontSize: 20,
    fontWeight: '700',
  },
  brandTitleCompact: {
    fontSize: 17.5,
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
  headerBtnCompact: {
    minWidth: 38,
    minHeight: 36,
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
