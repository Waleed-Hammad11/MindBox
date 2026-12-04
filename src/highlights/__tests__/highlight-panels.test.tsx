import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { Highlight } from '../../data/types';
import type { MatchedHighlight } from '../matcher';
import { NotesPanel } from '../NotesPanel';
import { HighlightPopup } from '../HighlightPopup';
import { SelectionToolbar } from '../SelectionToolbar';
import { Toast, type ToastTone } from '../../components/Toast';
import { ThemeProvider } from '../../theme';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

jest.mock('@expo/vector-icons', () => {
  const actualReact = jest.requireActual<typeof import('react')>('react');
  const actualRN = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Feather: ({ name }: { name: string }) =>
      actualReact.createElement(actualRN.View, { testID: `feather-${name}` }),
  };
});

function makeHighlight(overrides: Partial<Highlight> = {}): Highlight {
  return {
    id: 'hl-1',
    noteId: 'note-1',
    color: 'yellow',
    comment: 'Important definition',
    exact: 'spaced repetition',
    prefix: 'Use ',
    suffix: ' daily',
    createdAt: 1700000000000,
    ...overrides,
  };
}

function makeMatched(
  highlight: Highlight,
  found = true,
): MatchedHighlight {
  return {
    highlight,
    start: found ? 4 : -1,
    end: found ? 4 + highlight.exact.length : -1,
    found,
  };
}

function renderWithTheme(ui: React.ReactElement) {
  return render(<ThemeProvider mode="dark">{ui}</ThemeProvider>);
}

describe('NotesPanel', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('renders unsupportedInOriginal notice and switches to Reading view', async () => {
    const onSwitchToReading = jest.fn();
    const onClose = jest.fn();
    const hl = makeHighlight();

    await renderWithTheme(
      <NotesPanel
        visible={true}
        items={[makeMatched(hl, true)]}
        onGoTo={jest.fn()}
        onEdit={jest.fn()}
        onOpenEditor={jest.fn()}
        onDelete={jest.fn()}
        onCopyAllNotes={jest.fn()}
        onClose={onClose}
        unsupportedInOriginal={true}
        onSwitchToReading={onSwitchToReading}
      />,
    );

    expect(
      screen.getByText(/Original layout hides inline highlights/i),
    ).toBeTruthy();

    await fireEvent.press(screen.getByText('Switch to Reading'));
    expect(onSwitchToReading).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Go to (Reading)')).toBeTruthy();
  });

  it('invokes Go to, Edit, Delete, and Copy All callbacks', async () => {
    const onGoTo = jest.fn();
    const onEdit = jest.fn();
    const onOpenEditor = jest.fn();
    const onDelete = jest.fn();
    const onCopyAllNotes = jest.fn();
    const onClose = jest.fn();
    const hl = makeHighlight({ id: 'hl-42' });

    await renderWithTheme(
      <NotesPanel
        visible={true}
        items={[makeMatched(hl, true)]}
        onGoTo={onGoTo}
        onEdit={onEdit}
        onOpenEditor={onOpenEditor}
        onDelete={onDelete}
        onCopyAllNotes={onCopyAllNotes}
        onClose={onClose}
      />,
    );

    await fireEvent.press(screen.getByText('Go to'));
    expect(onGoTo).toHaveBeenCalledWith('hl-42');
    expect(onClose).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByText('Edit'));
    expect(onEdit).toHaveBeenCalledWith(hl);

    await fireEvent.press(screen.getByText('Open'));
    expect(onOpenEditor).toHaveBeenCalledWith(hl);

    await fireEvent.press(screen.getByText('Delete'));
    expect(onDelete).toHaveBeenCalledWith('hl-42');

    jest.useFakeTimers();
    await fireEvent.press(screen.getByLabelText('Copy all highlights and comments'));
    expect(onCopyAllNotes).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Highlights copied as Markdown')).toBeTruthy();

    await act(async () => {
      jest.advanceTimersByTime(2000);
    });
    expect(screen.queryByText('Highlights copied as Markdown')).toBeNull();
  });
});

