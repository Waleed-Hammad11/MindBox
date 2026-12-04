import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import * as Clipboard from 'expo-clipboard';
import { ThemeProvider } from '../../theme';
import { ShareSheet } from '../ShareSheet';
import {
  getQuickShareTargets,
  shareFolderAsZip,
  shareTextToTarget,
} from '../../data/share-outgoing';
import { shareStoredFile } from '../../data/file-storage';
import { exportNoteAsPdf, shareNoteAsText } from '../../editor/export';
import type { Folder, FolderFile, Highlight } from '../../data/types';

jest.mock('@expo/vector-icons', () => {
  const actualReact = jest.requireActual<typeof import('react')>('react');
  const actualRN = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Feather: ({ name }: { name: string }) =>
      actualReact.createElement(actualRN.View, { testID: `feather-${name}` }),
  };
});

jest.mock('react-native-safe-area-context', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const defaultInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  const SafeAreaInsetsContext = React.createContext(defaultInsets);
  return {
    SafeAreaInsetsContext,
    useSafeAreaInsets: () => defaultInsets,
    SafeAreaProvider: ({ children }: { children: React.ReactNode }) => children,
  };
});

jest.mock('expo-clipboard', () => ({
  setStringAsync: jest.fn().mockResolvedValue(true),
}));

jest.mock('../../state/db-provider', () => ({
  getDB: jest.fn(() => ({})),
}));

jest.mock('../../data/share-outgoing', () => ({
  getQuickShareTargets: jest.fn().mockResolvedValue([
    {
      id: 'whatsapp',
      label: 'WhatsApp',
      packageName: 'com.whatsapp',
      icon: 'message-circle',
      accentColor: '#25D366',
    },
    {
      id: 'telegram',
      label: 'Telegram',
      packageName: 'org.telegram.messenger',
      icon: 'send',
      accentColor: '#229ED9',
    },
    {
      id: 'system',
      label: 'More Apps',
      icon: 'share-2',
      accentColor: '#8B949E',
    },
  ]),
  shareTextToTarget: jest.fn().mockResolvedValue({ status: 'shared' }),
  shareFolderAsZip: jest.fn().mockResolvedValue({ status: 'shared' }),
}));

jest.mock('../../data/file-storage', () => ({
  formatFileSize: jest.fn(() => '2.0 MB'),
  shareStoredFile: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../../editor/export', () => ({
  buildExportMarkdown: jest.fn(() => 'Annotated Markdown'),
  buildNoteReadableShareText: jest.fn(() => 'Readable Note Text'),
  exportNoteAsHtml: jest.fn().mockResolvedValue({ status: 'shared' }),
  exportNoteAsMarkdown: jest.fn().mockResolvedValue({ status: 'shared' }),
  exportNoteAsPdf: jest.fn().mockResolvedValue({ status: 'shared' }),
  sanitizeFilename: jest.fn((t: string) => t || 'untitled'),
  shareNoteAsText: jest.fn().mockResolvedValue({ status: 'shared' }),
}));

function renderWithTheme(ui: React.ReactElement) {
  return render(<ThemeProvider mode="dark">{ui}</ThemeProvider>);
}

