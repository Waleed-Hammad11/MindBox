import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  useWindowDimensions,
  StyleSheet,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { detectTextDirection } from '../editor/direction';

interface InputDialogProps {
  visible: boolean;
  title: string;
  placeholder?: string;
  initialValue?: string;
  submitLabel?: string;
  onSubmit: (value: string) => void;
  onCancel: () => void;
}

export function InputDialog({
  visible,
  title,
  placeholder = '',
  initialValue = '',
  submitLabel = 'Save',
  onSubmit,
  onCancel,
}: InputDialogProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [value, setValue] = useState(initialValue);
  const [prevVisible, setPrevVisible] = useState(visible);
  const [prevInitial, setPrevInitial] = useState(initialValue);

  if (visible !== prevVisible || (visible && initialValue !== prevInitial)) {
    setPrevVisible(visible);
    setPrevInitial(initialValue);
    if (visible) {
      setValue(initialValue);
    }
  }

  const trimmed = value.trim();
  const titleDir = detectTextDirection(title);
  const inputDir = detectTextDirection(value);
  const handleSubmit = () => {
    if (trimmed) onSubmit(trimmed);
  };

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
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.kav}
          pointerEvents="box-none"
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
            <ScrollView
              showsVerticalScrollIndicator={false}
              bounces={false}
              keyboardShouldPersistTaps="handled"
            >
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
              <TextInput
                style={[
                  styles.input,
                  {
                    color: theme.text,
                    borderColor: theme.border,
                    backgroundColor: theme.inputBg,
                    textAlign: inputDir === 'rtl' ? 'right' : 'left',
                    writingDirection: inputDir,
                  },
                ]}
                value={value}
                onChangeText={setValue}
                placeholder={placeholder}
                placeholderTextColor={theme.muted}
                accessibilityLabel={title}
                autoFocus
                onSubmitEditing={handleSubmit}
              />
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
                  style={[
                    styles.button,
                    { backgroundColor: theme.accent, opacity: trimmed ? 1 : 0.45 },
                  ]}
                  onPress={handleSubmit}
                  disabled={!trimmed}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel={submitLabel}
                  accessibilityState={{ disabled: !trimmed }}
                >
                  <Text style={[styles.buttonText, { color: theme.onAccent }]}>
                    {submitLabel}
                  </Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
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
  kav: {
    width: '100%',
    maxWidth: 380,
  },
  dialog: {
    width: '100%',
    borderRadius: 16,
    borderWidth: 1,
    padding: 20,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 14,
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    marginBottom: 18,
  },
  buttons: {
    flexDirection: 'row',
    gap: 10,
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
