import React from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  useWindowDimensions,
  StyleSheet,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { detectTextDirection } from '../editor/direction';

interface ConfirmDialogProps {
  visible: boolean;
  title: string;
  message: string;
  linkPreview?: string;
  confirmLabel?: string;
  confirmTone?: 'danger' | 'primary';
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  visible,
  title,
  message,
  linkPreview,
  confirmLabel = 'Delete',
  confirmTone = 'danger',
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const confirmBg = confirmTone === 'primary' ? theme.accent : theme.danger;
  const confirmFg = confirmTone === 'primary' ? theme.onAccent : theme.onDanger;
  const titleDir = detectTextDirection(title);
  const messageDir = detectTextDirection(message);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View
        style={[
          styles.overlay,
          {
            backgroundColor: theme.scrim,
            paddingLeft: Math.max(16, insets.left),
            paddingRight: Math.max(16, insets.right),
            paddingTop: Math.max(16, insets.top),
            paddingBottom: Math.max(16, insets.bottom),
          },
        ]}
      >
        <View
          accessibilityViewIsModal={true}
          style={[
            styles.dialog,
            {
              maxHeight: Math.round(height * 0.85),
              backgroundColor: theme.surface,
              borderColor: theme.border,
            },
          ]}
        >
          <ScrollView showsVerticalScrollIndicator={false} bounces={false}>
            <Text
              accessibilityRole="header"
              style={[
                styles.title,
                {
                  color: theme.text,
                  textAlign: titleDir === 'rtl' ? 'right' : 'left',
                  writingDirection: titleDir,
                },
              ]}
            >
              {title}
            </Text>
            <Text
              style={[
                styles.message,
                {
                  color: theme.muted,
                  textAlign: messageDir === 'rtl' ? 'right' : 'left',
                  writingDirection: messageDir,
                },
              ]}
            >
              {message}
            </Text>
            {linkPreview ? (
              <Text style={[styles.linkPreview, { color: theme.accent }]} numberOfLines={2}>
                {linkPreview}
              </Text>
            ) : null}
            <View style={styles.buttons}>
              <TouchableOpacity
                style={[styles.button, { backgroundColor: theme.panel2 }]}
                onPress={onCancel}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel="Cancel"
              >
                <Text style={[styles.buttonText, { color: theme.text }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.button, { backgroundColor: confirmBg }]}
                onPress={onConfirm}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel={confirmLabel}
              >
                <Text style={[styles.buttonText, { color: confirmFg }]}>{confirmLabel}</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  dialog: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 16,
    borderWidth: 1,
    padding: 20,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 8,
  },
  message: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 14,
  },
  linkPreview: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 18,
  },
  buttons: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  button: {
    flex: 1,
    borderRadius: 12,
    minHeight: 46,
    justifyContent: 'center',
    alignItems: 'center',
  },
  buttonText: {
    fontSize: 15,
    fontWeight: '600',
  },
});
