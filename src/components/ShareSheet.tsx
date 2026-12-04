import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import type {
  Direction,
  Folder,
  FolderFile,
  Highlight,
  Note,
} from '../data/types';
import { getDB } from '../state/db-provider';
import { formatFileSize, shareStoredFile } from '../data/file-storage';
import {
  getQuickShareTargets,
  shareFolderAsZip,
  shareTextToTarget,
  type ShareOutcome,
  type ShareTarget,
} from '../data/share-outgoing';
import {
  buildExportMarkdown,
  buildNoteReadableShareText,
  exportNoteAsHtml,
  exportNoteAsMarkdown,
  exportNoteAsPdf,
  sanitizeFilename,
  shareNoteAsText,
} from '../editor/export';
import { detectTextDirection } from '../editor/direction';
import { formatDisplayFileName } from '../files/OfficeFallbackView';
import { IconBadge } from './IconBadge';
import type { ToastTone } from './Toast';

export type NoteShareFormat = 'text' | 'pdf' | 'html' | 'markdown';

export type ShareSheetPayload =
  | {
      kind: 'note';
      note: Pick<Note, 'id' | 'title' | 'format' | 'content'>;
      highlights?: Highlight[];
      fontSize?: number;
      direction?: Direction;
      initialFormat?: NoteShareFormat;
    }
  | {
      kind: 'file';
      file: FolderFile;
    }
  | {
      kind: 'folder';
      folder: Folder;
    }
  | {
      kind: 'text';
      title: string;
      subtitle?: string;
      text: string;
    };

interface ShareSheetProps {
  visible: boolean;
  payload: ShareSheetPayload | null;
  onClose: () => void;
  onFeedback?: (message: string, tone?: ToastTone) => void;
}

const FALLBACK_TARGETS: ShareTarget[] = [
  { id: 'system', label: 'More Apps', icon: 'share-2', accentColor: '#8B949E' },
];

