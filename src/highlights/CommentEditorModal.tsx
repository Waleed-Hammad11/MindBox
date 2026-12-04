import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { renderCommentToHtml } from '../domain/markdown';
import { resolveEditorDirection } from '../editor/direction';
import { themeToCssVars } from '../reader/template';
import { WebContentFrame } from '../files/WebContentFrame';

type ViewTab = 'edit' | 'both' | 'preview';
type EditorLayoutMode = 'mini' | 'split' | 'full';

interface CommentEditorModalProps {
  visible: boolean;
  quotedText: string;
  initialComment: string;
  isExisting: boolean;
  onSave: (comment: string | null) => void;
  onAutosave?: (comment: string | null) => void;
  onClose: () => void;
}

function CommentEditorContent({
  quotedText,
  initialComment,
  isExisting,
  onSave,
  onAutosave,
  onClose,
}: Omit<CommentEditorModalProps, 'visible'>) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [text, setText] = useState(initialComment);
  const [tab, setTab] = useState<ViewTab>('edit');
  const [layoutMode, setLayoutMode] = useState<EditorLayoutMode>('full');
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleChangeText = (next: string) => {
    setText(next);
    if (isExisting && onAutosave) {
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        const trimmed = next.trim();
        onAutosave(trimmed.length > 0 ? trimmed : null);
      }, 600);
    }
  };

  const handleCommitSave = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    const trimmed = text.trim();
    onSave(trimmed.length > 0 ? trimmed : null);
    onClose();
  };

  const previewHtml = useMemo(() => {
    const vars = Object.entries(themeToCssVars(theme))
      .map(([k, v]) => `  ${k}: ${v};`)
      .join('\n');
    const body = renderCommentToHtml(text);
    return `<!DOCTYPE html><html dir="auto"><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';" />
<style>
  :root {
${vars}
  }
  body { margin: 0; padding: 14px; background: var(--bg); color: var(--text); font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans Arabic", sans-serif; font-size: 16px; line-height: 1.7; }
  h1,h2,h3 { color: var(--h2); margin: 8px 0 4px; }
  code { color: var(--h4); background: var(--panel3); padding: 2px 5px; border-radius: 5px; }
  pre { background: var(--panel); padding: 10px; border-radius: 8px; overflow-x: auto; }
  blockquote { border-inline-start: 3px solid var(--h2); background: var(--panel); padding: 6px 12px; margin: 8px 0; border-radius: 6px; }
  mark { background: var(--hl-yellow); color: inherit; padding: 1px 3px; border-radius: 3px; }
  .m-frac { display: inline-flex; flex-direction: column; align-items: center; vertical-align: middle; font-size: 0.85em; }
  .m-num { border-bottom: 1px solid currentColor; padding: 0 2px; }
  .m-rad { border-top: 1px solid currentColor; }
  .m-bar { border-top: 1px solid currentColor; }
  .math-block { text-align: center; padding: 8px; background: var(--panel); border-radius: 6px; margin: 8px 0; }
  .empty { color: var(--muted); font-style: italic; }
</style></head><body>${body || '<p class="empty">Preview appears here…</p>'}</body></html>`;
  }, [text, theme]);

  const isShortScreen = height < 480;
  const isNarrowScreen = width < 520;
  const useSideBySideSplit = tab === 'both' && !isShortScreen && !isNarrowScreen;
  const dir = resolveEditorDirection('auto', text);

  const miniHeight = isShortScreen
    ? Math.max(220, Math.round(height * 0.86))
    : Math.round(height * 0.62);
  const splitMarginTop = isShortScreen
    ? Math.max(12, insets.top)
    : Math.round(height * 0.25);

  return (
    <View
      style={[
        styles.outer,
        layoutMode === 'mini' && [
          styles.miniOuter,
          {
            paddingLeft: Math.max(16, insets.left + 8),
            paddingRight: Math.max(16, insets.right + 8),
            paddingTop: Math.max(12, insets.top),
            paddingBottom: Math.max(12, insets.bottom),
          },
        ],
        { backgroundColor: layoutMode === 'full' ? theme.background : theme.scrim },
      ]}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        accessibilityViewIsModal={true}
        style={[
          styles.sheet,
          layoutMode === 'mini' && [
            styles.miniSheet,
            {
              height: miniHeight,
              maxHeight: Math.max(220, height - insets.top - insets.bottom - 24),
            },
          ],
          layoutMode === 'split' && [
            styles.splitSheet,
            { marginTop: splitMarginTop },
          ],
          {
            backgroundColor: theme.background,
            borderColor: theme.border,
            paddingTop: layoutMode === 'full' ? Math.max(10, insets.top) : 10,
            paddingBottom: Math.max(12, insets.bottom),
            paddingLeft: layoutMode === 'mini' ? 0 : insets.left,
            paddingRight: layoutMode === 'mini' ? 0 : insets.right,
          },
        ]}
      >
        <View style={[styles.header, { borderBottomColor: theme.border }]}>
          <TouchableOpacity
            style={styles.iconBtn}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close comment editor"
          >
            <Feather name="x" size={20} color={theme.text} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: theme.text }]}>
            Comment Editor
          </Text>
          <TouchableOpacity
            style={styles.iconBtn}
            onPress={() =>
              setLayoutMode((m) =>
                m === 'full' ? 'split' : m === 'split' ? 'mini' : 'full',
              )
            }
            accessibilityRole="button"
            accessibilityLabel={`Switch editor layout, currently ${layoutMode}`}
          >
            <Feather
              name={layoutMode === 'full' ? 'minimize-2' : 'maximize-2'}
              size={17}
              color={theme.muted}
            />
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.saveBtn, { backgroundColor: theme.accent }]}
            onPress={handleCommitSave}
            accessibilityRole="button"
            accessibilityLabel="Save comment"
          >
            <Text style={[styles.saveText, { color: theme.onAccent }]}>Save</Text>
          </TouchableOpacity>
        </View>

        {!isShortScreen || layoutMode === 'full' ? (
          <Text
            style={[styles.quote, { color: theme.muted }]}
            numberOfLines={isShortScreen ? 1 : 2}
          >
            {`"${quotedText}"`}
          </Text>
        ) : null}

        <View
          accessibilityRole="tablist"
          style={[
            styles.tabs,
            isShortScreen && styles.tabsCompact,
            { backgroundColor: theme.panel, borderColor: theme.border },
          ]}
        >
          {(['edit', 'both', 'preview'] as const).map((t) => {
            const active = tab === t;
            return (
              <TouchableOpacity
                key={t}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={[styles.tabBtn, active && { backgroundColor: theme.accent }]}
                onPress={() => setTab(t)}
              >
                <Text
                  style={[
                    styles.tabText,
                    { color: active ? theme.onAccent : theme.muted },
                  ]}
                >
                  {t === 'edit' ? 'Edit' : t === 'both' ? 'Both' : 'Preview'}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={[styles.workspace, useSideBySideSplit && styles.splitRow]}>
          {tab !== 'preview' ? (
            <TextInput
              style={[
                styles.input,
                tab === 'both' && styles.halfPane,
                {
                  color: theme.text,
                  backgroundColor: theme.inputBg,
                  borderColor: theme.border,
                  textAlign: dir === 'rtl' ? 'right' : 'left',
                  writingDirection: dir,
                },
              ]}
              value={text}
              onChangeText={handleChangeText}
              placeholder="Write comment (Markdown & $LaTeX$ supported)..."
              placeholderTextColor={theme.muted}
              multiline
              textAlignVertical="top"
              autoFocus
              onKeyPress={(e) => {
                const native = e.nativeEvent as {
                  key?: string;
                  ctrlKey?: boolean;
                  metaKey?: boolean;
                };
                if (native.key === 'Enter' && (native.ctrlKey || native.metaKey)) {
                  handleCommitSave();
                }
              }}
            />
          ) : null}

          {tab !== 'edit' ? (
            <View
              style={[
                styles.previewBox,
                tab === 'both' && styles.halfPane,
                { borderColor: theme.border },
              ]}
            >
              <WebContentFrame
                html={previewHtml}
                title="Comment Preview"
                style={styles.previewFrame}
              />
            </View>
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

export function CommentEditorModal({
  visible,
  quotedText,
  initialComment,
  isExisting,
  onSave,
  onAutosave,
  onClose,
}: CommentEditorModalProps) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      {visible ? (
        <CommentEditorContent
          quotedText={quotedText}
          initialComment={initialComment}
          isExisting={isExisting}
          onSave={onSave}
          onAutosave={onAutosave}
          onClose={onClose}
        />
      ) : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  outer: {
    flex: 1,
  },
  miniOuter: {
    justifyContent: 'center',
  },
  sheet: {
    flex: 1,
  },
  miniSheet: {
    flex: 0,
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  splitSheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconBtn: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
    marginHorizontal: 4,
  },
  saveBtn: {
    paddingHorizontal: 16,
    minWidth: 44,
    minHeight: 44,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  saveText: {
    fontSize: 14,
    fontWeight: '700',
  },
  quote: {
    fontSize: 13,
    fontStyle: 'italic',
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  tabs: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginVertical: 10,
    padding: 3,
    borderRadius: 10,
    borderWidth: 1,
  },
  tabsCompact: {
    marginVertical: 6,
  },
  tabBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  tabText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  workspace: {
    flex: 1,
    paddingHorizontal: 16,
    gap: 10,
  },
  splitRow: {
    flexDirection: 'row',
  },
  halfPane: {
    flex: 1,
    minHeight: 100,
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    fontSize: 16, // Prevents iOS auto-zoom
    lineHeight: 23,
  },
  previewBox: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    overflow: 'hidden',
  },
  previewFrame: {
    flex: 1,
  },
});
