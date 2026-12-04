import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  FlatList,
  I18nManager,
  Modal,
  View,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  StyleSheet,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { buildTocTree, type TocTreeNode } from '../domain/markdown';
import type { TocHeading } from './bridge';

export interface FlatTocRow {
  heading: TocHeading;
  hasChildren: boolean;
  isCollapsed: boolean;
}

interface TocPanelProps {
  visible: boolean;
  headings: TocHeading[];
  activeHeadingId: string | null;
  onSelectHeading: (headingId: string) => void;
  onCopySection: (headingId: string) => void;
  onClose: () => void;
  unsupportedModeReason?: string | null;
  feedbackText?: string | null;
}

export function flattenVisibleTocNodes(
  nodes: TocTreeNode[],
  maxDepth: 1 | 2 | 3,
  collapsed: Record<string, boolean>,
): FlatTocRow[] {
  const rows: FlatTocRow[] = [];

  const walk = (list: TocTreeNode[]) => {
    for (const node of list) {
      if (node.heading.level > maxDepth) continue;
      const visibleChildren = node.children.filter(
        (child) => child.heading.level <= maxDepth,
      );
      const hasChildren = visibleChildren.length > 0;
      const isCollapsed = Boolean(collapsed[node.heading.id]);
      rows.push({
        heading: node.heading,
        hasChildren,
        isCollapsed,
      });
      if (hasChildren && !isCollapsed) {
        walk(visibleChildren);
      }
    }
  };

  walk(nodes);
  return rows;
}

function findVisibleActiveId(
  nodes: TocTreeNode[],
  activeId: string | null,
  maxDepth: 1 | 2 | 3,
  collapsed: Record<string, boolean>,
): string | null {
  if (!activeId) return null;

  const walk = (
    list: TocTreeNode[],
    nearestVisibleAncestor: string | null,
  ): string | null => {
    for (const node of list) {
      const visibleSelf = node.heading.level <= maxDepth;
      const currentVisible = visibleSelf ? node.heading.id : nearestVisibleAncestor;
      if (node.heading.id === activeId) {
        return currentVisible;
      }
      const nextAncestor =
        visibleSelf && collapsed[node.heading.id]
          ? node.heading.id
          : currentVisible;
      const found = walk(node.children, nextAncestor);
      if (found) return found;
    }
    return null;
  };

  return walk(nodes, null);
}

function collectParentIds(nodes: TocTreeNode[]): string[] {
  const ids: string[] = [];
  const walk = (list: TocTreeNode[]) => {
    for (const n of list) {
      if (n.children.length > 0) {
        ids.push(n.heading.id);
        walk(n.children);
      }
    }
  };
  walk(nodes);
  return ids;
}

