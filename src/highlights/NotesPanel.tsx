import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  I18nManager,
  Modal,
  View,
  Text,
  TouchableOpacity,
  FlatList,
  useWindowDimensions,
  StyleSheet,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Highlight, HighlightColor } from '../data/types';
import { useTheme } from '../theme';
import { detectTextDirection } from '../editor/direction';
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
  onShareAllNotes?: () => void;
  onClose: () => void;
  unsupportedInOriginal?: boolean;
  onSwitchToReading?: () => void;
  feedbackText?: string | null;
}

export function NotesPanel({
  visible,
  items,
  onGoTo,
  onEdit,
  onOpenEditor,
  onDelete,
  onCopyAllNotes,
  onShareAllNotes,
  onClose,
  unsupportedInOriginal = false,
  onSwitchToReading,
  feedbackText,
}: NotesPanelProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();

  const [rendered, setRendered] = useState(visible);
  const [localFeedback, setLocalFeedback] = useState<string | null>(null);
  const [slideAnim] = useState(() => new Animated.Value(0));
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  if (visible && !rendered) {
    setRendered(true);
  }

  const isLandscape = screenWidth > screenHeight;
  const drawerWidth = isLandscape
    ? Math.max(280, Math.min(400, Math.round(screenWidth * 0.48)))
    : Math.max(260, Math.min(360, Math.round(screenWidth * 0.86)));

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (visible) {
      slideAnim.setValue(0);
      Animated.timing(slideAnim, {
        toValue: 1,
        duration: 240,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    } else if (rendered) {
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 190,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) {
          setRendered(false);
          setLocalFeedback(null);
        }
      });
    }
  }, [visible, rendered, slideAnim]);

  const handleCopyAll = () => {
    onCopyAllNotes();
    if (feedbackText === undefined) {
      setLocalFeedback('Highlights copied as Markdown');
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = setTimeout(() => setLocalFeedback(null), 1900);
    }
  };

  const activeFeedback = feedbackText !== undefined ? feedbackText : localFeedback;

  const hiddenOffset = I18nManager.isRTL ? -drawerWidth : drawerWidth;
  const translateX = slideAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [hiddenOffset, 0],
  });

  return (
    <Modal
      visible={rendered}
      transparent
      animationType="none"
      onRequestClose={onClose}
    >
      <Animated.View
        style={[styles.backdrop, { backgroundColor: theme.scrim, opacity: slideAnim }]}
      >
        <TouchableOpacity
          style={styles.scrim}
          activeOpacity={1}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close highlights panel"
        />

        <Animated.View
          accessibilityViewIsModal={true}
          style={[
            styles.drawer,
            {
              width: drawerWidth,
              backgroundColor: theme.panel,
              borderColor: theme.border,
              paddingTop: Math.max(14, insets.top),
              paddingBottom: Math.max(14, insets.bottom),
              paddingEnd: insets.right,
              transform: [{ translateX }],
            },
          ]}
        >
          <View style={[styles.header, { borderBottomColor: theme.border }]}>
            <Text style={[styles.headerTitle, { color: theme.text }]}>
              Notes ({items.length})
            </Text>
            <View style={styles.headerActions}>
              {items.length > 0 && onShareAllNotes ? (
                <TouchableOpacity
                  style={styles.copyAllBtn}
                  onPress={onShareAllNotes}
                  accessibilityRole="button"
                  accessibilityLabel="Share all highlights"
                >
                  <Feather name="share-2" size={16} color={theme.text} />
                </TouchableOpacity>
              ) : null}
              {items.length > 0 ? (
                <TouchableOpacity
                  style={styles.copyAllBtn}
                  onPress={handleCopyAll}
                  accessibilityRole="button"
                  accessibilityLabel="Copy all highlights and comments"
                >
                  <Feather
                    name={activeFeedback ? 'check' : 'copy'}
                    size={16}
                    color={theme.accent}
                  />
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity
                onPress={onClose}
                style={styles.closeBtn}
                accessibilityRole="button"
                accessibilityLabel="Close notes panel"
              >
                <Feather name="x" size={19} color={theme.muted} />
              </TouchableOpacity>
            </View>
          </View>

          {activeFeedback ? (
            <View
              accessibilityLiveRegion="polite"
              style={[
                styles.feedbackBar,
                { backgroundColor: theme.accentSoft, borderBottomColor: theme.border },
              ]}
            >
              <Feather name="check-circle" size={14} color={theme.accent} />
              <Text style={[styles.feedbackText, { color: theme.text }]}>
                {activeFeedback}
              </Text>
            </View>
          ) : null}

          {unsupportedInOriginal ? (
            <View
              style={[
                styles.noticeBox,
                { backgroundColor: theme.callout, borderBottomColor: theme.border },
              ]}
            >
              <View style={styles.noticeRow}>
                <Feather name="info" size={15} color={theme.accent} />
                <Text style={[styles.noticeText, { color: theme.text }]}>
                  Original layout hides inline highlights. Reading view displays highlights and lets you add new ones.
                </Text>
              </View>
              {onSwitchToReading ? (
                <TouchableOpacity
                  style={[styles.switchBtn, { backgroundColor: theme.accent }]}
                  onPress={() => {
                    onSwitchToReading();
                    onClose();
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Switch to Reading view"
                >
                  <Text style={[styles.switchBtnText, { color: theme.onAccent }]}>
                    Switch to Reading
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}

          {items.length === 0 ? (
            <View style={styles.empty}>
              <Feather name="edit-3" size={28} color={theme.muted} />
              <Text style={[styles.emptyTitle, { color: theme.text }]}>
                No highlights yet
              </Text>
              <Text style={[styles.emptySub, { color: theme.muted }]}>
                {unsupportedInOriginal
                  ? 'Switch to Reading view and select text to highlight or add a comment.'
                  : 'Select text in the note to highlight or add a comment.'}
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
                const quoteDir = detectTextDirection(highlight.exact);

                return (
                  <View
                    style={[styles.card, { borderBottomColor: theme.border }]}
                  >
                    <TouchableOpacity
                      style={[
                        styles.quoteBox,
                        {
                          backgroundColor: bgTint,
                          borderStartColor: barColor,
                        },
                      ]}
                      disabled={!found}
                      onPress={() => {
                        if (unsupportedInOriginal) onSwitchToReading?.();
                        onGoTo(highlight.id);
                        onClose();
                      }}
                      activeOpacity={0.75}
                      accessibilityRole="button"
                      accessibilityLabel={`Jump to highlight: ${highlight.exact}`}
                    >
                      <Text
                        style={[
                          styles.quoteText,
                          {
                            color: theme.text,
                            textAlign: quoteDir === 'rtl' ? 'right' : 'left',
                            writingDirection: quoteDir,
                          },
                        ]}
                      >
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
                            if (unsupportedInOriginal) onSwitchToReading?.();
                            onGoTo(highlight.id);
                            onClose();
                          }}
                          accessibilityRole="button"
                        >
                          <Text style={[styles.cardBtnText, { color: theme.accent }]}>
                            {unsupportedInOriginal ? 'Go to (Reading)' : 'Go to'}
                          </Text>
                        </TouchableOpacity>
                      ) : null}
                      <TouchableOpacity
                        style={styles.cardBtn}
                        onPress={() => onEdit(highlight)}
                        accessibilityRole="button"
                      >
                        <Text style={[styles.cardBtnText, { color: theme.muted }]}>
                          Edit
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.cardBtn}
                        onPress={() => onOpenEditor(highlight)}
                        accessibilityRole="button"
                      >
                        <Text style={[styles.cardBtnText, { color: theme.muted }]}>
                          Open
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.cardBtn}
                        onPress={() => onDelete(highlight.id)}
                        accessibilityRole="button"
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
  },
  scrim: {
    flex: 1,
  },
  drawer: {
    height: '100%',
    borderStartWidth: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingStart: 16,
    paddingEnd: 8,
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
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeBtn: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  feedbackBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  feedbackText: {
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
  },
  noticeBox: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  noticeRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  noticeText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 18,
  },
  switchBtn: {
    alignSelf: 'flex-start',
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  switchBtnText: {
    fontSize: 13,
    fontWeight: '700',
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
    borderStartWidth: 3,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  quoteText: {
    fontSize: 14,
    lineHeight: 20,
  },
  notFound: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 6,
  },
  cardActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
  },
  cardBtn: {
    minHeight: 44,
    paddingHorizontal: 8,
    justifyContent: 'center',
  },
  cardBtnText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
});
