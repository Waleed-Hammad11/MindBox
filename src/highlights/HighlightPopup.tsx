import React, { useEffect, useState } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import type { Highlight, HighlightColor } from '../data/types';
import { useTheme } from '../theme';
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

  return (
    <Modal
      visible={Boolean(highlight)}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <View
          style={[
            styles.card,
            { backgroundColor: theme.surface, borderColor: theme.border },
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
                    accessibilityLabel={`Set highlight ${s.label}`}
                  >
                    <View
                      style={[
                        styles.swatchDot,
                        { backgroundColor: s.hex },
                        active && { borderWidth: 2.5, borderColor: '#fff' },
                      ]}
                    />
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
              accessibilityLabel="Open full comment editor"
            >
              <Feather name="maximize-2" size={17} color={theme.h2} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.iconBtn}
              onPress={() => {
                onDelete(highlight.id);
                onClose();
              }}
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
                borderColor: theme.h2,
                backgroundColor: theme.inputBg,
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
            >
              <Text style={[styles.btnText, { color: theme.text }]}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.btn, { backgroundColor: theme.h2 }]}
              onPress={() => {
                const trimmed = comment.trim();
                onSaveComment(highlight.id, trimmed.length > 0 ? trimmed : null);
                onClose();
              }}
            >
              <Text style={[styles.btnText, { color: '#fff' }]}>Save</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 400,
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
    minWidth: 38,
    minHeight: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  swatchDot: {
    width: 26,
    height: 26,
    borderRadius: 13,
  },
  iconBtn: {
    minWidth: 40,
    minHeight: 40,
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