export function ShareSheet({
  visible,
  payload,
  onClose,
  onFeedback,
}: ShareSheetProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();

  const [targets, setTargets] = useState<ShareTarget[]>(FALLBACK_TARGETS);
  const [noteFormat, setNoteFormat] = useState<NoteShareFormat>('text');
  const [includeHighlights, setIncludeHighlights] = useState(true);
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [prevSessionKey, setPrevSessionKey] = useState('');
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const sessionKey = visible
    ? `${payload?.kind ?? 'none'}:${
        payload?.kind === 'note'
          ? `${payload.note.id}:${payload.initialFormat ?? 'text'}`
          : payload?.kind === 'file'
            ? payload.file.id
            : payload?.kind === 'folder'
              ? payload.folder.id
              : payload?.title ?? ''
      }`
    : '';

  if (sessionKey !== prevSessionKey) {
    setPrevSessionKey(sessionKey);
    if (visible && payload) {
      setBusyLabel(null);
      if (payload.kind === 'note') {
        setNoteFormat(payload.initialFormat ?? 'text');
        setIncludeHighlights(true);
      }
    }
  }

  useEffect(() => {
    if (!visible) return;
    let active = true;
    void getQuickShareTargets()
      .then((list) => {
        if (active && list.length > 0) {
          setTargets(list);
        }
      })
      .catch(() => {
        if (active) setTargets(FALLBACK_TARGETS);
      });
    return () => {
      active = false;
    };
  }, [visible]);

  if (!payload) return null;

  const isBusy = busyLabel !== null;
  const noteHighlights =
    payload.kind === 'note' ? (payload.highlights ?? []) : [];
  const canCopyText = payload.kind === 'note' || payload.kind === 'text';

  const getHeaderMeta = (): { title: string; subtitle: string } => {
    if (payload.kind === 'note') {
      return {
        title: `Share "${payload.note.title || 'Untitled'}"`,
        subtitle:
          payload.note.format === 'html' ? 'HTML Note' : 'Markdown Note',
      };
    }
    if (payload.kind === 'file') {
      const display = formatDisplayFileName(payload.file);
      return {
        title: `Share "${display}"`,
        subtitle: `${(payload.file.extension || payload.file.fileKind)
          .replace(/^\./, '')
          .toUpperCase()} · ${formatFileSize(payload.file.sizeBytes)}`,
      };
    }
    if (payload.kind === 'folder') {
      return {
        title: `Share "${payload.folder.name}"`,
        subtitle: 'Archives notes & files into a single .zip bundle',
      };
    }
    return {
      title: payload.title,
      subtitle: payload.subtitle ?? 'Share as readable message text',
    };
  };

  const { title: sheetTitle, subtitle: sheetSubtitle } = getHeaderMeta();
  const titleDir = detectTextDirection(sheetTitle);

  const reportOutcome = (outcome: ShareOutcome, defaultLabel: string) => {
    if (outcome.status === 'dismissed') return;
    if (outcome.status === 'copied') {
      onFeedback?.('Copied to clipboard', 'success');
      return;
    }
    if (outcome.status === 'downloaded') {
      onFeedback?.(`Downloaded ${defaultLabel} — ready to attach`, 'success');
      return;
    }
    onFeedback?.(`Shared ${defaultLabel}`, 'success');
  };

  const handleCopyAction = async () => {
    if (isBusy) return;
    let textToCopy = '';
    if (payload.kind === 'text') {
      textToCopy = payload.text;
    } else if (payload.kind === 'note') {
      const activeHighlights = includeHighlights ? noteHighlights : [];
      if (noteFormat === 'text') {
        textToCopy = buildNoteReadableShareText(payload.note, activeHighlights);
      } else if (payload.note.format === 'html') {
        textToCopy = payload.note.content;
      } else {
        textToCopy =
          activeHighlights.length > 0
            ? buildExportMarkdown(payload.note, activeHighlights)
            : payload.note.content;
      }
    }
    if (!textToCopy) return;
    try {
      const ok = await Clipboard.setStringAsync(textToCopy);
      if (mountedRef.current) {
        onClose();
        onFeedback?.(
          ok !== false ? 'Copied to clipboard' : 'Copy failed',
          ok !== false ? 'success' : 'error',
        );
      }
    } catch {
      onFeedback?.('Copy to clipboard failed', 'error');
    }
  };

  const handleShareToTarget = async (target: ShareTarget) => {
    if (isBusy) return;

    const busyText =
      payload.kind === 'folder'
        ? 'Creating .zip archive...'
        : payload.kind === 'note' && noteFormat === 'pdf'
          ? 'Generating PDF...'
          : `Opening ${target.label}...`;

    setBusyLabel(busyText);
    try {
      if (payload.kind === 'text') {
        const outcome = await shareTextToTarget({
          title: payload.title,
          text: payload.text,
          target,
        });
        if (!mountedRef.current) return;
        onClose();
        reportOutcome(outcome, 'text');
        return;
      }

      if (payload.kind === 'file') {
        const displayName = formatDisplayFileName(payload.file);
        await shareStoredFile(payload.file, target);
        if (!mountedRef.current) return;
        onClose();
        onFeedback?.(
          Platform.OS === 'web'
            ? `Downloaded ${displayName} — ready to attach`
            : `Sharing ${displayName}`,
          'success',
        );
        return;
      }

      if (payload.kind === 'folder') {
        const outcome = await shareFolderAsZip(getDB(), payload.folder, target);
        if (!mountedRef.current) return;
        onClose();
        reportOutcome(outcome, `${sanitizeFilename(payload.folder.name)}.zip`);
        return;
      }

      // payload.kind === 'note'
      const activeHighlights = includeHighlights ? noteHighlights : [];
      const filenameBase = sanitizeFilename(payload.note.title);
      if (noteFormat === 'text') {
        const outcome = await shareNoteAsText(payload.note, activeHighlights, target);
        if (!mountedRef.current) return;
        onClose();
        reportOutcome(outcome, payload.note.title || 'note');
      } else if (noteFormat === 'markdown') {
        const outcome = await exportNoteAsMarkdown(
          payload.note,
          activeHighlights,
          target,
        );
        if (!mountedRef.current) return;
        onClose();
        reportOutcome(outcome, `${filenameBase}.md`);
      } else if (noteFormat === 'html') {
        const outcome = await exportNoteAsHtml(payload.note, theme, {
          fontSize: payload.fontSize ?? 100,
          direction: payload.direction ?? 'auto',
          highlights: activeHighlights,
          target,
        });
        if (!mountedRef.current) return;
        onClose();
        reportOutcome(outcome, `${filenameBase}.html`);
      } else {
        const outcome = await exportNoteAsPdf(payload.note, theme, {
          fontSize: payload.fontSize ?? 100,
          direction: payload.direction ?? 'auto',
          highlights: activeHighlights,
          target,
        });
        if (!mountedRef.current) return;
        onClose();
        reportOutcome(outcome, `${filenameBase}.pdf`);
      }
    } catch (err) {
      if (!mountedRef.current) return;
      onFeedback?.(
        err instanceof Error ? err.message : 'Unable to share right now.',
        'error',
      );
    } finally {
      if (mountedRef.current) {
        setBusyLabel(null);
      }
    }
  };

  const noteFormatOptions: {
    key: NoteShareFormat;
    label: string;
    subtitle: string;
    icon: React.ComponentProps<typeof Feather>['name'];
    color: string;
    bg: string;
  }[] = [
    {
      key: 'text',
      label: 'Message Text',
      subtitle: 'Best for WhatsApp & Telegram chat messages',
      icon: 'message-square',
      color: theme.accent,
      bg: theme.accentSoft,
    },
    {
      key: 'pdf',
      label: 'PDF Document (.pdf)',
      subtitle: 'Clean pages keeping your active theme',
      icon: 'file-text',
      color: theme.h1,
      bg: theme.callout,
    },
    {
      key: 'html',
      label: 'HTML Document (.html)',
      subtitle: 'Standalone offline page with index & highlights',
      icon: 'code',
      color: theme.h4,
      bg: theme.htmlIconBg,
    },
    ...(payload.kind === 'note' && payload.note.format === 'markdown'
      ? [
          {
            key: 'markdown' as const,
            label: 'Markdown (.md)',
            subtitle: 'Raw .md source with optional annotations',
            icon: 'upload' as const,
            color: theme.h2,
            bg: theme.mdIconBg,
          },
        ]
      : []),
  ];

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!isBusy) onClose();
      }}
    >
      <View style={styles.overlay}>
        <TouchableOpacity
          style={[StyleSheet.absoluteFill, { backgroundColor: theme.scrim }]}
          activeOpacity={1}
          disabled={isBusy}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close share sheet"
        />

        <View
          accessibilityViewIsModal={true}
          style={[
            styles.sheet,
            {
              maxHeight: Math.round(height * 0.88),
              backgroundColor: theme.surface,
              borderColor: theme.border,
              paddingBottom: Math.max(18, insets.bottom),
              paddingLeft: Math.max(16, insets.left),
              paddingRight: Math.max(16, insets.right),
            },
          ]}
        >
          <View style={styles.handleRow}>
            <View style={[styles.handle, { backgroundColor: theme.border }]} />
          </View>

          <View style={styles.headerRow}>
            <View style={styles.headerInfo}>
              <Text
                style={[
                  styles.sheetTitle,
                  {
                    color: theme.text,
                    textAlign: titleDir === 'rtl' ? 'right' : 'left',
                    writingDirection: titleDir,
                  },
                ]}
                numberOfLines={1}
              >
                {sheetTitle}
              </Text>
              <Text
                style={[styles.sheetSubtitle, { color: theme.muted }]}
                numberOfLines={2}
              >
                {sheetSubtitle}
              </Text>
            </View>
            <TouchableOpacity
              style={styles.closeBtn}
              disabled={isBusy}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close"
            >
              <Feather name="x" size={19} color={theme.muted} />
            </TouchableOpacity>
          </View>

          <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
            <Text style={[styles.sectionLabel, { color: theme.muted }]}>
              SEND TO APP
            </Text>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.targetsRow}
            >
              {targets.map((target) => (
                <TouchableOpacity
                  key={`${target.id}:${target.packageName ?? 'default'}`}
                  style={[
                    styles.targetCard,
                    {
                      backgroundColor: theme.panel2,
                      borderColor: theme.border,
                      opacity: isBusy ? 0.55 : 1,
                    },
                  ]}
                  disabled={isBusy}
                  onPress={() => void handleShareToTarget(target)}
                  accessibilityRole="button"
                  accessibilityLabel={`Share via ${target.label}`}
                >
                  <View
                    style={[
                      styles.targetIconCircle,
                      { backgroundColor: `${target.accentColor}22` },
                    ]}
                  >
                    <Feather
                      name={target.icon}
                      size={20}
                      color={target.accentColor}
                    />
                  </View>
                  <Text
                    style={[styles.targetLabel, { color: theme.text }]}
                    numberOfLines={1}
                  >
                    {target.label}
                  </Text>
                </TouchableOpacity>
              ))}

              {canCopyText ? (
                <TouchableOpacity
                  style={[
                    styles.targetCard,
                    {
                      backgroundColor: theme.panel2,
                      borderColor: theme.border,
                      opacity: isBusy ? 0.55 : 1,
                    },
                  ]}
                  disabled={isBusy}
                  onPress={() => void handleCopyAction()}
                  accessibilityRole="button"
                  accessibilityLabel="Copy to clipboard"
                >
                  <View
                    style={[
                      styles.targetIconCircle,
                      { backgroundColor: theme.accentSoft },
                    ]}
                  >
                    <Feather name="copy" size={20} color={theme.accent} />
                  </View>
                  <Text
                    style={[styles.targetLabel, { color: theme.text }]}
                    numberOfLines={1}
                  >
                    Copy
                  </Text>
                </TouchableOpacity>
              ) : null}
            </ScrollView>

            {payload.kind === 'note' ? (
              <View style={styles.formatSection}>
                <Text style={[styles.sectionLabel, { color: theme.muted }]}>
                  FORMAT
                </Text>
                {noteFormatOptions.map((opt) => {
                  const selected = noteFormat === opt.key;
                  return (
                    <TouchableOpacity
                      key={opt.key}
                      style={[
                        styles.formatRow,
                        {
                          backgroundColor: selected
                            ? theme.accentSoft
                            : 'transparent',
                          borderColor: selected ? theme.accent : theme.border,
                        },
                      ]}
                      disabled={isBusy}
                      onPress={() => setNoteFormat(opt.key)}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                      accessibilityLabel={`Share format ${opt.label}`}
                    >
                      <IconBadge
                        name={opt.icon}
                        color={opt.color}
                        backgroundColor={opt.bg}
                      />
                      <View style={styles.formatInfo}>
                        <Text style={[styles.formatLabel, { color: theme.text }]}>
                          {opt.label}
                        </Text>
                        <Text
                          style={[styles.formatSub, { color: theme.muted }]}
                          numberOfLines={2}
                        >
                          {opt.subtitle}
                        </Text>
                      </View>
                      <Feather
                        name={selected ? 'check-circle' : 'circle'}
                        size={18}
                        color={selected ? theme.accent : theme.muted}
                      />
                    </TouchableOpacity>
                  );
                })}

                {noteHighlights.length > 0 ? (
                  <TouchableOpacity
                    style={[
                      styles.toggleRow,
                      { borderColor: theme.border, backgroundColor: theme.panel2 },
                    ]}
                    disabled={isBusy}
                    onPress={() => setIncludeHighlights((v) => !v)}
                    accessibilityRole="switch"
                    accessibilityState={{ checked: includeHighlights }}
                    accessibilityLabel="Include highlights and comments"
                  >
                    <View style={styles.formatInfo}>
                      <Text style={[styles.formatLabel, { color: theme.text }]}>
                        Include highlights & comments ({noteHighlights.length})
                      </Text>
                    </View>
                    <Feather
                      name={includeHighlights ? 'check-square' : 'square'}
                      size={18}
                      color={includeHighlights ? theme.accent : theme.muted}
                    />
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : null}

            {payload.kind === 'text' ? (
              <View
                style={[
                  styles.quotePreviewBox,
                  {
                    backgroundColor: theme.panel2,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.quotePreviewText,
                    {
                      color: theme.text,
                      writingDirection: detectTextDirection(payload.text),
                      textAlign:
                        detectTextDirection(payload.text) === 'rtl'
                          ? 'right'
                          : 'left',
                    },
                  ]}
                  numberOfLines={4}
                >
                  {payload.text}
                </Text>
              </View>
            ) : null}

            {isBusy ? (
              <View style={styles.busyBar}>
                <ActivityIndicator size="small" color={theme.accent} />
                <Text style={[styles.busyText, { color: theme.muted }]}>
                  {busyLabel}
                </Text>
              </View>
            ) : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
    paddingHorizontal: 16,
    elevation: 20,
  },
  handleRow: {
    alignItems: 'center',
    marginBottom: 10,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
  },
  headerInfo: {
    flex: 1,
  },
  sheetTitle: {
    fontSize: 16.5,
    fontWeight: '700',
  },
  sheetSubtitle: {
    fontSize: 12.5,
    marginTop: 2,
  },
  closeBtn: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sectionLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.7,
    marginBottom: 8,
  },
  targetsRow: {
    flexDirection: 'row',
    gap: 10,
    paddingBottom: 14,
  },
  targetCard: {
    minWidth: 82,
    maxWidth: 100,
    minHeight: 78,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  targetIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  targetLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  formatSection: {
    gap: 8,
    marginBottom: 8,
  },
  formatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    minHeight: 56,
  },
  formatInfo: {
    flex: 1,
  },
  formatLabel: {
    fontSize: 14.5,
    fontWeight: '600',
  },
  formatSub: {
    fontSize: 12,
    marginTop: 1,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    marginTop: 4,
    minHeight: 46,
  },
  quotePreviewBox: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    marginBottom: 8,
  },
  quotePreviewText: {
    fontSize: 13.5,
    lineHeight: 20,
  },
  busyBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 10,
  },
  busyText: {
    fontSize: 13,
    fontWeight: '500',
  },
});
