import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  ScrollView,
  StyleSheet,
} from 'react-native';
import { Feather, Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Direction, ThemeMode } from '../data/types';
import { THEME_OPTIONS, useTheme } from '../theme';
import { SegmentedControl } from '../components/SegmentedControl';
import { IconBadge } from '../components/IconBadge';
import { AnimatedPressable } from '../components/AnimatedPressable';
import { ProgressBar } from './ProgressBar';
import type { HtmlViewerMode } from './template';

export type ViewMode = 'rendered' | 'source';

interface ReaderTopBarProps {
  title: string;
  progress: number;
  viewMode: ViewMode;
  onToggleViewMode: (mode: ViewMode) => void;
  isHtmlNote?: boolean;
  htmlMode?: HtmlViewerMode;
  onChangeHtmlMode?: (mode: HtmlViewerMode) => void;
  onBack: () => void;
  onOpenToc: () => void;
  highlightCount: number;
  onOpenNotes: () => void;
  onEdit: () => void;
  onMoveNote: () => void;
  onDeleteNote: () => void;
  fontSize: number;
  onFontSmaller: () => void;
  onFontReset: () => void;
  onFontBigger: () => void;
  direction: Direction;
  onCycleDirection: () => void;
  themeMode: ThemeMode;
  onSelectTheme: (mode: ThemeMode) => void;
  onCopyMarkdown: () => void;
  onExportMarkdown: () => void;
  onExportHtml: () => void;
  onExportPdf: () => void;
}

const DIRECTION_LABELS: Record<Direction, string> = {
  auto: 'Mixed (Auto)',
  rtl: 'RTL',
  ltr: 'LTR',
};