describe('ShareSheet', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders WhatsApp, Telegram, More Apps, and Copy targets for a Markdown note and supports format switching', async () => {
    const onClose = jest.fn();
    const onFeedback = jest.fn();
    const highlights: Highlight[] = [
      {
        id: 'h1',
        noteId: 'n1',
        color: 'yellow',
        comment: 'Check proof',
        exact: 'Invariant',
        prefix: '',
        suffix: '',
        createdAt: 1,
      },
    ];

    const { getByText, getByLabelText } = await renderWithTheme(
      <ShareSheet
        visible={true}
        payload={{
          kind: 'note',
          note: {
            id: 'n1',
            title: 'Lecture 1',
            format: 'markdown',
            content: '# Lecture 1\n\nInvariant holds.',
          },
          highlights,
        }}
        onClose={onClose}
        onFeedback={onFeedback}
      />,
    );

    await waitFor(() => {
      expect(getByLabelText('Share via WhatsApp')).toBeTruthy();
      expect(getByLabelText('Share via Telegram')).toBeTruthy();
      expect(getByLabelText('Share via More Apps')).toBeTruthy();
      expect(getByLabelText('Copy to clipboard')).toBeTruthy();
    });
    expect(getQuickShareTargets).toHaveBeenCalledTimes(1);

    // Copy action in default Message Text mode copies readable text
    await fireEvent.press(getByLabelText('Copy to clipboard'));
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith('Readable Note Text');

    // Send default Message Text directly to WhatsApp
    await fireEvent.press(getByLabelText('Share via WhatsApp'));
    expect(shareNoteAsText).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'n1', title: 'Lecture 1' }),
      highlights,
      expect.objectContaining({ id: 'whatsapp', packageName: 'com.whatsapp' }),
    );
    expect(onClose).toHaveBeenCalledTimes(2);

    // Switch format to PDF and send to Telegram
    await fireEvent.press(getByText('PDF Document (.pdf)'));
    await fireEvent.press(getByLabelText('Share via Telegram'));
    expect(exportNoteAsPdf).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'n1' }),
      expect.anything(),
      expect.objectContaining({
        highlights,
        target: expect.objectContaining({ id: 'telegram' }),
      }),
    );

    // Copy action in PDF mode copies annotated Markdown
    await fireEvent.press(getByLabelText('Copy to clipboard'));
    expect(Clipboard.setStringAsync).toHaveBeenLastCalledWith('Annotated Markdown');
  });

  it('shares stored files and folder ZIPs directly to selected apps', async () => {
    const file: FolderFile = {
      id: 'f1',
      folderId: null,
      name: 'Slides',
      fileKind: 'powerpoint',
      extension: '.pptx',
      mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      localUri: 'file:///mock-docs/slides.pptx',
      sizeBytes: 2048,
      createdAt: 1,
      updatedAt: 1,
    };

    const { getByLabelText, getByText } = await renderWithTheme(
      <ShareSheet
        visible={true}
        payload={{ kind: 'file', file }}
        onClose={jest.fn()}
        onFeedback={jest.fn()}
      />,
    );

    await waitFor(() => {
      expect(getByText('Share "Slides.pptx"')).toBeTruthy();
      expect(getByLabelText('Share via WhatsApp')).toBeTruthy();
    });

    await fireEvent.press(getByLabelText('Share via WhatsApp'));
    expect(shareStoredFile).toHaveBeenCalledWith(
      file,
      expect.objectContaining({ id: 'whatsapp' }),
    );

    const folder: Folder = {
      id: 'dir1',
      parentId: null,
      name: 'CS202',
      createdAt: 1,
      updatedAt: 1,
    };
    const folderView = await renderWithTheme(
      <ShareSheet
        visible={true}
        payload={{ kind: 'folder', folder }}
        onClose={jest.fn()}
        onFeedback={jest.fn()}
      />,
    );
    await waitFor(() => {
      expect(folderView.getByLabelText('Share via Telegram')).toBeTruthy();
    });
    await fireEvent.press(folderView.getByLabelText('Share via Telegram'));
    expect(shareFolderAsZip).toHaveBeenCalledWith(
      expect.anything(),
      folder,
      expect.objectContaining({ id: 'telegram' }),
    );
  });

  it('shares quote text payloads cleanly', async () => {
    const { getByLabelText, getByText } = await renderWithTheme(
      <ShareSheet
        visible={true}
        payload={{
          kind: 'text',
          title: 'Share selected quote',
          text: '"Important theorem"',
        }}
        onClose={jest.fn()}
      />,
    );

    await waitFor(() => {
      expect(getByText('"Important theorem"')).toBeTruthy();
      expect(getByLabelText('Share via WhatsApp')).toBeTruthy();
    });
    await fireEvent.press(getByLabelText('Share via WhatsApp'));
    expect(shareTextToTarget).toHaveBeenCalledWith({
      title: 'Share selected quote',
      text: '"Important theorem"',
      target: expect.objectContaining({ id: 'whatsapp' }),
    });
  });
});
