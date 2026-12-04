import React from 'react';
import {
  Platform,
  ScrollView,
  TouchableOpacity,
  Text,
  View,
  StyleSheet,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '../theme';
import type { ToolbarAction } from './types';
import type { FeatherIconName } from '../components/IconBadge';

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
  label?: string;
  icon?: FeatherIconName;
  accessibilityLabel: string;
}

const MARKDOWN_BUTTONS: ToolbarButtonDef[] = [
  { action: 'heading', label: 'H1', accessibilityLabel: 'Heading' },
  { action: 'bold', label: 'B', accessibilityLabel: 'Bold' },
  { action: 'italic', label: 'I', accessibilityLabel: 'Italic' },
  { action: 'code', label: '</>', accessibilityLabel: 'Inline code' },
  { action: 'quote', label: '“', accessibilityLabel: 'Quote' },
  { action: 'bullet', icon: 'list', accessibilityLabel: 'Bullet list' },
  { action: 'numbered', label: '1.', accessibilityLabel: 'Numbered list' },
  { action: 'checkbox', icon: 'check-square', accessibilityLabel: 'Checkbox' },
  { action: 'link', icon: 'link-2', accessibilityLabel: 'Link' },
  { action: 'image', icon: 'image', accessibilityLabel: 'Insert image' },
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
          <Feather name="rotate-ccw" size={17} color={theme.text} />
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.button, !canRedo && styles.disabled]}
          onPress={onRedo}
          disabled={!canRedo}
          accessibilityLabel="Redo"
        >
          <Feather name="rotate-cw" size={17} color={theme.text} />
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
              {btn.icon ? (
                <Feather name={btn.icon} size={18} color={theme.text} />
              ) : (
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
              )}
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
    borderTopWidth: StyleSheet.hairlineWidth,
    minHeight: 48,
  },
  scrollContent: {
    alignItems: 'center',
    paddingHorizontal: 8,
    gap: 2,
  },
  button: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 8,
    borderRadius: 8,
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
    fontFamily: Platform.select({
      ios: 'Georgia',
      android: 'serif',
      default: 'serif',
    }),
  },
  monoText: {
    fontFamily: Platform.select({
      ios: 'Menlo',
      android: 'monospace',
      default: 'monospace',
    }),
    fontSize: 13.5,
  },
  disabled: {
    opacity: 0.32,
  },
  divider: {
    width: 1,
    height: 22,
    marginHorizontal: 4,
  },
  htmlHint: {
    paddingHorizontal: 12,
    justifyContent: 'center',
    minHeight: 44,
  },
  htmlHintText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
});
