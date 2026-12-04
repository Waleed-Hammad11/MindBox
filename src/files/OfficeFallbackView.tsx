import React, { useCallback } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { openFileWithExternalApp } from '../data/file-storage';
import type { FolderFile } from '../data/types';
import { useTheme } from '../theme';

type FeatherIconName = React.ComponentProps<typeof Feather>['name'];

interface OfficeFallbackViewProps {
  file: FolderFile;
  icon?: FeatherIconName;
  iconColor?: string;
  title?: string;
  subtitle?: string;
  message: string;
  buttonLabel?: string;
}

/**
 * Formats a file's display name without duplicating its extension suffix.
 */
export function formatDisplayFileName(
  file: Pick<FolderFile, 'name' | 'extension'>,
): string {
  if (!file.extension) return file.name;
  const lowerName = file.name.toLowerCase();
  const lowerExt = file.extension.toLowerCase();
  return lowerName.endsWith(lowerExt) ? file.name : `${file.name}${file.extension}`;
}

/**
 * Shared accessible fallback/error card with 1-tap external app opening.
 */
export function OfficeFallbackView({
  file,
  icon = 'file-text',
  iconColor,
  title = 'Preview unavailable',
  subtitle,
  message,
  buttonLabel = 'Open with App',
}: OfficeFallbackViewProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const displaySubtitle = subtitle ?? formatDisplayFileName(file);

  const handleOpenExternal = useCallback(() => {
    void openFileWithExternalApp(file).catch((err) => {
      Alert.alert(
        'Cannot open file',
        err instanceof Error ? err.message : 'No compatible app found.',
      );
    });
  }, [file]);

  return (
    <ScrollView
      style={[styles.scroll, { backgroundColor: theme.background }]}
      contentContainerStyle={[
        styles.container,
        {
          paddingLeft: Math.max(24, insets.left + 12),
          paddingRight: Math.max(24, insets.right + 12),
          paddingBottom: Math.max(24, insets.bottom + 12),
        },
      ]}
    >
      <View
        style={[
          styles.card,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}
      >
        <Feather
          name={icon}
          size={36}
          color={iconColor ?? theme.h2}
          style={styles.icon}
        />
        <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
        {displaySubtitle ? (
          <Text style={[styles.subtitle, { color: theme.h2 }]} numberOfLines={2}>
            {displaySubtitle}
          </Text>
        ) : null}
        <Text style={[styles.message, { color: theme.muted }]}>{message}</Text>
        <TouchableOpacity
          style={[styles.button, { backgroundColor: theme.accent }]}
          onPress={handleOpenExternal}
          activeOpacity={0.82}
          accessibilityRole="button"
          accessibilityLabel={buttonLabel}
        >
          <Feather name="external-link" size={16} color={theme.onAccent} />
          <Text style={[styles.buttonText, { color: theme.onAccent }]}>
            {buttonLabel}
          </Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
  },
  container: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 24,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    borderRadius: 16,
    borderWidth: 1,
    padding: 22,
    alignItems: 'center',
  },
  icon: {
    marginBottom: 10,
  },
  title: {
    fontSize: 17.5,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 13.5,
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: 8,
  },
  message: {
    fontSize: 13.5,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 18,
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 18,
    minWidth: 44,
    minHeight: 44,
    borderRadius: 10,
  },
  buttonText: {
    fontSize: 14.5,
    fontWeight: '700',
  },
});