export function TocPanel({
  visible,
  headings,
  activeHeadingId,
  onSelectHeading,
  onCopySection,
  onClose,
  unsupportedModeReason,
  feedbackText,
}: TocPanelProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();

  const [rendered, setRendered] = useState(visible);
  if (visible && !rendered) {
    setRendered(true);
  }
  const [maxDepth, setMaxDepth] = useState<1 | 2 | 3>(3);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [localFeedback, setLocalFeedback] = useState<string | null>(null);

  const [slideAnim] = useState(() => new Animated.Value(0));
  const flatListRef = useRef<FlatList<FlatTocRow> | null>(null);
  const renderedRef = useRef(visible);
  const didScrollOnOpenRef = useRef(false);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isRtl = I18nManager.isRTL;

  const isLandscape = screenWidth > screenHeight;
  const drawerWidth = isLandscape
    ? Math.max(280, Math.min(400, Math.round(screenWidth * 0.48)))
    : Math.max(250, Math.min(360, Math.round(screenWidth * 0.84)));

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
      if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (visible) {
      didScrollOnOpenRef.current = false;
      renderedRef.current = true;
      slideAnim.setValue(0);
      Animated.timing(slideAnim, {
        toValue: 1,
        duration: 240,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    } else {
      if (scrollTimerRef.current) {
        clearTimeout(scrollTimerRef.current);
        scrollTimerRef.current = null;
      }
      if (renderedRef.current) {
        Animated.timing(slideAnim, {
          toValue: 0,
          duration: 190,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }).start(({ finished }) => {
          if (finished) {
            renderedRef.current = false;
            setRendered(false);
            setLocalFeedback(null);
            setCopiedId(null);
          }
        });
      }
    }
  }, [visible, slideAnim]);

  const tree = useMemo(() => buildTocTree(headings), [headings]);
  const parentIds = useMemo(() => collectParentIds(tree), [tree]);

  const effectiveActiveId = useMemo(
    () => findVisibleActiveId(tree, activeHeadingId, maxDepth, collapsed),
    [tree, activeHeadingId, maxDepth, collapsed],
  );

  const flatRows = useMemo(
    () => flattenVisibleTocNodes(tree, maxDepth, collapsed),
    [tree, maxDepth, collapsed],
  );

  useEffect(() => {
    if (!visible || !rendered || didScrollOnOpenRef.current || !effectiveActiveId) {
      return;
    }
    const activeIndex = flatRows.findIndex(
      (row) => row.heading.id === effectiveActiveId,
    );
    if (activeIndex < 0) {
      didScrollOnOpenRef.current = true;
      return;
    }
    didScrollOnOpenRef.current = true;
    if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
    scrollTimerRef.current = setTimeout(() => {
      scrollTimerRef.current = null;
      flatListRef.current?.scrollToIndex({
        index: activeIndex,
        viewPosition: activeIndex === 0 ? 0 : 0.3,
        animated: false,
      });
    }, 60);
    return () => {
      if (scrollTimerRef.current) {
        clearTimeout(scrollTimerRef.current);
        scrollTimerRef.current = null;
      }
    };
  }, [visible, rendered, effectiveActiveId, flatRows]);

  const translateX = slideAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [isRtl ? drawerWidth : -drawerWidth, 0],
  });

  const getLevelColor = (level: 1 | 2 | 3) => {
    if (level === 1) return theme.h1;
    if (level === 2) return theme.h2;
    return theme.h3;
  };

  const toggleNode = (id: string) => {
    setCollapsed((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const collapseAll = () => {
    const next: Record<string, boolean> = {};
    for (const id of parentIds) next[id] = true;
    setCollapsed(next);
  };

  const expandAll = () => {
    setCollapsed({});
  };

  const handleCopy = (heading: TocHeading) => {
    onCopySection(heading.id);
    setCopiedId(heading.id);
    if (feedbackText === undefined) {
      setLocalFeedback(`Copied "${heading.text}"`);
    }
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = setTimeout(() => {
      setCopiedId(null);
      setLocalFeedback(null);
    }, 1800);
  };

  const activeFeedback = feedbackText !== undefined ? feedbackText : localFeedback;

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
              paddingLeft: isRtl ? 0 : insets.left,
              paddingRight: isRtl ? insets.right : 0,
              transform: [{ translateX }],
            },
          ]}
        >
          <View style={[styles.header, { borderBottomColor: theme.border }]}>
            <View style={styles.titleGroup}>
              <Text style={[styles.headerTitle, { color: theme.text }]}>Index</Text>
              {headings.length > 0 ? (
                <Text style={[styles.headingCount, { color: theme.muted }]}>
                  {headings.length}
                </Text>
              ) : null}
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeBtn}
              accessibilityRole="button"
              accessibilityLabel="Close index"
            >
              <Feather name="x" size={20} color={theme.muted} />
            </TouchableOpacity>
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
              <Text
                style={[styles.feedbackText, { color: theme.text }]}
                numberOfLines={1}
              >
                {activeFeedback}
              </Text>
            </View>
          ) : null}

          {unsupportedModeReason ? (
            <View
              style={[
                styles.reasonBar,
                { backgroundColor: theme.callout, borderBottomColor: theme.border },
              ]}
            >
              <Feather name="info" size={14} color={theme.accent} />
              <Text style={[styles.reasonText, { color: theme.muted }]}>
                {unsupportedModeReason}
              </Text>
            </View>
          ) : null}

          {/* Controls row: Depth 1/2/3 + Collapse/Expand all */}
          <View style={[styles.controlsRow, { borderBottomColor: theme.border }]}>
            <View style={styles.depthGroup} accessibilityRole="tablist">
              <Text style={[styles.depthLabel, { color: theme.muted }]}>
                Depth
              </Text>
              {([1, 2, 3] as const).map((d) => {
                const selected = maxDepth === d;
                return (
                  <TouchableOpacity
                    key={d}
                    accessibilityRole="tab"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`Show headings up to level ${d}`}
                    style={[
                      styles.depthPill,
                      {
                        backgroundColor: selected ? theme.accent : theme.panel2,
                      },
                    ]}
                    onPress={() => setMaxDepth(d)}
                  >
                    <Text
                      style={[
                        styles.depthText,
                        { color: selected ? theme.onAccent : theme.text },
                      ]}
                    >
                      {d}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={styles.expandGroup}>
              <TouchableOpacity
                style={[styles.miniBtn, { backgroundColor: theme.panel2 }]}
                onPress={collapseAll}
                accessibilityRole="button"
                accessibilityLabel="Collapse all sections"
              >
                <Feather name="minus-square" size={16} color={theme.text} />
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.miniBtn, { backgroundColor: theme.panel2 }]}
                onPress={expandAll}
                accessibilityRole="button"
                accessibilityLabel="Expand all sections"
              >
                <Feather name="plus-square" size={16} color={theme.text} />
              </TouchableOpacity>
            </View>
          </View>

          {headings.length === 0 ? (
            <View style={styles.empty}>
              <Text style={[styles.emptyText, { color: theme.muted }]}>
                No headings in this note
              </Text>
            </View>
          ) : (
            <FlatList
              ref={flatListRef}
              data={flatRows}
              keyExtractor={(item, idx) => `${item.heading.id}::${idx}`}
              contentContainerStyle={styles.list}
              initialNumToRender={20}
              maxToRenderPerBatch={20}
              windowSize={9}
              onScrollToIndexFailed={(info) => {
                const offset = info.averageItemLength * info.index;
                flatListRef.current?.scrollToOffset({ offset, animated: false });
                if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
                scrollTimerRef.current = setTimeout(() => {
                  scrollTimerRef.current = null;
                  if (info.index < flatRows.length) {
                    flatListRef.current?.scrollToIndex({
                      index: info.index,
                      viewPosition: 0.3,
                      animated: true,
                    });
                  }
                }, 60);
              }}
              renderItem={({ item }) => {
                const { heading, hasChildren, isCollapsed } = item;
                const isActive = heading.id === effectiveActiveId;
                const isCopied = copiedId === heading.id;

                return (
                  <View
                    style={[
                      styles.row,
                      {
                        paddingStart: 8 + (heading.level - 1) * 14,
                        backgroundColor: isActive ? theme.accentSoft : 'transparent',
                        borderStartColor: isActive ? theme.accent : 'transparent',
                      },
                    ]}
                  >
                    {hasChildren ? (
                      <TouchableOpacity
                        style={styles.chevronBtn}
                        onPress={() => toggleNode(heading.id)}
                        accessibilityRole="button"
                        accessibilityState={{ expanded: !isCollapsed }}
                        accessibilityLabel={
                          isCollapsed
                            ? `Expand ${heading.text}`
                            : `Collapse ${heading.text}`
                        }
                      >
                        <Feather
                          name={
                            isCollapsed
                              ? isRtl
                                ? 'chevron-left'
                                : 'chevron-right'
                              : 'chevron-down'
                          }
                          size={16}
                          color={theme.muted}
                        />
                      </TouchableOpacity>
                    ) : (
                      <View style={styles.chevronSpacer} />
                    )}

                    <TouchableOpacity
                      style={styles.labelBtn}
                      onPress={() => {
                        onSelectHeading(heading.id);
                        onClose();
                      }}
                      activeOpacity={0.7}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isActive }}
                      accessibilityLabel={heading.text}
                    >
                      <Text
                        style={[
                          styles.itemText,
                          {
                            color: isActive ? theme.text : getLevelColor(heading.level),
                            fontWeight: heading.level === 1 || isActive ? '700' : '500',
                          },
                        ]}
                        numberOfLines={2}
                      >
                        {heading.text}
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.copyBtn}
                      onPress={() => handleCopy(heading)}
                      accessibilityRole="button"
                      accessibilityLabel={`Copy section ${heading.text}`}
                    >
                      <Feather
                        name={isCopied ? 'check' : 'copy'}
                        size={15}
                        color={isCopied ? theme.accent : theme.muted}
                      />
                    </TouchableOpacity>
                  </View>
                );
              }}
            />
          )}
        </Animated.View>

        <TouchableOpacity
          style={styles.scrim}
          activeOpacity={1}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close index"
        />
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    flexDirection: 'row',
  },
  drawer: {
    height: '100%',
    borderEndWidth: 1,
  },
  scrim: {
    flex: 1,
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
  titleGroup: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  headingCount: {
    fontSize: 13,
    fontWeight: '600',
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
  reasonBar: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  reasonText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 17,
  },
  controlsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  depthGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  depthLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    marginEnd: 4,
  },
  depthPill: {
    minWidth: 40,
    minHeight: 44,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  depthText: {
    fontSize: 13,
    fontWeight: '700',
  },
  expandGroup: {
    flexDirection: 'row',
    gap: 6,
  },
  miniBtn: {
    minWidth: 44,
    minHeight: 44,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  list: {
    paddingVertical: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingEnd: 6,
    minHeight: 48,
    borderStartWidth: 3,
  },
  chevronBtn: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  chevronSpacer: {
    width: 16,
  },
  labelBtn: {
    flex: 1,
    minHeight: 44,
    justifyContent: 'center',
    paddingVertical: 8,
    paddingEnd: 4,
  },
  itemText: {
    fontSize: 14,
    lineHeight: 20,
  },
  copyBtn: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  empty: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  emptyText: {
    fontSize: 15,
    textAlign: 'center',
  },
});
