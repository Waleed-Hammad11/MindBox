import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  ScrollView,
  useWindowDimensions,
  StyleSheet,
} from 'react-native';
import { Feather, Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Direction, ThemeMode } from '../data/types';
import { THEME_OPTIONS, useTheme, type Theme } from '../theme';
import { SegmentedControl, type SegmentOption } from '../components/SegmentedControl';
import { IconBadge } from '../components/IconBadge';
import { AnimatedPressable } from '../components/AnimatedPressable';
import { ProgressBar } from './ProgressBar';
import type { HtmlViewerMode } from './template';

export type ViewMode = 'rendered' | 'source';
type ReaderDisplayMode = 'reading' | 'original' | 'source';

interface ReaderTopBarProps {
  title: string;
  progress: number;
  viewMode: ViewMode;
  onToggleViewMode: (mode: ViewMode) => void;
  isHtmlNote?: boolean;
  htmlMode?: HtmlViewerMode;
  onChangeHtmlMode?: (mode: HtmlViewerMode) => void;
  hasHtmlScripts?: boolean;
  sourceLineCount?: number;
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
  onSelectDirection?: (direction: Direction) => void;
  themeMode: ThemeMode;
  onSelectTheme: (mode: ThemeMode) => void;
  onCopyMarkdown: () => void;
  onCopySource?: () => void;
  onExportMarkdown: () => void;
  onExportHtml: () => void;
  onExportPdf: () => void;
}

const DIRECTION_LABELS: Record<Direction, string> = {
  auto: 'Mixed (Auto)',
  rtl: 'RTL',
  ltr: 'LTR',
};

const DISPLAY_MODE_OPTIONS: ReadonlyArray<{
  value: ReaderDisplayMode;
  label: string;
  description: string;
}> = [
  {
    value: 'reading',
    label: 'Reading',
    description: 'Clean themed typography, outline & highlights',
  },
  {
    value: 'original',
    label: 'Original',
    description: "Author's layout with offline scripts",
  },
  {
    value: 'source',
    label: 'Source',
    description: 'Raw intact document code',
  },
];

const THEME_SHORT_LABELS: Record<ThemeMode, string> = {
  dark: 'Obsidian',
  light: 'Light',
  sepia: 'Sepia',
  nord: 'Nord',
  dracula: 'Dracula',
  solarized: 'Solarized',
};

const DIRECTION_OPTIONS: readonly SegmentOption<Direction>[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'rtl', label: 'RTL' },
  { value: 'ltr', label: 'LTR' },
];

function ThemePreviewSwatch({ themeOption }: { themeOption: Theme }) {
  return (
    <View
      style={[
        styles.themeSwatch,
        {
          backgroundColor: themeOption.background,
          borderColor: themeOption.borderStrong,
        },
      ]}
    >
      <Text style={[styles.swatchGlyph, { color: themeOption.h1 }]}>Aa</Text>
      <View style={[styles.swatchAccentDot, { backgroundColor: themeOption.accent }]} />
    </View>
  );
}

