import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '../theme';
import { AnimatedPressable } from './AnimatedPressable';

interface NoteNotFoundProps {
  onBackHome: () => void;
}

/**
 * Fallback view shown when opening a deleted or missing note URL directly.
 */
export function NoteNotFound({ onBackHome }: NoteNotFoundProps) {
  const theme = useTheme();

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={[styles.iconBox, { backgroundColor: theme.panel3 }]}>
        <Feather name="file-text" size={28} color={theme.h2} />
      </View>
      <Text style={[styles.title, { color: theme.text }]}>Note not found</Text>
      <Text style={[styles.subtitle, { color: theme.muted }]}>
        This note may have been deleted or its link is no longer valid.
      </Text>
      <AnimatedPressable
        style={[styles.btn, { backgroundColor: theme.h2 }]}
        onPress={onBackHome}
        accessibilityLabel="Back to Home"
      >
        <Feather name="home" size={16} color="#fff" />
        <Text style={styles.btnText}>Back to Home</Text>
      </AnimatedPressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  iconBox: {
    width: 64,
    height: 64,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 19,
    fontWeight: '700',
    marginBottom: 8,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 22,
  },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 12,
  },
  btnText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
  },
});
