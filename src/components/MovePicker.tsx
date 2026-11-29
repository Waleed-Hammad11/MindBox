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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { Folder } from '../data/types';
import { getDB } from '../state/db-provider';

interface MovePickerProps {
  visible: boolean;
  excludeIds: string[];
  onSelect: (folderId: string | null) => void;
  onCancel: () => void;
}

interface FolderNode {
  folder: Folder;
  depth: number;
  disabled: boolean;
}

export function MovePicker({ visible, excludeIds, onSelect, onCancel }: MovePickerProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [nodes, setNodes] = useState<FolderNode[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!visible) return;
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
        <View
          style={[
            styles.sheet,
            { backgroundColor: theme.surface, paddingBottom: insets.bottom },
          ]}
        >
          <Text style={[styles.title, { color: theme.text }]}>Move to...</Text>

          <TouchableOpacity
            style={[styles.item, { borderBottomColor: theme.border }]}
            onPress={() => onSelect(null)}
          >
            <Text style={styles.homeIcon}>🏠</Text>
            <Text style={[styles.itemText, { color: theme.h2 }]}>Top level (Home)</Text>
          </TouchableOpacity>

          {loading ? (
            <ActivityIndicator style={styles.loader} color={theme.h2} />
          ) : (
            <FlatList
              data={nodes}
              keyExtractor={(item) => item.folder.id}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={[
                    styles.item,
                    {
                      paddingLeft: 16 + item.depth * 20,
                      borderBottomColor: theme.border,
                    },
                  ]}
                  onPress={() => !item.disabled && onSelect(item.folder.id)}
                  disabled={item.disabled}
                  activeOpacity={item.disabled ? 1 : 0.7}
                >
                  <Text style={[styles.folderIcon, item.disabled && styles.disabledText]}>
                    📁
                  </Text>
                  <Text
                    style={[
                      styles.itemText,
                      { color: item.disabled ? theme.muted : theme.text },
                      item.disabled && styles.disabledText,
                    ]}
                    numberOfLines={1}
                  >
                    {item.folder.name}
                  </Text>
                </TouchableOpacity>
              )}
            />
          )}

          <TouchableOpacity
            style={[styles.cancelButton, { borderTopColor: theme.border }]}
            onPress={onCancel}
          >
            <Text style={[styles.cancelText, { color: theme.h2 }]}>Cancel</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '70%',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    padding: 16,
    textAlign: 'center',
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    paddingLeft: 16,
    borderBottomWidth: 1,
    minHeight: 48,
  },
  homeIcon: {
    fontSize: 18,
    marginRight: 10,
  },
  folderIcon: {
    fontSize: 18,
    marginRight: 10,
  },
  itemText: {
    fontSize: 15,
    flex: 1,
  },
  disabledText: {
    opacity: 0.4,
  },
  loader: {
    padding: 30,
  },
  cancelButton: {
    padding: 16,
    borderTopWidth: 1,
    minHeight: 48,
    alignItems: 'center',
  },
  cancelText: {
    fontSize: 16,
    fontWeight: '600',
  },
});