describe('Toast', () => {
  const toneIcons: Record<ToastTone, string> = {
    success: 'check',
    error: 'alert-circle',
    warning: 'alert-triangle',
    info: 'info',
  };

  it.each<ToastTone>(['success', 'error', 'warning', 'info'])(
    'renders %s tone with matching icon and message',
    async (tone) => {
      await renderWithTheme(
        <Toast
          visible={true}
          tone={tone}
          message={`Toast message for ${tone}`}
        />,
      );

      expect(screen.getByText(`Toast message for ${tone}`)).toBeTruthy();
      expect(screen.getByTestId(`feather-${toneIcons[tone]}`)).toBeTruthy();

      if (tone === 'error') {
        expect(screen.getByLabelText('Dismiss notification')).toBeTruthy();
      } else {
        expect(screen.queryByLabelText('Dismiss notification')).toBeNull();
      }
    },
  );

  it('calls onDismiss when error dismiss button is pressed', async () => {
    const onDismiss = jest.fn();
    await renderWithTheme(
      <Toast
        visible={true}
        tone="error"
        message="Failed to save note"
        onDismiss={onDismiss}
      />,
    );

    await fireEvent.press(screen.getByLabelText('Dismiss notification'));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('fires onAction callback when action button is pressed', async () => {
    const onAction = jest.fn();
    await renderWithTheme(
      <Toast
        visible={true}
        tone="success"
        message="Imported: lecture.pdf"
        actionLabel="Open"
        onAction={onAction}
      />,
    );

    await fireEvent.press(screen.getByLabelText('Open'));
    expect(onAction).toHaveBeenCalledTimes(1);
  });
});

describe('HighlightPopup & SelectionToolbar', () => {
  it('supports swatch selection, comment saving, full editor, and delete in HighlightPopup', async () => {
    const hl = makeHighlight({ id: 'hl-popup', color: 'yellow', comment: 'Initial' });
    const onChangeColor = jest.fn();
    const onSaveComment = jest.fn();
    const onOpenFullEditor = jest.fn();
    const onDelete = jest.fn();
    const onClose = jest.fn();

    await renderWithTheme(
      <HighlightPopup
        highlight={hl}
        onChangeColor={onChangeColor}
        onSaveComment={onSaveComment}
        onOpenFullEditor={onOpenFullEditor}
        onDelete={onDelete}
        onClose={onClose}
      />,
    );

    const yellowBtn = screen.getByLabelText('Set highlight Yellow');
    expect(yellowBtn.props.accessibilityState).toEqual({ selected: true });

    await fireEvent.press(screen.getByLabelText('Set highlight Blue'));
    expect(onChangeColor).toHaveBeenCalledWith('hl-popup', 'blue');

    await fireEvent.changeText(
      screen.getByPlaceholderText('Add a comment (Markdown & $math$ supported)...'),
      'Updated comment',
    );
    await fireEvent.press(screen.getByText('Save'));
    expect(onSaveComment).toHaveBeenCalledWith('hl-popup', 'Updated comment');
    expect(onClose).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByLabelText('Open full comment editor'));
    expect(onOpenFullEditor).toHaveBeenCalledWith(hl);

    await fireEvent.press(screen.getByLabelText('Delete highlight'));
    expect(onDelete).toHaveBeenCalledWith('hl-popup');
  });

  it('supports swatch selection and relabeled Copy button in SelectionToolbar', async () => {
    const onPickColor = jest.fn();
    const onComment = jest.fn();
    const onCopySelectionMd = jest.fn();
    const onDismiss = jest.fn();

    await renderWithTheme(
      <SelectionToolbar
        visible={true}
        onPickColor={onPickColor}
        onComment={onComment}
        onCopySelectionMd={onCopySelectionMd}
        onDismiss={onDismiss}
      />,
    );

    await fireEvent.press(screen.getByLabelText('Highlight Green'));
    expect(onPickColor).toHaveBeenCalledWith('green');

    await fireEvent.press(screen.getByLabelText('Highlight Pink'));
    expect(onPickColor).toHaveBeenCalledWith('pink');

    const copyText = screen.getByText('Copy');
    expect(copyText).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Copy selected text'));
    expect(onCopySelectionMd).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByLabelText('Add highlight comment'));
    expect(onComment).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByLabelText('Dismiss selection toolbar'));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
