import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  Modal,
  View,
  Text,
  TouchableOpacity,
  FlatList,
  StyleSheet,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Highlight, HighlightColor } from '../data/types';
import { useTheme } from '../theme';
import type { MatchedHighlight } from './matcher';
import { FormattedComment } from './FormattedComment';

const COLOR_BAR: Record<HighlightColor, string> = {
  yellow: '#ffd600',
  green: '#50c878',
  blue: '#50a0ff',
  pink: '#ff6496',
};

interface NotesPanelProps {
  visible: boolean;
  items: MatchedHighlight[];
  onGoTo: (highlightId: string) => void;
  onEdit: (highlight: Highlight) => void;
  onOpenEditor: (highlight: Highlight) => void;
  onDelete: (highlightId: string) => void;
  onCopyAllNotes: () => void;
  onClose: () => void;
}

export function NotesPanel({
  visible,
  items,
  onGoTo,
  onEdit,
  onOpenEditor,
  onDelete,
  onCopyAllNotes,
  onClose,
}: NotesPanelProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const slideAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      slideAnim.setValue(0);
      Animated.timing(slideAnim, {
        toValue: 1,
        duration: 240,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    }
  }, [visible, slideAnim]);

  const translateX = slideAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [360, 0],
  });

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={onClose}
    >
      <Animated.View style={[styles.backdrop, { opacity: slideAnim }]}>
        <TouchableOpacity style={styles.scrim} activeOpacity={1} onPress={onClose} />

        <Animated.View
          style={[
            styles.drawer,
            {
              backgroundColor: theme.panel,
              borderColor: theme.border,
              paddingTop: Math.max(14, insets.top),
              paddingBottom: Math.max(14, insets.bottom),
              transform: [{ translateX }],
            },
          ]}
        >
          <View style={[styles.header, { borderBottomColor: theme.border }]}>
            <Text style={[styles.headerTitle, { color: theme.text }]}>
              Notes ({items.length})
            </Text>
            <View style={styles.headerActions}>
              {items.length > 0 ? (
                <TouchableOpacity
                  style={styles.copyAllBtn}
                  onPress={onCopyAllNotes}
                  accessibilityLabel="Copy all highlights and comments"
                >
                  <Feather name="copy" size={16} color={theme.h2} />
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity
                onPress={onClose}
                style={styles.closeBtn}
                accessibilityLabel="Close notes panel"
              >
                <Feather name="x" size={19} color={theme.muted} />
              </TouchableOpacity>
            </View>
          </View>

          {items.length === 0 ? (
            <View style={styles.empty}>
              <Feather name="edit-3" size={28} color={theme.muted} />
              <Text style={[styles.emptyTitle, { color: theme.text }]}>
                No highlights yet
              </Text>
              <Text style={[styles.emptySub, { color: theme.muted }]}>
                Select text in the note to highlight or add a comment.
              </Text>
            </View>
          ) : (
            <FlatList
              data={items}
              keyExtractor={(item) => item.highlight.id}
              renderItem={({ item }) => {
                const { highlight, found } = item;
                const barColor = COLOR_BAR[highlight.color];
                const bgTint = theme.highlight[highlight.color];

                return (
                  <View
                    style={[styles.card, { borderBottomColor: theme.border }]}
                  >
                    <TouchableOpacity
                      style={[
                        styles.quoteBox,
                        {
                          backgroundColor: bgTint,
                          borderLeftColor: barColor,
                        },
                      ]}
                      disabled={!found}
                      onPress={() => {
                        onGoTo(highlight.id);
                        onClose();
                      }}
                      activeOpacity={0.75}
                    >
                      <Text style={[styles.quoteText, { color: theme.text }]}>
                        {highlight.exact}
                      </Text>
                    </TouchableOpacity>

                    {highlight.comment ? (
                      <FormattedComment comment={highlight.comment} />
                    ) : null}

                    {!found ? (
                      <Text style={[styles.notFound, { color: theme.h4 }]}>
                        Not found in text
                      </Text>
                    ) : null}

                    <View style={styles.cardActions}>
                      {found ? (
                        <TouchableOpacity
                          style={styles.cardBtn}
                          onPress={() => {
                            onGoTo(highlight.id);
                            onClose();
                          }}
                        >
                          <Text style={[styles.cardBtnText, { color: theme.h2 }]}>
                            Go to
                          </Text>
                        </TouchableOpacity>
                      ) : null}
                      <TouchableOpacity
                        style={styles.cardBtn}
                        onPress={() => onEdit(highlight)}
                      >
                        <Text style={[styles.cardBtnText, { color: theme.muted }]}>
                          Edit
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.cardBtn}
                        onPress={() => onOpenEditor(highlight)}
                      >
                        <Text style={[styles.cardBtnText, { color: theme.muted }]}>
                          Open
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.cardBtn}
                        onPress={() => onDelete(highlight.id)}
                      >
                        <Text style={[styles.cardBtnText, { color: theme.danger }]}>
                          Delete
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              }}
            />
          )}
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  scrim: {
    flex: 1,
  },
  drawer: {
    width: '84%',
    maxWidth: 360,
    height: '100%',
    borderLeftWidth: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 16,
    paddingRight: 8,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  copyAllBtn: {
    minWidth: 40,
    minHeight: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeBtn: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  empty: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 28,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginTop: 8,
  },
  emptySub: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  card: {
    padding: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  quoteBox: {
    borderLeftWidth: 3,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  quoteText: {
    fontSize: 14,
    lineHeight: 20,
  },
  commentText: {
    fontSize: 13.5,
    lineHeight: 19,
    marginTop: 8,
  },
  notFound: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 6,
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginTop: 8,
  },
  cardBtn: {
    minHeight: 32,
    justifyContent: 'center',
  },
  cardBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
