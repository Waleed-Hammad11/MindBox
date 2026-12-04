import React, { useEffect, useState } from 'react';
import { Animated, View, TouchableOpacity, Text, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { HighlightColor } from '../data/types';
import { useTheme } from '../theme';

export const HIGHLIGHT_SWATCHES: {
  color: HighlightColor;
  hex: string;
  label: string;
}[] = [
  { color: 'yellow', hex: '#ffd600', label: 'Yellow' },
  { color: 'green', hex: '#50c878', label: 'Green' },
  { color: 'blue', hex: '#50a0ff', label: 'Blue' },
  { color: 'pink', hex: '#ff6496', label: 'Pink' },
];

interface SelectionToolbarProps {
  visible: boolean;
  onPickColor: (color: HighlightColor) => void;
  onComment: () => void;
  onCopySelectionMd: () => void;
  onShareSelection?: () => void;
  onDismiss: () => void;
}

export function SelectionToolbar({
  visible,
  onPickColor,
  onComment,
  onCopySelectionMd,
  onShareSelection,
  onDismiss,
}: SelectionToolbarProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [anim] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (visible) {
      Animated.spring(anim, {
        toValue: 1,
        useNativeDriver: true,
        speed: 24,
        bounciness: 7,
      }).start();
    } else {
      anim.setValue(0);
    }
  }, [visible, anim]);

  if (!visible) return null;

  const translateY = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [28, 0],
  });

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.wrapper,
        {
          bottom: 18 + insets.bottom,
          opacity: anim,
          transform: [{ translateY }],
        },
      ]}
    >
      <View
        style={[
          styles.pill,
          { backgroundColor: theme.surfaceElevated, borderColor: theme.borderStrong },
        ]}
      >
        {HIGHLIGHT_SWATCHES.map((s) => (
          <TouchableOpacity
            key={s.color}
            style={styles.swatchHit}
            onPress={() => onPickColor(s.color)}
            accessibilityRole="button"
            accessibilityLabel={`Highlight ${s.label}`}
          >
            <View
              style={[
                styles.swatchDot,
                { backgroundColor: s.hex, borderColor: theme.borderStrong },
              ]}
            />
          </TouchableOpacity>
        ))}

        <View style={[styles.divider, { backgroundColor: theme.border }]} />

        <TouchableOpacity
          style={styles.actionHit}
          onPress={onComment}
          accessibilityRole="button"
          accessibilityLabel="Add highlight comment"
        >
          <Feather name="message-square" size={18} color={theme.text} />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.copyHit}
          onPress={onCopySelectionMd}
          accessibilityRole="button"
          accessibilityLabel="Copy selected text"
        >
          <Text style={[styles.copyLabel, { color: theme.accent }]}>Copy</Text>
        </TouchableOpacity>

        {onShareSelection ? (
          <TouchableOpacity
            style={styles.actionHit}
            onPress={onShareSelection}
            accessibilityRole="button"
            accessibilityLabel="Share selected text"
          >
            <Feather name="share-2" size={17} color={theme.text} />
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity
          style={styles.actionHit}
          onPress={onDismiss}
          accessibilityRole="button"
          accessibilityLabel="Dismiss selection toolbar"
        >
          <Feather name="x" size={17} color={theme.muted} />
        </TouchableOpacity>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 12,
    right: 12,
    alignItems: 'center',
    zIndex: 40,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 26,
    borderWidth: 1,
    gap: 2,
    elevation: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.32,
    shadowRadius: 10,
  },
  swatchHit: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  swatchDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
  },
  divider: {
    width: 1,
    height: 22,
    marginHorizontal: 3,
  },
  actionHit: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  copyHit: {
    minWidth: 48,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 6,
  },
  copyLabel: {
    fontSize: 13.5,
    fontWeight: '700',
  },
});
