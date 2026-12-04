import React, { useState } from 'react';
import {
  TouchableOpacity,
  View,
  Text,
  Modal,
  ScrollView,
  useWindowDimensions,
  StyleSheet,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { IconBadge } from './IconBadge';
import { AnimatedPressable } from './AnimatedPressable';

interface FABProps {
  onNewFolder: () => void;
  onNewMarkdownNote: () => void;
  onNewHtmlNote: () => void;
  onImportFile?: () => void;
}

export function FAB({
  onNewFolder,
  onNewMarkdownNote,
  onNewHtmlNote,
  onImportFile,
}: FABProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [menuOpen, setMenuOpen] = useState(false);

  const handleOption = (action: () => void) => {
    setMenuOpen(false);
    action();
  };

  return (
    <>
      <View
        pointerEvents="box-none"
        style={[
          styles.fabWrapper,
          { bottom: 24 + insets.bottom, end: 20 + insets.right },
        ]}
      >
        <AnimatedPressable
          style={[styles.fab, { backgroundColor: theme.accent }]}
          onPress={() => setMenuOpen(true)}
          scaleTo={0.92}
          accessibilityRole="button"
          accessibilityLabel="Create new folder or note"
        >
          <Feather name="plus" size={26} color={theme.onAccent} />
        </AnimatedPressable>
      </View>

      <Modal
        visible={menuOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setMenuOpen(false)}
      >
        <View style={[styles.overlay, { backgroundColor: theme.scrim }]}>
          <TouchableOpacity
            style={styles.scrim}
            activeOpacity={1}
            onPress={() => setMenuOpen(false)}
            accessibilityRole="button"
            accessibilityLabel="Close create menu"
          />
          <View
            accessibilityViewIsModal={true}
            style={[
              styles.sheet,
              {
                maxHeight: Math.round(height * 0.85),
                backgroundColor: theme.surface,
                borderColor: theme.border,
                paddingBottom: Math.max(16, insets.bottom),
                paddingLeft: Math.max(16, insets.left),
                paddingRight: Math.max(16, insets.right),
              },
            ]}
          >
            <View style={styles.handleRow}>
              <View style={[styles.handle, { backgroundColor: theme.border }]} />
            </View>

            <ScrollView showsVerticalScrollIndicator={false} bounces={false}>
              <TouchableOpacity
                style={styles.menuItem}
                onPress={() => handleOption(onNewMarkdownNote)}
                activeOpacity={0.7}
                accessibilityRole="button"
              >
                <IconBadge
                  name="file-text"
                  color={theme.h2}
                  backgroundColor={theme.mdIconBg}
                />
                <Text style={[styles.menuText, { color: theme.text }]}>
                  New note
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.menuItem}
                onPress={() => handleOption(onNewHtmlNote)}
                activeOpacity={0.7}
                accessibilityRole="button"
              >
                <IconBadge
                  name="code"
                  color={theme.h4}
                  backgroundColor={theme.htmlIconBg}
                />
                <Text style={[styles.menuText, { color: theme.text }]}>
                  New HTML note
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.menuItem}
                onPress={() => handleOption(onNewFolder)}
                activeOpacity={0.7}
                accessibilityRole="button"
              >
                <IconBadge
                  name="folder"
                  color={theme.h3}
                  backgroundColor={theme.accentSoft}
                />
                <Text style={[styles.menuText, { color: theme.text }]}>
                  New folder
                </Text>
              </TouchableOpacity>

              {onImportFile ? (
                <TouchableOpacity
                  style={styles.menuItem}
                  onPress={() => handleOption(onImportFile)}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                >
                  <IconBadge
                    name="download"
                    color={theme.h1}
                    backgroundColor={theme.callout}
                  />
                  <View style={styles.menuLabelWrap}>
                    <Text style={[styles.menuText, { color: theme.text }]}>
                      Import Files
                    </Text>
                    <Text style={[styles.menuSub, { color: theme.muted }]}>
                      PDF, Markdown, HTML, Images, Word, PPT, Excel
                    </Text>
                  </View>
                </TouchableOpacity>
              ) : null}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  fabWrapper: {
    position: 'absolute',
    zIndex: 20,
  },
  fab: {
    width: 56,
    height: 56,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 6,
  },
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  scrim: {
    flex: 1,
  },
  sheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
    paddingTop: 4,
  },
  handleRow: {
    alignItems: 'center',
    paddingTop: 8,
    paddingBottom: 10,
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 6,
    minHeight: 54,
    gap: 14,
  },
  menuText: {
    fontSize: 16,
    fontWeight: '500',
  },
  menuLabelWrap: {
    flex: 1,
  },
  menuSub: {
    fontSize: 12,
    marginTop: 1,
  },
});