export function ReaderTopBar({
  title,
  progress,
  viewMode,
  onToggleViewMode,
  isHtmlNote = false,
  htmlMode = 'reader',
  onChangeHtmlMode,
  hasHtmlScripts = false,
  sourceLineCount,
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
  onSelectDirection,
  themeMode,
  onSelectTheme,
  onCopyMarkdown,
  onCopySource,
  onExportMarkdown,
  onExportHtml,
  onExportPdf,
}: ReaderTopBarProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();

  const [menuOpen, setMenuOpen] = useState(false);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [themePickerOpen, setThemePickerOpen] = useState(false);
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [scriptsBarDismissed, setScriptsBarDismissed] = useState(false);

  const supportsOriginalMode = isHtmlNote && Boolean(onChangeHtmlMode);
  const activeDisplayMode: ReaderDisplayMode =
    viewMode === 'source'
      ? 'source'
      : supportsOriginalMode && htmlMode === 'interactive'
        ? 'original'
        : 'reading';

  const isOriginalHtmlMode = activeDisplayMode === 'original';
  const showPausedScriptsBar =
    isHtmlNote &&
    viewMode === 'rendered' &&
    htmlMode === 'reader' &&
    hasHtmlScripts &&
    !scriptsBarDismissed;

  const useCompactModeMenu =
    supportsOriginalMode && (width < 360 || fontScale >= 1.3);

  const modeOptions: readonly SegmentOption<ReaderDisplayMode>[] = supportsOriginalMode
    ? [
        { value: 'reading', label: 'Reading' },
        { value: 'original', label: 'Original' },
        { value: 'source', label: 'Source' },
      ]
    : [
        { value: 'reading', label: 'Reading' },
        { value: 'source', label: 'Source' },
      ];

  const handleSelectDisplayMode = (next: ReaderDisplayMode) => {
    if (next === 'source') {
      if (viewMode !== 'source') onToggleViewMode('source');
      return;
    }
    if (next === 'original') {
      if (onChangeHtmlMode && htmlMode !== 'interactive') {
        onChangeHtmlMode('interactive');
      }
      if (viewMode !== 'rendered') onToggleViewMode('rendered');
      return;
    }
    if (isHtmlNote && onChangeHtmlMode && htmlMode !== 'reader') {
      onChangeHtmlMode('reader');
    }
    if (viewMode !== 'rendered') onToggleViewMode('rendered');
  };

  const handleCopySourceOrMarkdown = () => {
    if (isHtmlNote) {
      (onCopySource ?? onCopyMarkdown)();
    } else {
      onCopyMarkdown();
    }
  };

  const activeModeLabel =
    DISPLAY_MODE_OPTIONS.find((m) => m.value === activeDisplayMode)?.label ?? 'Reading';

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
          style={styles.backBtn}
          onPress={onBack}
          scaleTo={0.9}
          accessibilityRole="button"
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
                backgroundColor: appearanceOpen ? theme.accent : theme.panel3,
                borderColor: appearanceOpen ? theme.accent : theme.border,
              },
            ]}
            onPress={() => setAppearanceOpen((v) => !v)}
            scaleTo={0.9}
            accessibilityRole="button"
            accessibilityState={{ expanded: appearanceOpen }}
            accessibilityLabel="Appearance settings"
          >
            <Text
              style={[
                styles.fontGlyph,
                { color: appearanceOpen ? theme.onAccent : theme.text },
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
            accessibilityRole="button"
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
            accessibilityRole="button"
            accessibilityLabel={
              highlightCount > 0
                ? `Open highlights panel, ${highlightCount} saved`
                : 'Open highlights panel'
            }
          >
            <MaterialCommunityIcons
              name="marker"
              size={18}
              color={theme.text}
            />
            {highlightCount > 0 ? (
              <View style={[styles.badge, { backgroundColor: theme.accent }]}>
                <Text style={[styles.badgeText, { color: theme.onAccent }]}>
                  {highlightCount > 99 ? '99+' : highlightCount}
                </Text>
              </View>
            ) : null}
          </AnimatedPressable>

          <AnimatedPressable
            style={[
              styles.pillBtn,
              { backgroundColor: theme.panel3, borderColor: theme.border },
            ]}
            onPress={() => {
              setAppearanceOpen(false);
              setMenuOpen(true);
            }}
            scaleTo={0.9}
            accessibilityRole="button"
            accessibilityLabel="More reader options"
          >
            <Ionicons name="ellipsis-vertical" size={18} color={theme.text} />
          </AnimatedPressable>
        </View>
      </View>

      <ProgressBar
        progress={viewMode === 'rendered' ? progress : 0}
        visible={viewMode === 'rendered'}
      />

      <View
        style={[
          styles.modeBarRow,
          { backgroundColor: theme.panel, borderBottomColor: theme.border },
        ]}
      >
        {useCompactModeMenu ? (
          <TouchableOpacity
            style={[
              styles.compactModePill,
              { backgroundColor: theme.surface, borderColor: theme.borderStrong },
            ]}
            onPress={() => setModeMenuOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={`View mode: ${activeModeLabel}. Tap to change.`}
          >
            <Text style={[styles.compactModeText, { color: theme.text }]}>
              {`View: ${activeModeLabel}`}
            </Text>
            <Feather name="chevron-down" size={16} color={theme.muted} />
          </TouchableOpacity>
        ) : (
          <SegmentedControl<ReaderDisplayMode>
            compact
            value={activeDisplayMode}
            onChange={handleSelectDisplayMode}
            options={modeOptions}
          />
        )}
      </View>

      {isOriginalHtmlMode ? (
        <View
          style={[
            styles.statusStrip,
            { backgroundColor: theme.surface, borderBottomColor: theme.border },
          ]}
        >
          <Text style={[styles.statusStripText, { color: theme.muted }]} numberOfLines={2}>
            Author's layout · Offline · Styles controlled by document
          </Text>
          {onChangeHtmlMode ? (
            <TouchableOpacity
              style={styles.statusActionBtn}
              onPress={() => onChangeHtmlMode('reader')}
              accessibilityRole="button"
              accessibilityLabel="Switch to Reading View"
            >
              <Text style={[styles.statusActionText, { color: theme.accent }]}>
                Reading View
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}

      {showPausedScriptsBar ? (
        <View
          style={[
            styles.statusStrip,
            { backgroundColor: theme.callout, borderBottomColor: theme.border },
          ]}
        >
          <View style={styles.statusInfoRow}>
            <Feather name="shield" size={14} color={theme.accent} />
            <Text style={[styles.statusStripText, { color: theme.text }]} numberOfLines={2}>
              Page scripts paused for safety
            </Text>
          </View>
          <View style={styles.statusRightActions}>
            {onChangeHtmlMode ? (
              <TouchableOpacity
                style={styles.statusActionBtn}
                onPress={() => onChangeHtmlMode('interactive')}
                accessibilityRole="button"
                accessibilityLabel="Switch to Original view"
              >
                <Text style={[styles.statusActionText, { color: theme.accent }]}>
                  Switch to Original
                </Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity
              style={styles.statusDismissBtn}
              onPress={() => setScriptsBarDismissed(true)}
              accessibilityRole="button"
              accessibilityLabel="Dismiss script notice"
            >
              <Feather name="x" size={16} color={theme.muted} />
            </TouchableOpacity>
          </View>
        </View>
      ) : null}

      {appearanceOpen ? (
        <View
          style={[
            styles.appearancePanel,
            { backgroundColor: theme.surface, borderBottomColor: theme.border },
          ]}
        >
          {/* Text Size Row */}
          <View style={styles.appearanceRow}>
            <View style={styles.appearanceLabelGroup}>
              <Text style={[styles.appearanceLabel, { color: theme.text }]}>
                Text Size
              </Text>
              <Text style={[styles.appearanceValue, { color: theme.muted }]}>
                {fontSize}%
              </Text>
            </View>
            <View style={styles.fontControls}>
              <TouchableOpacity
                style={[
                  styles.fontBtn,
                  {
                    backgroundColor: theme.panel2,
                    borderColor: theme.border,
                    opacity: fontSize <= 70 ? 0.45 : 1,
                  },
                ]}
                disabled={fontSize <= 70}
                onPress={onFontSmaller}
                accessibilityRole="button"
                accessibilityLabel="Decrease font size"
              >
                <Text style={[styles.fontBtnText, { color: theme.text }]}>A−</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.fontBtn,
                  {
                    backgroundColor: fontSize === 100 ? theme.accentSoft : theme.panel2,
                    borderColor: fontSize === 100 ? theme.accent : theme.border,
                  },
                ]}
                onPress={onFontReset}
                accessibilityRole="button"
                accessibilityLabel="Reset font size to 100%"
              >
                <Text
                  style={[
                    styles.fontBtnText,
                    { color: fontSize === 100 ? theme.accent : theme.text },
                  ]}
                >
                  Reset
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.fontBtn,
                  {
                    backgroundColor: theme.panel2,
                    borderColor: theme.border,
                    opacity: fontSize >= 220 ? 0.45 : 1,
                  },
                ]}
                disabled={fontSize >= 220}
                onPress={onFontBigger}
                accessibilityRole="button"
                accessibilityLabel="Increase font size"
              >
                <Text style={[styles.fontBtnText, { color: theme.text }]}>A+</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* 6-Theme Visual Swatches */}
          <View style={styles.appearanceSection}>
            <View style={styles.appearanceLabelRow}>
              <Text style={[styles.appearanceLabel, { color: theme.text }]}>
                Theme
              </Text>
              {isOriginalHtmlMode ? (
                <Text style={[styles.appearanceHint, { color: theme.muted }]}>
                  Applies in Reading view
                </Text>
              ) : null}
            </View>
            <View style={styles.swatchGrid}>
              {THEME_OPTIONS.map((t) => {
                const active = t.mode === themeMode;
                return (
                  <TouchableOpacity
                    key={t.mode}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={`${t.label} theme`}
                    style={[
                      styles.swatchCard,
                      {
                        backgroundColor: active ? theme.accentSoft : theme.panel2,
                        borderColor: active ? theme.accent : theme.border,
                      },
                    ]}
                    onPress={() => onSelectTheme(t.mode)}
                  >
                    <ThemePreviewSwatch themeOption={t} />
                    <Text
                      style={[
                        styles.swatchCardLabel,
                        { color: theme.text, fontWeight: active ? '700' : '500' },
                      ]}
                      numberOfLines={1}
                    >
                      {THEME_SHORT_LABELS[t.mode]}
                    </Text>
                    {active ? (
                      <View
                        style={[
                          styles.swatchCheck,
                          { backgroundColor: theme.accent },
                        ]}
                      >
                        <Feather name="check" size={10} color={theme.onAccent} />
                      </View>
                    ) : null}
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Direction Row */}
          <View style={styles.appearanceSection}>
            <Text style={[styles.appearanceLabel, { color: theme.text }]}>
              Direction
            </Text>
            {onSelectDirection ? (
              <SegmentedControl<Direction>
                compact
                value={direction}
                onChange={onSelectDirection}
                options={DIRECTION_OPTIONS}
              />
            ) : (
              <TouchableOpacity
                style={[
                  styles.directionCycleBtn,
                  { backgroundColor: theme.panel2, borderColor: theme.borderStrong },
                ]}
                onPress={onCycleDirection}
                accessibilityRole="button"
                accessibilityLabel={`Change reading direction, currently ${DIRECTION_LABELS[direction]}`}
              >
                <Feather name="repeat" size={15} color={theme.accent} />
                <Text style={[styles.directionCycleText, { color: theme.text }]}>
                  {DIRECTION_LABELS[direction]}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      ) : null}

      {/* Compact View Mode Picker Modal (narrow screens / large fontScale) */}
      <Modal
        visible={modeMenuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setModeMenuOpen(false)}
      >
        <View style={[styles.sheetOverlay, { backgroundColor: theme.scrim }]}>
          <TouchableOpacity
            style={styles.sheetScrim}
            activeOpacity={1}
            onPress={() => setModeMenuOpen(false)}
            accessibilityRole="button"
            accessibilityLabel="Close view mode picker"
          />
          <View
            accessibilityViewIsModal={true}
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
              View Mode
            </Text>
            {DISPLAY_MODE_OPTIONS.map((opt) => {
              const active = activeDisplayMode === opt.value;
              return (
                <TouchableOpacity
                  key={opt.value}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={[
                    styles.themeRow,
                    {
                      backgroundColor: active ? theme.accentSoft : 'transparent',
                      borderColor: active ? theme.accent : theme.border,
                    },
                  ]}
                  onPress={() => {
                    setModeMenuOpen(false);
                    handleSelectDisplayMode(opt.value);
                  }}
                >
                  <View style={styles.exportInfo}>
                    <Text style={[styles.exportLabel, { color: theme.text }]}>
                      {opt.label}
                    </Text>
                    <Text style={[styles.exportSub, { color: theme.muted }]}>
                      {opt.description}
                    </Text>
                  </View>
                  {active ? (
                    <Feather name="check" size={18} color={theme.accent} />
                  ) : null}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </Modal>

      {/* Overflow popover menu */}
      <Modal
        visible={menuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuOpen(false)}
      >
        <TouchableOpacity
          style={[styles.popoverOverlay, { backgroundColor: theme.scrim }]}
          activeOpacity={1}
          onPress={() => setMenuOpen(false)}
          accessibilityRole="button"
          accessibilityLabel="Close reader options menu"
        >
          <View
            accessibilityViewIsModal={true}
            style={[
              styles.popoverMenu,
              {
                backgroundColor: theme.popover,
                borderColor: theme.borderStrong,
                top: Math.max(54, insets.top + 54),
              },
            ]}
            onStartShouldSetResponder={() => true}
          >
            <TouchableOpacity
              style={styles.menuRow}
              accessibilityRole="button"
              onPress={() => {
                setMenuOpen(false);
                setThemePickerOpen(true);
              }}
            >
              <Feather name="sliders" size={17} color={theme.text} />
              <View style={styles.menuTextWrap}>
                <Text style={[styles.menuText, { color: theme.text }]}>
                  Theme: {theme.label}
                </Text>
                {isOriginalHtmlMode ? (
                  <Text style={[styles.menuSubText, { color: theme.muted }]}>
                    Applies in Reading view
                  </Text>
                ) : null}
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.menuRow}
              accessibilityRole="button"
              onPress={() => {
                setMenuOpen(false);
                onCycleDirection();
              }}
            >
              <Feather name="repeat" size={17} color={theme.text} />
              <Text style={[styles.menuText, styles.menuTextFlex, { color: theme.text }]}>
                Direction: {DIRECTION_LABELS[direction]}
              </Text>
            </TouchableOpacity>

            <View style={[styles.menuDivider, { backgroundColor: theme.border }]} />

            <TouchableOpacity
              style={styles.menuRow}
              accessibilityRole="button"
              onPress={() => {
                setMenuOpen(false);
                handleCopySourceOrMarkdown();
              }}
            >
              <Feather name="copy" size={17} color={theme.text} />
              <View style={styles.menuTextWrap}>
                <Text style={[styles.menuText, { color: theme.text }]}>
                  {isHtmlNote ? 'Copy Raw HTML' : 'Copy as Markdown'}
                </Text>
                {typeof sourceLineCount === 'number' && sourceLineCount > 0 ? (
                  <Text style={[styles.menuSubText, { color: theme.muted }]}>
                    {sourceLineCount} {sourceLineCount === 1 ? 'line' : 'lines'}
                  </Text>
                ) : null}
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.menuRow}
              accessibilityRole="button"
              onPress={() => {
                setMenuOpen(false);
                setExportOpen(true);
              }}
            >
              <Feather name="share" size={17} color={theme.text} />
              <Text style={[styles.menuText, styles.menuTextFlex, { color: theme.text }]}>
                Export...
              </Text>
            </TouchableOpacity>

            <View style={[styles.menuDivider, { backgroundColor: theme.border }]} />

            <TouchableOpacity
              style={styles.menuRow}
              accessibilityRole="button"
              onPress={() => {
                setMenuOpen(false);
                onEdit();
              }}
            >
              <Feather name="edit-2" size={17} color={theme.text} />
              <Text style={[styles.menuText, styles.menuTextFlex, { color: theme.text }]}>
                Edit
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.menuRow}
              accessibilityRole="button"
              onPress={() => {
                setMenuOpen(false);
                onMoveNote();
              }}
            >
              <Feather name="folder" size={17} color={theme.text} />
              <Text style={[styles.menuText, styles.menuTextFlex, { color: theme.text }]}>
                Move to folder
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.menuRow}
              accessibilityRole="button"
              onPress={() => {
                setMenuOpen(false);
                onDeleteNote();
              }}
            >
              <Feather name="trash-2" size={17} color={theme.danger} />
              <Text style={[styles.menuText, styles.menuTextFlex, { color: theme.danger }]}>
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
        <View style={[styles.sheetOverlay, { backgroundColor: theme.scrim }]}>
          <TouchableOpacity
            style={styles.sheetScrim}
            activeOpacity={1}
            onPress={() => setThemePickerOpen(false)}
            accessibilityRole="button"
            accessibilityLabel="Close theme picker"
          />
          <View
            accessibilityViewIsModal={true}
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
            {isOriginalHtmlMode ? (
              <Text style={[styles.sheetNotice, { color: theme.muted }]}>
                App themes apply in Reading view; Original preserves the document's styles.
              </Text>
            ) : null}
            <ScrollView style={styles.themeScroll}>
              {THEME_OPTIONS.map((t) => {
                const active = t.mode === themeMode;
                return (
                  <TouchableOpacity
                    key={t.mode}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={[
                      styles.themeRow,
                      {
                        backgroundColor: active ? theme.accentSoft : 'transparent',
                        borderColor: active ? theme.accent : theme.border,
                      },
                    ]}
                    onPress={() => {
                      onSelectTheme(t.mode);
                      setThemePickerOpen(false);
                    }}
                  >
                    <ThemePreviewSwatch themeOption={t} />
                    <Text style={[styles.themeName, { color: theme.text }]}>
                      {t.label}
                    </Text>
                    {active ? (
                      <Feather name="check" size={18} color={theme.accent} />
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
        <View style={[styles.sheetOverlay, { backgroundColor: theme.scrim }]}>
          <TouchableOpacity
            style={styles.sheetScrim}
            activeOpacity={1}
            onPress={() => setExportOpen(false)}
            accessibilityRole="button"
            accessibilityLabel="Close export options"
          />
          <View
            accessibilityViewIsModal={true}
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
              Export "{title || 'Note'}"
            </Text>

            {isHtmlNote ? (
              <TouchableOpacity
                style={styles.exportRow}
                accessibilityRole="button"
                onPress={() => {
                  setExportOpen(false);
                  handleCopySourceOrMarkdown();
                }}
              >
                <IconBadge
                  name="copy"
                  color={theme.accent}
                  backgroundColor={theme.accentSoft}
                />
                <View style={styles.exportInfo}>
                  <Text style={[styles.exportLabel, { color: theme.text }]}>
                    Copy Raw HTML
                  </Text>
                  <Text style={[styles.exportSub, { color: theme.muted }]}>
                    Copies the complete unmodified HTML document source
                  </Text>
                </View>
              </TouchableOpacity>
            ) : (
              <>
                <TouchableOpacity
                  style={styles.exportRow}
                  accessibilityRole="button"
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
                  accessibilityRole="button"
                  onPress={() => {
                    setExportOpen(false);
                    onCopyMarkdown();
                  }}
                >
                  <IconBadge
                    name="copy"
                    color={theme.h3}
                    backgroundColor={theme.accentSoft}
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
              </>
            )}

            <TouchableOpacity
              style={styles.exportRow}
              accessibilityRole="button"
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
              accessibilityRole="button"
              onPress={() => {
                setExportOpen(false);
                onExportPdf();
              }}
            >
              <IconBadge
                name="file-text"
                color={theme.h1}
                backgroundColor={theme.callout}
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
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: {
    flex: 1,
    fontSize: 17,
    fontWeight: '700',
    marginHorizontal: 6,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  pillBtn: {
    width: 44,
    height: 44,
    borderRadius: 11,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
    alignItems: 'center',
  },
  fontGlyph: {
    fontSize: 14,
    fontWeight: '800',
  },
  badge: {
    position: 'absolute',
    top: 2,
    right: 2,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4,
    justifyContent: 'center',
    alignItems: 'center',
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  modeBarRow: {
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  compactModePill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 11,
    borderWidth: 1,
  },
  compactModeText: {
    fontSize: 14,
    fontWeight: '600',
  },
  statusStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  statusInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  statusRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  statusStripText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '500',
  },
  statusActionBtn: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  statusActionText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  statusDismissBtn: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  appearancePanel: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  appearanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  appearanceLabelGroup: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
  },
  appearanceLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  appearanceLabel: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  appearanceValue: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  appearanceHint: {
    fontSize: 12,
    fontWeight: '500',
  },
  appearanceSection: {
    gap: 8,
  },
  fontControls: {
    flexDirection: 'row',
    gap: 8,
  },
  fontBtn: {
    minWidth: 50,
    minHeight: 44,
    borderRadius: 9,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  fontBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  swatchGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  swatchCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: '30%',
    flexGrow: 1,
    minHeight: 44,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
  },
  swatchCardLabel: {
    flex: 1,
    fontSize: 12.5,
  },
  swatchCheck: {
    width: 18,
    height: 18,
    borderRadius: 9,
    justifyContent: 'center',
    alignItems: 'center',
  },
  themeSwatch: {
    width: 34,
    height: 26,
    borderRadius: 7,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 3,
  },
  swatchGlyph: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  swatchAccentDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  directionCycleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
  },
  directionCycleText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  popoverOverlay: {
    flex: 1,
  },
  popoverMenu: {
    position: 'absolute',
    right: 12,
    width: 256,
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
    minHeight: 48,
    gap: 12,
  },
  menuTextWrap: {
    flex: 1,
  },
  menuText: {
    fontSize: 15,
    fontWeight: '500',
  },
  menuTextFlex: {
    flex: 1,
  },
  menuSubText: {
    fontSize: 12,
    marginTop: 1,
  },
  menuDivider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 4,
    marginHorizontal: 12,
  },
  sheetOverlay: {
    flex: 1,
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
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  sheetNotice: {
    fontSize: 12.5,
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  themeScroll: {
    marginBottom: 8,
  },
  themeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 8,
    gap: 12,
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
