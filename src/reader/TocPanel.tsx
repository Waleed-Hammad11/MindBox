import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Modal,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  useWindowDimensions,
  StyleSheet,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { buildTocTree, type TocTreeNode } from '../domain/markdown';
import type { TocHeading } from './bridge';

interface TocPanelProps {
  visible: boolean;
  headings: TocHeading[];
  activeHeadingId: string | null;
  onSelectHeading: (headingId: string) => void;
  onCopySection: (headingId: string) => void;
  onClose: () => void;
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
}: TocPanelProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();

  const [maxDepth, setMaxDepth] = useState<1 | 2 | 3>(3);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [drawerWidth, setDrawerWidth] = useState(310);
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

  const tree = useMemo(() => buildTocTree(headings), [headings]);
  const parentIds = useMemo(() => collectParentIds(tree), [tree]);

  const effectiveActiveId = useMemo(
    () => findVisibleActiveId(tree, activeHeadingId, maxDepth, collapsed),
    [tree, activeHeadingId, maxDepth, collapsed],
  );

  const clampedWidth = Math.max(
    180,
    Math.min(Math.min(640, screenWidth - 28), drawerWidth),
  );

  const translateX = slideAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [-clampedWidth, 0],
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

  const renderNodes = (nodes: TocTreeNode[]) => {
    return nodes.map((node) => {
      const { heading, children } = node;
      if (heading.level > maxDepth) return null;

      const visibleChildren = children.filter(
        (c) => c.heading.level <= maxDepth,
      );
      const hasChildren = visibleChildren.length > 0;
      const isCollapsed = Boolean(collapsed[heading.id]);
      const isActive = heading.id === effectiveActiveId;

      return (
        <View key={heading.id}>
          <View
            style={[
              styles.row,
              {
                paddingLeft: 10 + (heading.level - 1) * 14,
                backgroundColor: isActive ? theme.callout : 'transparent',
                borderLeftColor: isActive ? theme.h2 : 'transparent',
              },
            ]}
          >
            {hasChildren ? (
              <TouchableOpacity
                style={styles.chevronBtn}
                onPress={() => toggleNode(heading.id)}
                accessibilityLabel={isCollapsed ? 'Expand section' : 'Collapse section'}
              >
                <Feather
                  name={isCollapsed ? 'chevron-right' : 'chevron-down'}
                  size={15}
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
              onPress={() => onCopySection(heading.id)}
              accessibilityLabel={`Copy section ${heading.text}`}
            >
              <Feather name="copy" size={14} color={theme.muted} />
            </TouchableOpacity>
          </View>

          {hasChildren && !isCollapsed ? renderNodes(visibleChildren) : null}
        </View>
      );
    });
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={onClose}
    >
      <Animated.View style={[styles.backdrop, { opacity: slideAnim }]}>
        <Animated.View
          style={[
            styles.drawer,
            {
              width: clampedWidth,
              backgroundColor: theme.panel,
              borderColor: theme.border,
              paddingTop: Math.max(14, insets.top),
              paddingBottom: Math.max(14, insets.bottom),
              transform: [{ translateX }],
            },
          ]}
        >
          <View style={[styles.header, { borderBottomColor: theme.border }]}>
            <Text style={[styles.headerTitle, { color: theme.text }]}>Index</Text>
            <View style={styles.headerActions}>
              <TouchableOpacity
                style={styles.smallBtn}
                onPress={() => setDrawerWidth((w) => Math.max(220, w - 50))}
                accessibilityLabel="Narrow index"
              >
                <Feather name="minimize-2" size={15} color={theme.muted} />
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.smallBtn}
                onPress={() => setDrawerWidth((w) => Math.min(560, w + 50))}
                onLongPress={() => setDrawerWidth(310)}
                accessibilityLabel="Widen index"
              >
                <Feather name="maximize-2" size={15} color={theme.muted} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={onClose}
                style={styles.closeBtn}
                accessibilityLabel="Close index"
              >
                <Feather name="x" size={19} color={theme.muted} />
              </TouchableOpacity>
            </View>
          </View>

          {/* Controls row: Depth 1/2/3 + Collapse/Expand all */}
          <View style={[styles.controlsRow, { borderBottomColor: theme.border }]}>
            <View style={styles.depthGroup}>
              <Text style={[styles.depthLabel, { color: theme.muted }]}>
                Depth
              </Text>
              {([1, 2, 3] as const).map((d) => (
                <TouchableOpacity
                  key={d}
                  style={[
                    styles.depthPill,
                    {
                      backgroundColor:
                        maxDepth === d ? theme.h2 : theme.panel2,
                    },
                  ]}
                  onPress={() => setMaxDepth(d)}
                >
                  <Text
                    style={[
                      styles.depthText,
                      { color: maxDepth === d ? '#fff' : theme.text },
                    ]}
                  >
                    {d}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <View style={styles.expandGroup}>
              <TouchableOpacity
                style={[styles.miniBtn, { backgroundColor: theme.panel2 }]}
                onPress={collapseAll}
                accessibilityLabel="Collapse all"
              >
                <Feather name="minus-square" size={14} color={theme.text} />
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.miniBtn, { backgroundColor: theme.panel2 }]}
                onPress={expandAll}
                accessibilityLabel="Expand all"
              >
                <Feather name="plus-square" size={14} color={theme.text} />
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
            <ScrollView contentContainerStyle={styles.list}>
              {renderNodes(tree)}
            </ScrollView>
          )}
        </Animated.View>

        <TouchableOpacity
          style={styles.scrim}
          activeOpacity={1}
          onPress={onClose}
        />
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
  drawer: {
    height: '100%',
    borderRightWidth: 1,
  },
  scrim: {
    flex: 1,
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
  smallBtn: {
    minWidth: 36,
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
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  depthGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  depthLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginRight: 2,
  },
  depthPill: {
    minWidth: 28,
    height: 26,
    borderRadius: 6,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 6,
  },
  depthText: {
    fontSize: 12,
    fontWeight: '700',
  },
  expandGroup: {
    flexDirection: 'row',
    gap: 6,
  },
  miniBtn: {
    width: 30,
    height: 28,
    borderRadius: 6,
    justifyContent: 'center',
    alignItems: 'center',
  },
  list: {
    paddingVertical: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: 6,
    minHeight: 42,
    borderLeftWidth: 3,
  },
  chevronBtn: {
    width: 28,
    height: 36,
    justifyContent: 'center',
    alignItems: 'center',
  },
  chevronSpacer: {
    width: 18,
  },
  labelBtn: {
    flex: 1,
    paddingVertical: 8,
    paddingRight: 4,
  },
  itemText: {
    fontSize: 14,
    lineHeight: 19,
  },
  copyBtn: {
    minWidth: 36,
    minHeight: 38,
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
