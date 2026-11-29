import React from 'react';
import { ScrollView, TouchableOpacity, Text, View, StyleSheet } from 'react-native';
import { useTheme } from '../theme';
import type { ToolbarAction } from './types';

interface EditorToolbarProps {
  format: 'markdown' | 'html';
  canUndo: boolean;
  canRedo: boolean;
  onAction: (action: ToolbarAction) => void;
  onUndo: () => void;
  onRedo: () => void;
}

interface ToolbarButtonDef {
  action: ToolbarAction;
  label: string;
  accessibilityLabel: string;
}

const MARKDOWN_BUTTONS: ToolbarButtonDef[] = [
  { action: 'heading', label: 'H', accessibilityLabel: 'Heading' },
  { action: 'bold', label: 'B', accessibilityLabel: 'Bold' },
  { action: 'italic', label: 'I', accessibilityLabel: 'Italic' },
  { action: 'code', label: '</>', accessibilityLabel: 'Inline code' },
  { action: 'quote', label: '“', accessibilityLabel: 'Quote' },
  { action: 'bullet', label: '•', accessibilityLabel: 'Bullet list' },
  { action: 'numbered', label: '1.', accessibilityLabel: 'Numbered list' },
  { action: 'checkbox', label: '☑', accessibilityLabel: 'Checkbox' },
  { action: 'link', label: '🔗', accessibilityLabel: 'Link' },
];

export function EditorToolbar({
  format,
  canUndo,
  canRedo,
  onAction,
  onUndo,
  onRedo,
}: EditorToolbarProps) {
  const theme = useTheme();

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: theme.panel, borderTopColor: theme.border },
      ]}
    >
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="always"
        contentContainerStyle={styles.scrollContent}
      >
        <TouchableOpacity
          style={[styles.button, !canUndo && styles.disabled]}
          onPress={onUndo}
          disabled={!canUndo}
          accessibilityLabel="Undo"
        >
          <Text style={[styles.buttonText, { color: theme.text }]}>↶</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.button, !canRedo && styles.disabled]}
          onPress={onRedo}
          disabled={!canRedo}
          accessibilityLabel="Redo"
        >
          <Text style={[styles.buttonText, { color: theme.text }]}>↷</Text>
        </TouchableOpacity>

        <View style={[styles.divider, { backgroundColor: theme.border }]} />

        {format === 'markdown' ? (
          MARKDOWN_BUTTONS.map((btn) => (
            <TouchableOpacity
              key={btn.action}
              style={styles.button}
              onPress={() => onAction(btn.action)}
              accessibilityLabel={btn.accessibilityLabel}
            >
              <Text
                style={[
                  styles.buttonText,
                  { color: theme.text },
                  btn.action === 'bold' && styles.boldText,
                  btn.action === 'italic' && styles.italicText,
                  btn.action === 'code' && styles.monoText,
                ]}
              >
                {btn.label}
              </Text>
            </TouchableOpacity>
          ))
        ) : (
          <View style={styles.htmlHint}>
            <Text style={[styles.htmlHintText, { color: theme.h4 }]}>
              HTML Source Mode
            </Text>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderTopWidth: 1,
    minHeight: 48,
  },
  scrollContent: {
    alignItems: 'center',
    paddingHorizontal: 6,
  },
  button: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 8,
    borderRadius: 6,
  },
  buttonText: {
    fontSize: 16,
    fontWeight: '600',
  },
  boldText: {
    fontWeight: '800',
  },
  italicText: {
    fontStyle: 'italic',
  },
  monoText: {
    fontFamily: 'monospace',
    fontSize: 13,
  },
  disabled: {
    opacity: 0.35,
  },
  divider: {
    width: 1,
    height: 24,
    marginHorizontal: 4,
  },
  htmlHint: {
    paddingHorizontal: 12,
    justifyContent: 'center',
    minHeight: 44,
  },
  htmlHintText: {
    fontSize: 12,
    fontWeight: '600',
  },
});
