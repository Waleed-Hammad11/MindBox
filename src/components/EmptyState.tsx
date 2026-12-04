import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';

interface EmptyStateProps {
  title?: string;
  subtitle?: string;
  primaryLabel?: string;
  onPrimaryAction?: () => void;
  secondaryLabel?: string;
  onSecondaryAction?: () => void;
}

export function EmptyState({
  title = 'Your workspace is empty',
  subtitle = 'Create a note or folder to start. Everything stays on this phone.',
  primaryLabel,
  onPrimaryAction,
  secondaryLabel,
  onSecondaryAction,
}: EmptyStateProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={[
        styles.container,
        {
          paddingLeft: 32 + insets.left,
          paddingRight: 32 + insets.right,
          paddingTop: 24,
          paddingBottom: 60 + insets.bottom,
        },
      ]}
      bounces={false}
      showsVerticalScrollIndicator={false}
    >
      <View style={[styles.iconBox, { backgroundColor: theme.panel3 }]}>
        <Feather name="file-text" size={30} color={theme.accent} />
      </View>
      <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
      <Text style={[styles.subtitle, { color: theme.muted }]}>{subtitle}</Text>

      {primaryLabel && onPrimaryAction ? (
        <TouchableOpacity
          style={[styles.primaryBtn, { backgroundColor: theme.accent }]}
          onPress={onPrimaryAction}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={primaryLabel}
        >
          <Feather name="plus" size={18} color={theme.onAccent} />
          <Text style={[styles.primaryText, { color: theme.onAccent }]}>
            {primaryLabel}
          </Text>
        </TouchableOpacity>
      ) : null}

      {secondaryLabel && onSecondaryAction ? (
        <TouchableOpacity
          style={[
            styles.secondaryBtn,
            { backgroundColor: theme.panel2, borderColor: theme.border },
          ]}
          onPress={onSecondaryAction}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel={secondaryLabel}
        >
          <Text style={[styles.secondaryText, { color: theme.accent }]}>
            {secondaryLabel}
          </Text>
        </TouchableOpacity>
      ) : null}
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
  },
  iconBox: {
    width: 68,
    height: 68,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 20,
  },
  title: {
    fontSize: 19,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 14.5,
    lineHeight: 21,
    textAlign: 'center',
    maxWidth: 280,
    marginBottom: 24,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 24,
    minHeight: 46,
    borderRadius: 12,
    minWidth: 180,
  },
  primaryText: {
    fontSize: 15,
    fontWeight: '700',
  },
  secondaryBtn: {
    marginTop: 12,
    paddingHorizontal: 22,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    minWidth: 180,
  },
  secondaryText: {
    fontSize: 14.5,
    fontWeight: '600',
  },
});
