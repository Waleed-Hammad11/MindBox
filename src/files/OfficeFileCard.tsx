import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import type { FolderFile } from '../data/types';
import { formatFileSize } from '../data/file-storage';
import { formatEditedTime } from '../utils/date';
import { getFileVisualMeta } from '../components/FileCard';
import { formatDisplayFileName } from './OfficeFallbackView';

interface OfficeFileCardProps {
  file: FolderFile;
  folderPath: string;
  onOpenExternal: () => void;
  onShare: () => void;
  onMove: () => void;
}

export function OfficeFileCard({
  file,
  folderPath,
  onOpenExternal,
  onShare,
  onMove,
}: OfficeFileCardProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const meta = getFileVisualMeta(file.fileKind, file.extension);
  const displayName = formatDisplayFileName(file);

  return (
    <ScrollView
      style={[styles.scroll, { backgroundColor: theme.background }]}
      contentContainerStyle={[
        styles.container,
        {
          paddingLeft: Math.max(20, insets.left + 12),
          paddingRight: Math.max(20, insets.right + 12),
          paddingBottom: Math.max(20, insets.bottom + 12),
        },
      ]}
    >
      <View
        style={[
          styles.card,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}
      >
        <View style={[styles.badge, { backgroundColor: meta.backgroundColor }]}>
          <Feather name={meta.icon} size={36} color={meta.color} />
        </View>

        <Text style={[styles.title, { color: theme.text }]} numberOfLines={2}>
          {displayName}
        </Text>

        <Text style={[styles.meta, { color: theme.muted }]}>
          {`${meta.label} · ${formatFileSize(file.sizeBytes)} · ${formatEditedTime(file.updatedAt)}`}
        </Text>

        <Text style={[styles.path, { color: theme.h2 }]} numberOfLines={1}>
          {folderPath ? `Home › ${folderPath}` : 'Home'}
        </Text>

        <Text style={[styles.hint, { color: theme.muted }]}>
          Stored offline in this study folder. Open it in Word, PowerPoint, Excel,
          WPS Office, or any installed viewer on your phone.
        </Text>

        <TouchableOpacity
          style={[styles.primaryBtn, { backgroundColor: theme.accent }]}
          onPress={onOpenExternal}
          activeOpacity={0.82}
          accessibilityRole="button"
          accessibilityLabel="Open with App"
        >
          <Feather name="external-link" size={18} color={theme.onAccent} />
          <Text style={[styles.primaryBtnText, { color: theme.onAccent }]}>
            Open with App
          </Text>
        </TouchableOpacity>

        <View style={styles.secondaryRow}>
          <TouchableOpacity
            style={[
              styles.secondaryBtn,
              { backgroundColor: theme.panel2, borderColor: theme.border },
            ]}
            onPress={onShare}
            activeOpacity={0.78}
            accessibilityRole="button"
            accessibilityLabel="Share"
          >
            <Feather name="share-2" size={16} color={theme.text} />
            <Text style={[styles.secondaryText, { color: theme.text }]}>Share</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.secondaryBtn,
              { backgroundColor: theme.panel2, borderColor: theme.border },
            ]}
            onPress={onMove}
            activeOpacity={0.78}
            accessibilityRole="button"
            accessibilityLabel="Move"
          >
            <Feather name="folder" size={16} color={theme.text} />
            <Text style={[styles.secondaryText, { color: theme.text }]}>Move</Text>
          </TouchableOpacity>
        </View>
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
    paddingVertical: 20,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 20,
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
  },
  badge: {
    width: 76,
    height: 76,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 19,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 6,
  },
  meta: {
    fontSize: 13.5,
    marginBottom: 4,
  },
  path: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 14,
  },
  hint: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 20,
  },
  primaryBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 48,
    minWidth: 44,
    borderRadius: 12,
    marginBottom: 10,
  },
  primaryBtnText: {
    fontSize: 15.5,
    fontWeight: '700',
  },
  secondaryRow: {
    width: '100%',
    flexDirection: 'row',
    gap: 10,
  },
  secondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    minHeight: 44,
    minWidth: 44,
    borderRadius: 12,
    borderWidth: 1,
  },
  secondaryText: {
    fontSize: 14.5,
    fontWeight: '600',
  },
});
