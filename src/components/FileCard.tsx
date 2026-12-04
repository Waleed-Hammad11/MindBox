import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import type { FileKind, FolderFile } from '../data/types';
import { formatFileSize } from '../data/file-storage';
import { detectTextDirection } from '../editor/direction';
import { formatEditedTime } from '../utils/date';
import { IconBadge } from './IconBadge';
import { AnimatedPressable } from './AnimatedPressable';

interface FileCardProps {
  file: FolderFile;
  onPress: () => void;
  onLongPress: () => void;
}

type FeatherIconName = React.ComponentProps<typeof Feather>['name'];

export function getFileVisualMeta(
  fileKind: FileKind,
  extension: string,
): {
  icon: FeatherIconName;
  color: string;
  backgroundColor: string;
  label: string;
} {
  const extUpper = extension ? extension.replace(/^\./, '').toUpperCase() : '';
  switch (fileKind) {
    case 'pdf':
      return {
        icon: 'file-text',
        color: '#e5636f',
        backgroundColor: 'rgba(229, 99, 111, 0.14)',
        label: 'PDF',
      };
    case 'image':
      return {
        icon: 'image',
        color: '#8fc37a',
        backgroundColor: 'rgba(143, 195, 122, 0.14)',
        label: extUpper || 'Image',
      };
    case 'word':
      return {
        icon: 'file-text',
        color: '#5cabf0',
        backgroundColor: 'rgba(92, 171, 240, 0.14)',
        label: extUpper || 'Word',
      };
    case 'powerpoint':
      return {
        icon: 'monitor',
        color: '#e0a85c',
        backgroundColor: 'rgba(224, 168, 92, 0.14)',
        label: extUpper || 'PPT',
      };
    case 'excel':
      return {
        icon: 'grid',
        color: '#4ecdc4',
        backgroundColor: 'rgba(78, 205, 196, 0.14)',
        label: extUpper || 'Excel',
      };
    case 'data':
      return {
        icon: 'code',
        color: '#c4a7e7',
        backgroundColor: 'rgba(196, 167, 231, 0.14)',
        label: extUpper || 'Data',
      };
    default:
      return {
        icon: 'paperclip',
        color: '#999999',
        backgroundColor: 'rgba(153, 153, 153, 0.14)',
        label: extUpper || 'File',
      };
  }
}

export function FileCard({ file, onPress, onLongPress }: FileCardProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const meta = getFileVisualMeta(file.fileKind, file.extension);
  const subtitleParts = [
    meta.label,
    file.sizeBytes > 0 ? formatFileSize(file.sizeBytes) : null,
    formatEditedTime(file.updatedAt),
  ].filter(Boolean);
  const subtitle = subtitleParts.join(' · ');
  const titleDirection = detectTextDirection(file.name);

  return (
    <AnimatedPressable
      style={[
        styles.row,
        {
          borderBottomColor: theme.border,
          paddingLeft: 16 + insets.left,
          paddingRight: 16 + insets.right,
        },
      ]}
      onPress={onPress}
      onLongPress={onLongPress}
      scaleTo={0.985}
      accessibilityRole="button"
      accessibilityLabel={`File ${file.name}, ${subtitle}`}
      accessibilityHint="Double tap and hold for options"
    >
      <IconBadge
        name={meta.icon}
        color={meta.color}
        backgroundColor={meta.backgroundColor}
      />
      <View style={styles.info}>
        <Text
          style={[
            styles.title,
            { color: theme.text, writingDirection: titleDirection },
          ]}
          numberOfLines={1}
        >
          {file.name}
        </Text>
        <Text style={[styles.subtitle, { color: theme.muted }]} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 62,
    gap: 14,
  },
  info: {
    flex: 1,
  },
  title: {
    fontSize: 16,
    fontWeight: '600',
  },
  subtitle: {
    fontSize: 13,
    marginTop: 2,
  },
});
