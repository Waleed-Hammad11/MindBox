import React, { useState } from 'react';
import { TouchableOpacity, View, Text, Modal, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';

interface FABProps {
  onNewFolder: () => void;
  onNewMarkdownNote: () => void;
  onNewHtmlNote: () => void;
}

export function FAB({ onNewFolder, onNewMarkdownNote, onNewHtmlNote }: FABProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [menuOpen, setMenuOpen] = useState(false);

  const handleOption = (action: () => void) => {
    setMenuOpen(false);
    action();
  };

  return (
    <>
      <TouchableOpacity
        style={[
          styles.fab,
          { backgroundColor: theme.h2, bottom: 24 + insets.bottom },
        ]}
        onPress={() => setMenuOpen(true)}
        activeOpacity={0.8}
        accessibilityLabel="Create new folder or note"
      >
        <Text style={styles.fabText}>+</Text>
      </TouchableOpacity>

      <Modal
        visible={menuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuOpen(false)}
      >
        <TouchableOpacity
          style={[styles.overlay, { paddingBottom: 96 + insets.bottom }]}
          activeOpacity={1}
          onPress={() => setMenuOpen(false)}
        >
          <View style={[styles.menu, { backgroundColor: theme.surface }]}>
            <TouchableOpacity
              style={styles.menuItem}
              onPress={() => handleOption(onNewFolder)}
            >
              <Text style={styles.menuIcon}>📁</Text>
              <Text style={[styles.menuText, { color: theme.text }]}>New Folder</Text>
            </TouchableOpacity>
            <View style={[styles.divider, { backgroundColor: theme.border }]} />
            <TouchableOpacity
              style={styles.menuItem}
              onPress={() => handleOption(onNewMarkdownNote)}
            >
              <Text style={styles.menuIcon}>📝</Text>
              <Text style={[styles.menuText, { color: theme.text }]}>
                New Markdown Note
              </Text>
            </TouchableOpacity>
            <View style={[styles.divider, { backgroundColor: theme.border }]} />
            <TouchableOpacity
              style={styles.menuItem}
              onPress={() => handleOption(onNewHtmlNote)}
            >
              <Text style={styles.menuIcon}>🌐</Text>
              <Text style={[styles.menuText, { color: theme.text }]}>New HTML Note</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: 24,
    width: 56,
    height: 56,
    borderRadius: 28,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
  },
  fabText: {
    fontSize: 28,
    color: '#fff',
    fontWeight: '300',
    marginTop: -2,
  },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'flex-end',
    padding: 20,
  },
  menu: {
    borderRadius: 12,
    overflow: 'hidden',
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    minHeight: 52,
  },
  menuIcon: {
    fontSize: 20,
    marginRight: 12,
  },
  menuText: {
    fontSize: 16,
  },
  divider: {
    height: 1,
    marginHorizontal: 16,
  },
});