export function ReaderTopBar({
  title,
  progress,
  viewMode,
  onToggleViewMode,
  isHtmlNote = false,
  htmlMode = 'reader',
  onChangeHtmlMode,
  onBack,
  onOpenToc,
  highlightCount,
  onOpenNotes,
  onEdit,
  onMoveNote,
  onDeleteNote,
  fontSize,
  onFontSmaller,
  onFontReset,
  onFontBigger,
  direction,
  onCycleDirection,
  themeMode,
  onSelectTheme,
  onCopyMarkdown,
  onExportMarkdown,
  onExportHtml,
  onExportPdf,
}: ReaderTopBarProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [menuOpen, setMenuOpen] = useState(false);
  const [fontBarOpen, setFontBarOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [themePickerOpen, setThemePickerOpen] = useState(false);

  return (
    <>
      <View
        style={[
          styles.header,
          {
            backgroundColor: theme.panel,
            paddingTop: Math.max(8, insets.top + 4),
          },
        ]}
      >
        <AnimatedPressable
          style={[styles.backBtn]}
          onPress={onBack}
          scaleTo={0.9}
          accessibilityLabel="Back"
        >
          <Ionicons name="chevron-back" size={23} color={theme.text} />
        </AnimatedPressable>

        <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
          {title || 'Reader'}
        </Text>

        <View style={styles.actionsRow}>
          <AnimatedPressable
            style={[
              styles.pillBtn,
              {
                backgroundColor: fontBarOpen ? theme.h2 : theme.panel3,
                borderColor: fontBarOpen ? theme.h2 : theme.border,
              },
            ]}
            onPress={() => setFontBarOpen((v) => !v)}
            scaleTo={0.9}
            accessibilityLabel="Font size"
          >
            <Text
              style={[
                styles.fontGlyph,
                { color: fontBarOpen ? '#fff' : theme.text },
              ]}
            >
              Aa
            </Text>
          </AnimatedPressable>

          <AnimatedPressable
            style={[
              styles.pillBtn,
              { backgroundColor: theme.panel3, borderColor: theme.border },
            ]}
            onPress={onOpenToc}
            scaleTo={0.9}
            accessibilityLabel="Open index"
          >
            <Ionicons name="list-outline" size={19} color={theme.text} />
          </AnimatedPressable>

          <AnimatedPressable
            style={[
              styles.pillBtn,
              { backgroundColor: theme.panel3, borderColor: theme.border },
            ]}
            onPress={onOpenNotes}
            scaleTo={0.9}
            accessibilityLabel="Open highlights panel"
          >
            <View style={styles.hlIconWrap}>
              <MaterialCommunityIcons
                name="marker"
                size={18}
                color={theme.text}
              />
              {highlightCount > 0 ? (
                <View style={[styles.badge, { backgroundColor: theme.h1 }]}>
                  <Text style={styles.badgeText}>{highlightCount}</Text>
                </View>
              ) : null}
            </View>
          </AnimatedPressable>

          <AnimatedPressable
            style={[
              styles.pillBtn,
              { backgroundColor: theme.panel3, borderColor: theme.border },
            ]}
            onPress={() => setMenuOpen(true)}
            scaleTo={0.9}
            accessibilityLabel="More reader options"
          >
            <Ionicons name="ellipsis-vertical" size={18} color={theme.text} />
          </AnimatedPressable>
        </View>
      </View>

      <ProgressBar progress={viewMode === 'rendered' ? progress : 0} />

      {fontBarOpen ? (
        <View
          style={[
            styles.fontBar,
            { backgroundColor: theme.panel, borderBottomColor: theme.border },
          ]}
        >
          <Text style={[styles.fontLabel, { color: theme.muted }]}>
            Font Size (70–220%)
          </Text>
          <View style={styles.fontControls}>
            <TouchableOpacity
              style={[
                styles.fontBtn,
                { backgroundColor: theme.panel2, borderColor: theme.border },
              ]}
              onPress={onFontSmaller}
              accessibilityLabel="Decrease font size"
            >
              <Text style={[styles.fontBtnText, { color: theme.text }]}>
                A−
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.fontBtn,
                { backgroundColor: theme.panel2, borderColor: theme.border },
              ]}
              onPress={onFontReset}
              accessibilityLabel="Reset font size"
            >
              <Text style={[styles.fontBtnText, { color: theme.h2 }]}>
                ↺ {fontSize}%
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.fontBtn,
                { backgroundColor: theme.panel2, borderColor: theme.border },
              ]}
              onPress={onFontBigger}
              accessibilityLabel="Increase font size"
            >
              <Text style={[styles.fontBtnText, { color: theme.text }]}>
                A+
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : null}

      <View
        style={[
          styles.modeBarRow,
          isHtmlNote && viewMode === 'rendered' && onChangeHtmlMode
            ? styles.modeBarWithChip
            : null,
        ]}
      >
        <View style={styles.modeControlWrap}>
          <SegmentedControl<ViewMode>
            value={viewMode}
            onChange={onToggleViewMode}
            options={[
              { value: 'rendered', label: 'Rendered' },
              { value: 'source', label: 'Source' },
            ]}
          />
        </View>
        {isHtmlNote && viewMode === 'rendered' && onChangeHtmlMode ? (
          <TouchableOpacity
            style={[
              styles.htmlModeChip,
              {
                backgroundColor:
                  htmlMode === 'interactive' ? theme.h2 : theme.panel3,
                borderColor:
                  htmlMode === 'interactive' ? theme.h2 : theme.border,
              },
            ]}
            onPress={() =>
              onChangeHtmlMode(
                htmlMode === 'interactive' ? 'reader' : 'interactive',
              )
            }
            activeOpacity={0.78}
            accessibilityLabel="Switch HTML viewer mode"
          >
            <Feather
              name={htmlMode === 'interactive' ? 'globe' : 'book-open'}
              size={14}
              color={htmlMode === 'interactive' ? '#fff' : theme.text}
            />
            <Text
              style={[
                styles.htmlModeText,
                { color: htmlMode === 'interactive' ? '#fff' : theme.text },
              ]}
            >
              {htmlMode === 'interactive' ? 'HTML Viewer' : 'Safe Reader'}
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Overflow popover menu */}
      <Modal
        visible={menuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuOpen(false)}
      >
        <TouchableOpacity
          style={styles.popoverOverlay}
          activeOpacity={1}
          onPress={() => setMenuOpen(false)}
        >
          <View
            style={[
              styles.popoverMenu,
              {
                backgroundColor: theme.popover,
                borderColor: theme.border,
                top: Math.max(54, insets.top + 54),
              },
            ]}
            onStartShouldSetResponder={() => true}
          >
            <TouchableOpacity
              style={styles.menuRow}
              onPress={() => {
                setMenuOpen(false);
                setThemePickerOpen(true);
              }}
            >
              <Feather name="sliders" size={17} color={theme.text} />
              <Text style={[styles.menuText, { color: theme.text }]}>
                Theme: {theme.label}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.menuRow} onPress={onCycleDirection}>
              <Feather name="repeat" size={17} color={theme.text} />
              <Text style={[styles.menuText, { color: theme.text }]}>
                Direction: {DIRECTION_LABELS[direction]}
              </Text>
            </TouchableOpacity>

            <View style={[styles.menuDivider, { backgroundColor: theme.border }]} />

            <TouchableOpacity
              style={styles.menuRow}
              onPress={() => {
                setMenuOpen(false);
                onCopyMarkdown();
              }}
            >
              <Feather name="copy" size={17} color={theme.text} />
              <Text style={[styles.menuText, { color: theme.text }]}>
                Copy as Markdown
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.menuRow}
              onPress={() => {
                setMenuOpen(false);
                setExportOpen(true);
              }}
            >
              <Feather name="share" size={17} color={theme.text} />
              <Text style={[styles.menuText, { color: theme.text }]}>
                Export...
              </Text>
            </TouchableOpacity>

            <View style={[styles.menuDivider, { backgroundColor: theme.border }]} />

            <TouchableOpacity
              style={styles.menuRow}
              onPress={() => {
                setMenuOpen(false);
                onEdit();
              }}
            >
              <Feather name="edit-2" size={17} color={theme.text} />
              <Text style={[styles.menuText, { color: theme.text }]}>Edit</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.menuRow}
              onPress={() => {
                setMenuOpen(false);
                onMoveNote();
              }}
            >
              <Feather name="folder" size={17} color={theme.text} />
              <Text style={[styles.menuText, { color: theme.text }]}>
                Move to folder
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.menuRow}
              onPress={() => {
                setMenuOpen(false);
                onDeleteNote();
              }}
            >
              <Feather name="trash-2" size={17} color={theme.danger} />
              <Text style={[styles.menuText, { color: theme.danger }]}>
                Delete
              </Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* 6-Theme Picker Bottom Sheet */}
      <Modal
        visible={themePickerOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setThemePickerOpen(false)}
      >
        <View style={styles.sheetOverlay}>
          <TouchableOpacity
            style={styles.sheetScrim}
            activeOpacity={1}
            onPress={() => setThemePickerOpen(false)}
          />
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
            <Text style={[styles.sheetTitle, { color: theme.text }]}>
              Choose Theme
            </Text>
            <ScrollView style={styles.themeScroll}>
              {THEME_OPTIONS.map((t) => {
                const active = t.mode === themeMode;
                return (
                  <TouchableOpacity
                    key={t.mode}
                    style={[
                      styles.themeRow,
                      {
                        backgroundColor: active ? theme.panel2 : 'transparent',
                        borderColor: active ? theme.h2 : theme.border,
                      },
                    ]}
                    onPress={() => {
                      onSelectTheme(t.mode);
                      setThemePickerOpen(false);
                    }}
                  >
                    <View
                      style={[
                        styles.themeSwatch,
                        { backgroundColor: t.background, borderColor: t.border },
                      ]}
                    >
                      <Text style={{ color: t.h1, fontWeight: '700', fontSize: 12 }}>
                        Aa
                      </Text>
                    </View>
                    <Text style={[styles.themeName, { color: theme.text }]}>
                      {t.label}
                    </Text>
                    {active ? (
                      <Feather name="check" size={18} color={theme.h2} />
                    ) : null}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Export Sheet */}
      <Modal
        visible={exportOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setExportOpen(false)}
      >
        <View style={styles.sheetOverlay}>
          <TouchableOpacity
            style={styles.sheetScrim}
            activeOpacity={1}
            onPress={() => setExportOpen(false)}
          />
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
            <Text style={[styles.sheetTitle, { color: theme.text }]} numberOfLines={1}>
              Export "{title}"
            </Text>

            <TouchableOpacity
              style={styles.exportRow}
              onPress={() => {
                setExportOpen(false);
                onExportMarkdown();
              }}
            >
              <IconBadge
                name="upload"
                color={theme.h2}
                backgroundColor={theme.mdIconBg}
              />
              <View style={styles.exportInfo}>
                <Text style={[styles.exportLabel, { color: theme.text }]}>
                  Markdown (.md)
                </Text>
                <Text style={[styles.exportSub, { color: theme.muted }]}>
                  Saves file with ==highlights== & footnotes, opens share sheet
                </Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.exportRow}
              onPress={() => {
                setExportOpen(false);
                onCopyMarkdown();
              }}
            >
              <IconBadge
                name="copy"
                color={theme.h3}
                backgroundColor="rgba(143, 195, 122, 0.14)"
              />
              <View style={styles.exportInfo}>
                <Text style={[styles.exportLabel, { color: theme.text }]}>
                  Copy as Markdown
                </Text>
                <Text style={[styles.exportSub, { color: theme.muted }]}>
                  Copies the source text with highlights
                </Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.exportRow}
              onPress={() => {
                setExportOpen(false);
                onExportHtml();
              }}
            >
              <IconBadge
                name="code"
                color={theme.h4}
                backgroundColor={theme.htmlIconBg}
              />
              <View style={styles.exportInfo}>
                <Text style={[styles.exportLabel, { color: theme.text }]}>
                  HTML (.html)
                </Text>
                <Text style={[styles.exportSub, { color: theme.muted }]}>
                  Standalone page with theme, index & hover comments
                </Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.exportRow}
              onPress={() => {
                setExportOpen(false);
                onExportPdf();
              }}
            >
              <IconBadge
                name="file-text"
                color={theme.h1}
                backgroundColor="rgba(229, 99, 111, 0.14)"
              />
              <View style={styles.exportInfo}>
                <Text style={[styles.exportLabel, { color: theme.text }]}>
                  PDF (.pdf)
                </Text>
                <Text style={[styles.exportSub, { color: theme.muted }]}>
                  Print-ready PDF keeping your active theme colors
                </Text>
              </View>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingBottom: 8,
  },
  backBtn: {
    minWidth: 42,
    minHeight: 42,
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: {
    flex: 1,
    fontSize: 17,
    fontWeight: '700',
    marginHorizontal: 4,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pillBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
    alignItems: 'center',
  },
  fontGlyph: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  hlIconWrap: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  badge: {
    position: 'absolute',
    top: -8,
    right: -10,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4,
    justifyContent: 'center',
    alignItems: 'center',
  },
  badgeText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: '700',
  },
  fontBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  fontLabel: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  fontControls: {
    flexDirection: 'row',
    gap: 8,
  },
  fontBtn: {
    minWidth: 50,
    minHeight: 36,
    borderRadius: 8,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 10,
  },
  fontBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  modeBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  modeBarWithChip: {
    paddingRight: 16,
  },
  modeControlWrap: {
    flex: 1,
  },
  htmlModeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    minHeight: 38,
    borderRadius: 10,
    borderWidth: 1,
  },
  htmlModeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  popoverOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.2)',
  },
  popoverMenu: {
    position: 'absolute',
    right: 12,
    width: 245,
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 6,
    elevation: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    minHeight: 46,
    gap: 12,
  },
  menuText: {
    fontSize: 15,
    fontWeight: '500',
    flex: 1,
  },
  menuDivider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 4,
    marginHorizontal: 12,
  },
  sheetOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  sheetScrim: {
    flex: 1,
  },
  sheet: {
    maxHeight: '72%',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
    paddingHorizontal: 16,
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
  sheetTitle: {
    fontSize: 17,
    fontWeight: '700',
    marginBottom: 12,
    paddingHorizontal: 4,
  },
  themeScroll: {
    marginBottom: 8,
  },
  themeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 8,
    gap: 12,
  },
  themeSwatch: {
    width: 36,
    height: 28,
    borderRadius: 8,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  themeName: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
  },
  exportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 4,
    minHeight: 58,
    gap: 14,
  },
  exportInfo: {
    flex: 1,
  },
  exportLabel: {
    fontSize: 15.5,
    fontWeight: '600',
  },
  exportSub: {
    fontSize: 12.5,
    marginTop: 2,
  },
});
