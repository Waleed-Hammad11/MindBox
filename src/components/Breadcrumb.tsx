import React from 'react';
import {
  I18nManager,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import type { Folder } from '../data/types';

interface BreadcrumbProps {
  path: Folder[];
  onNavigate: (folderId: string | null) => void;
}

export function Breadcrumb({ path, onNavigate }: BreadcrumbProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const chevronName = I18nManager.isRTL ? 'chevron-left' : 'chevron-right';

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={[styles.container, { borderBottomColor: theme.border }]}
      contentContainerStyle={[
        styles.content,
        {
          paddingLeft: 16 + insets.left,
          paddingRight: 16 + insets.right,
        },
      ]}
    >
      <TouchableOpacity
        onPress={() => onNavigate(null)}
        style={styles.segment}
        accessibilityRole="button"
        accessibilityLabel="Navigate to Home"
      >
        <Text style={[styles.text, { color: theme.muted }]}>Home</Text>
      </TouchableOpacity>
      {path.map((folder, i) => {
        const isLast = i === path.length - 1;
        return (
          <View key={folder.id} style={styles.segmentRow}>
            <Feather
              name={chevronName}
              size={14}
              color={theme.muted}
              style={styles.separator}
            />
            {!isLast ? (
              <TouchableOpacity
                onPress={() => onNavigate(folder.id)}
                style={styles.segment}
                accessibilityRole="button"
                accessibilityLabel={`Navigate to ${folder.name}`}
              >
                <Text style={[styles.text, { color: theme.muted }]}>
                  {folder.name}
                </Text>
              </TouchableOpacity>
            ) : (
              <Text style={[styles.text, styles.current, { color: theme.text }]}>
                {folder.name}
              </Text>
            )}
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 0,
    flexShrink: 0,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  content: {
    alignItems: 'center',
    paddingVertical: 2,
  },
  segmentRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  segment: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
  text: {
    fontSize: 13.5,
  },
  current: {
    fontWeight: '600',
  },
  separator: {
    marginHorizontal: 6,
  },
});
