import React, { type ComponentRef } from 'react';
import { View, TextInput, TouchableOpacity, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '../theme';
import { detectTextDirection } from '../editor/direction';

interface SearchBarProps {
  value: string;
  onChangeText: (text: string) => void;
  onClear: () => void;
  placeholder?: string;
  inputRef?: React.RefObject<ComponentRef<typeof TextInput> | null>;
  compact?: boolean;
}

export function SearchBar({
  value,
  onChangeText,
  onClear,
  placeholder = 'Search notes',
  inputRef,
  compact = false,
}: SearchBarProps) {
  const theme = useTheme();
  const inputDir = detectTextDirection(value);

  return (
    <View
      style={[
        styles.container,
        compact && styles.compact,
        { backgroundColor: theme.panel3, borderColor: theme.border },
      ]}
    >
      <Feather name="search" size={17} color={theme.muted} style={styles.icon} />
      <TextInput
        ref={inputRef}
        style={[
          styles.input,
          {
            color: theme.text,
            textAlign: inputDir === 'rtl' ? 'right' : 'left',
            writingDirection: inputDir,
          },
        ]}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.muted}
        accessibilityRole="search"
        accessibilityLabel={placeholder}
        returnKeyType="search"
        autoCapitalize="none"
        autoCorrect={false}
      />
      {value.length > 0 && (
        <TouchableOpacity
          onPress={onClear}
          style={styles.clearBtn}
          accessibilityRole="button"
          accessibilityLabel="Clear search"
        >
          <Feather name="x" size={17} color={theme.muted} />
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    minHeight: 44,
  },
  compact: {
    margin: 0,
  },
  icon: {
    marginEnd: 10,
  },
  input: {
    flex: 1,
    fontSize: 15.5,
    minHeight: 42,
  },
  clearBtn: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
