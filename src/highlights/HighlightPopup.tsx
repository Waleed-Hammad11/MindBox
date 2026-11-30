import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import type { Highlight, HighlightColor } from '../data/types';
import { useTheme } from '../theme';
import { resolveEditorDirection } from '../editor/direction';
import { HIGHLIGHT_SWATCHES } from './SelectionToolbar';

interface HighlightPopupProps {
  highlight: Highlight | null;
  onChangeColor: (id: string, color: HighlightColor) => void;
  onSaveComment: (id: string, comment: string | null) => void;
  onOpenFullEditor: (highlight: Highlight) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}

export function HighlightPopup({
  highlight,
  onChangeColor,
  onSaveComment,
  onOpenFullEditor,
  onDelete,
  onClose,
}: HighlightPopupProps) {
  const theme = useTheme();
  const [comment, setComment] = useState('');

  useEffect(() => {
    setComment(highlight?.comment ?? '');
  }, [highlight?.id, highlight?.comment]);

  if (!highlight) return null;

  const inputDir = resolveEditorDirection('auto', comment || highlight.exact);

  return (
    <Modal
      visible={Boolean(highlight)}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={[styles.overlay, { backgroundColor: theme.scrim }]}>
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close highlight popup"
        />

        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.kav}
          pointerEvents="box-none"
        >
          <View
            accessibilityViewIsModal={true}
            style={[
              styles.card,
              { backgroundColor: theme.surface, borderColor: theme.borderStrong },
            ]}
          >
            <View style={styles.topRow}>
              <View style={styles.swatches}>
                {HIGHLIGHT_SWATCHES.map((s) => {
                  const active = highlight.color === s.color;
                  return (
                    <TouchableOpacity
                      key={s.color}
                      style={styles.swatchHit}
                      onPress={() => onChangeColor(highlight.id, s.color)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={`Set highlight ${s.label}`}
                    >
                      <View
                        style={[
                          styles.swatchOuter,
                          active && { borderWidth: 2, borderColor: theme.text },
                        ]}
                      >
                        <View
                          style={[
                            styles.swatchDot,
                            { backgroundColor: s.hex, borderColor: theme.borderStrong },
                          ]}
                        />
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <TouchableOpacity
                style={styles.iconBtn}
                onPress={() => {
                  onClose();
                  onOpenFullEditor(highlight);
                }}
                accessibilityRole="button"
                accessibilityLabel="Open full comment editor"
              >
                <Feather name="maximize-2" size={17} color={theme.accent} />
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.iconBtn}
                onPress={() => {
                  onDelete(highlight.id);
                  onClose();
                }}
                accessibilityRole="button"
                accessibilityLabel="Delete highlight"
              >
                <Feather name="trash-2" size={18} color={theme.danger} />
              </TouchableOpacity>
            </View>

            <Text
              style={[styles.quote, { color: theme.muted }]}
              numberOfLines={2}
            >
              "{highlight.exact}"
            </Text>

            <TextInput
              style={[
                styles.input,
                {
                  color: theme.text,
                  borderColor: theme.borderStrong,
                  backgroundColor: theme.inputBg,
                  textAlign: inputDir === 'rtl' ? 'right' : 'left',
                  writingDirection: inputDir,
                },
              ]}
              value={comment}
              onChangeText={setComment}
              placeholder="Add a comment (Markdown & $math$ supported)..."
              placeholderTextColor={theme.muted}
              multiline
              textAlignVertical="top"
            />

            <View style={styles.buttons}>
              <TouchableOpacity
                style={[styles.btn, { backgroundColor: theme.panel2 }]}
                onPress={onClose}
                accessibilityRole="button"
              >
                <Text style={[styles.btnText, { color: theme.text }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.btn, { backgroundColor: theme.accent }]}
                onPress={() => {
                  const trimmed = comment.trim();
                  onSaveComment(highlight.id, trimmed.length > 0 ? trimmed : null);
                  onClose();
                }}
                accessibilityRole="button"
              >
                <Text style={[styles.btnText, { color: theme.onAccent }]}>Save</Text>
              </TouchableOpacity>
            </View>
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
    padding: 20,
  },
  kav: {
    width: '100%',
    maxWidth: 400,
  },
  card: {
    width: '100%',
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  swatches: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  swatchHit: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  swatchOuter: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  swatchDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
  },
  iconBtn: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  quote: {
    fontSize: 13,
    fontStyle: 'italic',
    marginBottom: 10,
  },
  input: {
    borderWidth: 1.5,
    borderRadius: 10,
    padding: 12,
    fontSize: 16,
    minHeight: 88,
    marginBottom: 14,
  },
  buttons: {
    flexDirection: 'row',
    gap: 10,
  },
  btn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  btnText: {
    fontSize: 15,
    fontWeight: '600',
  },
});
