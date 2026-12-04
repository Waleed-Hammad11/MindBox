import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  StyleSheet,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Highlight, HighlightColor } from '../data/types';
import { useTheme } from '../theme';
import { detectTextDirection, resolveEditorDirection } from '../editor/direction';
import { HIGHLIGHT_SWATCHES } from './SelectionToolbar';

interface HighlightPopupProps {
  highlight: Highlight | null;
  onChangeColor: (id: string, color: HighlightColor) => void;
  onSaveComment: (id: string, comment: string | null) => void;
  onOpenFullEditor: (highlight: Highlight) => void;
  onShare?: (highlight: Highlight) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}

export function HighlightPopup({
  highlight,
  onChangeColor,
  onSaveComment,
  onOpenFullEditor,
  onShare,
  onDelete,
  onClose,
}: HighlightPopupProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [comment, setComment] = useState(highlight?.comment ?? '');
  const [prevKey, setPrevKey] = useState(`${highlight?.id ?? ''}:${highlight?.comment ?? ''}`);

  const currentKey = `${highlight?.id ?? ''}:${highlight?.comment ?? ''}`;
  if (currentKey !== prevKey) {
    setPrevKey(currentKey);
    setComment(highlight?.comment ?? '');
  }

  if (!highlight) return null;

  const inputDir = resolveEditorDirection('auto', comment || highlight.exact);
  const quoteDir = detectTextDirection(highlight.exact);

  return (
    <Modal
      visible={Boolean(highlight)}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.overlay,
          {
            backgroundColor: theme.scrim,
            paddingLeft: Math.max(20, insets.left),
            paddingRight: Math.max(20, insets.right),
            paddingTop: Math.max(20, insets.top),
            paddingBottom: Math.max(20, insets.bottom),
          },
        ]}
      >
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
              {
                maxHeight: Math.round(height * 0.85),
                backgroundColor: theme.surface,
                borderColor: theme.borderStrong,
              },
            ]}
          >
            <ScrollView
              showsVerticalScrollIndicator={false}
              bounces={false}
              keyboardShouldPersistTaps="handled"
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

                {onShare ? (
                  <TouchableOpacity
                    style={styles.iconBtn}
                    onPress={() => {
                      onClose();
                      onShare(highlight);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Share highlight"
                  >
                    <Feather name="share-2" size={17} color={theme.text} />
                  </TouchableOpacity>
                ) : null}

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
                style={[
                  styles.quote,
                  {
                    color: theme.muted,
                    textAlign: quoteDir === 'rtl' ? 'right' : 'left',
                    writingDirection: quoteDir,
                  },
                ]}
                numberOfLines={2}
              >
                &ldquo;{highlight.exact}&rdquo;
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
