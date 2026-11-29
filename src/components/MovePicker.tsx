import React, { useEffect, useState } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { Folder } from '../data/types';
import { getDB } from '../state/db-provider';

interface MovePickerProps {
  visible: boolean;
  itemTitle?: string;
  titleOverride?: string;
  confirmLabel?: string;
  excludeIds: string[];
  onSelect: (folderId: string | null) => void;
  onCancel: () => void;
}

interface FolderNode {
  folder: Folder;
  depth: number;
  disabled: boolean;
}

export function MovePicker({
  visible,
  itemTitle,
  titleOverride,
  confirmLabel = 'Move here',
  excludeIds,
  onSelect,
  onCancel,
}: MovePickerProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [nodes, setNodes] = useState<FolderNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setSelectedId(null);
    let cancelled = false;

    async function loadFolders() {
      setLoading(true);
      const db = getDB();
      const allFolders = await db.getAllFolders();

      const disabledSet = new Set(excludeIds);
      for (const id of excludeIds) {
        const subIds = await db.getSubfolderIds(id);
        subIds.forEach((sid) => disabledSet.add(sid));
      }

      const tree: FolderNode[] = [];
      const buildTree = (parentId: string | null, depth: number) => {
        const children = allFolders.filter((f) => f.parentId === parentId);
        for (const child of children) {
          tree.push({
            folder: child,
            depth,
            disabled: disabledSet.has(child.id),
          });
          buildTree(child.id, depth + 1);
        }
      };
      buildTree(null, 0);

      if (!cancelled) {
        setNodes(tree);
        setLoading(false);
      }
    }

    void loadFolders();
    return () => {
      cancelled = true;
    };
  }, [visible, excludeIds]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onCancel}>
      <View style={styles.overlay}>
        <TouchableOpacity style={styles.scrim} activeOpacity={1} onPress={onCancel} />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              paddingBottom: Math.max(16, insets.bottom),
            },
          ]}
        >
          <View style={styles.handleRow}>
            <View style={[styles.handle, { backgroundColor: theme.border }]} />
          </View>

          <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
            {titleOverride
              ? titleOverride
              : itemTitle
                ? `Move "${itemTitle}" to...`
                : 'Move to...'}
          </Text>

          <TouchableOpacity
            style={[
              styles.item,
              {
                borderBottomColor: theme.border,
                backgroundColor:
                  selectedId === null ? theme.panel2 : 'transparent',
              },
            ]}
            onPress={() => setSelectedId(null)}
            activeOpacity={0.7}
          >
            <Feather
              name="folder"
              size={18}
              color={theme.h4}
              style={styles.rowIcon}
            />
            <Text style={[styles.itemText, { color: theme.text }]}>
              Home (top level)
            </Text>
            {selectedId === null ? (
              <Feather name="check-square" size={18} color={theme.h2} />
            ) : null}
          </TouchableOpacity>

          {loading ? (
            <ActivityIndicator style={styles.loader} color={theme.h2} />
          ) : (
            <FlatList
              data={nodes}
              keyExtractor={(item) => item.folder.id}
              renderItem={({ item }) => {
                const isSelected = selectedId === item.folder.id;
                return (
                  <TouchableOpacity
                    style={[
                      styles.item,
                      {
                        paddingLeft: 18 + item.depth * 20,
                        borderBottomColor: theme.border,
                        backgroundColor: isSelected ? theme.panel2 : 'transparent',
                      },
                    ]}
                    onPress={() => !item.disabled && setSelectedId(item.folder.id)}
                    disabled={item.disabled}
                    activeOpacity={item.disabled ? 1 : 0.7}
                  >
                    <Feather
                      name="folder"
                      size={18}
                      color={item.disabled ? theme.muted : theme.h4}
                      style={[styles.rowIcon, item.disabled && styles.disabled]}
                    />
                    <Text
                      style={[
                        styles.itemText,
                        { color: item.disabled ? theme.muted : theme.text },
                        item.disabled && styles.disabled,
                      ]}
                      numberOfLines={1}
                    >
                      {item.folder.name}
                    </Text>
                    {isSelected ? (
                      <Feather name="check-square" size={18} color={theme.h2} />
                    ) : null}
                  </TouchableOpacity>
                );
              }}
            />
          )}

          <View style={styles.footer}>
            <TouchableOpacity
              style={[styles.footerBtn, { backgroundColor: theme.panel2 }]}
              onPress={onCancel}
              activeOpacity={0.75}
            >
              <Text style={[styles.footerBtnText, { color: theme.text }]}>
                Cancel
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.footerBtn, { backgroundColor: theme.h2 }]}
              onPress={() => onSelect(selectedId)}
              activeOpacity={0.8}
            >
              <Text style={[styles.footerBtnText, { color: '#fff' }]}>
                {confirmLabel}
              </Text>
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
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  scrim: {
    flex: 1,
  },
  sheet: {
    maxHeight: '72%',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
  },
  handleRow: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 6,
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    paddingHorizontal: 18,
    paddingBottom: 12,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 48,
  },
  rowIcon: {
    marginRight: 12,
  },
  itemText: {
    fontSize: 15,
    flex: 1,
  },
  disabled: {
    opacity: 0.4,
  },
  loader: {
    padding: 30,
  },
  footer: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 14,
  },
  footerBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  footerBtnText: {
    fontSize: 15,
    fontWeight: '600',
  },
});
