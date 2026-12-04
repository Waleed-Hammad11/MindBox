import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import * as Clipboard from 'expo-clipboard';
import { ThemeProvider } from '../../theme';
import { ReaderTopBar } from '../ReaderTopBar';
import { SourceView, analyzeAndChunkSource } from '../SourceView';
import { TocPanel } from '../TocPanel';
import { ReaderWebView, type ReaderWebViewHandle } from '../ReaderWebView';
import type { TocHeading } from '../bridge';

const mockInjectJavaScript = jest.fn();
let latestWebViewProps: Record<string, unknown> | null = null;

jest.mock('@expo/vector-icons', () => ({
  Feather: () => null,
  Ionicons: () => null,
  MaterialCommunityIcons: () => null,
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  SafeAreaProvider: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock('expo-clipboard', () => ({
  setStringAsync: jest.fn(),
}));

jest.mock('react-native-webview', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  const RNActual = jest.requireActual<typeof import('react-native')>('react-native');

  const MockWebView = ReactActual.forwardRef<
    { injectJavaScript: jest.Mock },
    Record<string, unknown>
  >((props, ref) => {
    latestWebViewProps = props;
    ReactActual.useImperativeHandle(ref, () => ({
      injectJavaScript: mockInjectJavaScript,
    }));
    return ReactActual.createElement(RNActual.View, {
      testID: 'mock-native-webview',
    });
  });
  MockWebView.displayName = 'MockWebView';

  return { WebView: MockWebView };
});

function createDeferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function renderWithTheme(ui: React.ReactElement) {
  return render(<ThemeProvider mode="dark">{ui}</ThemeProvider>);
}

describe('ReaderTopBar', () => {
  function makeProps(
    overrides: Partial<React.ComponentProps<typeof ReaderTopBar>> = {},
  ): React.ComponentProps<typeof ReaderTopBar> {
    return {
      title: 'Test Note',
      progress: 0.4,
      viewMode: 'rendered',
      onToggleViewMode: jest.fn(),
      isHtmlNote: false,
      htmlMode: 'interactive',
      onChangeHtmlMode: jest.fn(),
      sourceLineCount: 42,
      onBack: jest.fn(),
      onOpenToc: jest.fn(),
      highlightCount: 0,
      onOpenNotes: jest.fn(),
      onEdit: jest.fn(),
      onMoveNote: jest.fn(),
      onDeleteNote: jest.fn(),
      fontSize: 100,
      onFontSmaller: jest.fn(),
      onFontReset: jest.fn(),
      onFontBigger: jest.fn(),
      direction: 'auto',
      onCycleDirection: jest.fn(),
      onSelectDirection: jest.fn(),
      themeMode: 'dark',
      onSelectTheme: jest.fn(),
      onCopyMarkdown: jest.fn(),
      onCopySource: jest.fn(),
      onExportMarkdown: jest.fn(),
      onExportHtml: jest.fn(),
      onExportPdf: jest.fn(),
      ...overrides,
    };
  }

  it('renders [ Original | Source ] without Reading tab for interactive HTML notes and hides 0-highlight pill', async () => {
    const { getByText, queryByText, queryByLabelText } = await renderWithTheme(
      <ReaderTopBar
        {...makeProps({
          isHtmlNote: true,
          htmlMode: 'interactive',
          highlightCount: 0,
        })}
      />,
    );

    expect(getByText('Original')).toBeTruthy();
    expect(getByText('Source')).toBeTruthy();
    expect(queryByText('Reading')).toBeNull();
    expect(queryByLabelText(/Open highlights panel/)).toBeNull();
  });

  it('shows highlights pill on HTML note when highlightCount > 0', async () => {
    const { getByLabelText } = await renderWithTheme(
      <ReaderTopBar
        {...makeProps({
          isHtmlNote: true,
          htmlMode: 'interactive',
          highlightCount: 3,
        })}
      />,
    );

    expect(getByLabelText('Open highlights panel, 3 saved')).toBeTruthy();
  });

  it('renders [ Reading | Source ] and highlights pill for Markdown notes', async () => {
    const { getByText, queryByText, getByLabelText } = await renderWithTheme(
      <ReaderTopBar
        {...makeProps({
          isHtmlNote: false,
          highlightCount: 0,
        })}
      />,
    );

    expect(getByText('Reading')).toBeTruthy();
    expect(getByText('Source')).toBeTruthy();
    expect(queryByText('Original')).toBeNull();
    expect(getByLabelText('Open highlights panel')).toBeTruthy();
  });

  it('reflects htmlMode === "reader" on legacy HTML notes with Reading, Original, and Source tabs', async () => {
    const { getByText, getAllByRole } = await renderWithTheme(
      <ReaderTopBar
        {...makeProps({
          isHtmlNote: true,
          htmlMode: 'reader',
          viewMode: 'rendered',
        })}
      />,
    );

    expect(getByText('Reading')).toBeTruthy();
    expect(getByText('Original')).toBeTruthy();
    expect(getByText('Source')).toBeTruthy();

    const tabs = getAllByRole('tab');
    expect(tabs).toHaveLength(3);
    expect(tabs[0].props.accessibilityState).toEqual({ selected: true });
  });

  it('opens Appearance, Overflow, and Export menus cleanly', async () => {
    const props = makeProps({ title: 'Architecture' });
    const { getByLabelText, getByText, queryByText } = await renderWithTheme(
      <ReaderTopBar {...props} />,
    );

    // Appearance panel
    await fireEvent.press(getByLabelText('Appearance settings'));
    expect(getByText('Text Size')).toBeTruthy();
    expect(getByText('100%')).toBeTruthy();
    expect(getByLabelText('Decrease font size')).toBeTruthy();
    expect(getByLabelText('Increase font size')).toBeTruthy();

    // Overflow popover menu (automatically closes Appearance)
    await fireEvent.press(getByLabelText('More reader options'));
    expect(queryByText('Text Size')).toBeNull();
    expect(getByText('Edit')).toBeTruthy();
    expect(getByText('Move to folder')).toBeTruthy();
    expect(getByText('Delete')).toBeTruthy();
    expect(getByText('Export...')).toBeTruthy();

    // Export sheet
    await fireEvent.press(getByText('Export...'));
    expect(getByText('Export "Architecture"')).toBeTruthy();
    expect(getByText('Markdown (.md)')).toBeTruthy();
    expect(getByText('HTML (.html)')).toBeTruthy();
    expect(getByText('PDF (.pdf)')).toBeTruthy();

    await fireEvent.press(getByText('PDF (.pdf)'));
    expect(props.onExportPdf).toHaveBeenCalledTimes(1);
  });
});

describe('SourceView', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('splits a 30_000-char single line into multiple sub-line chunks and renders Long line badge', async () => {
    const longLine = 'x'.repeat(30_000);
    const { meta, chunks } = analyzeAndChunkSource(longLine);

    expect(meta.lineCount).toBe(1);
    expect(meta.hasVeryLongLine).toBe(true);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks).toHaveLength(3);
    expect(chunks.map((c) => c.text).join('')).toBe(longLine);

    const { getByText } = await renderWithTheme(
      <SourceView content={longLine} fontSize={100} direction="auto" />,
    );

    expect(getByText(/1 line/)).toBeTruthy();
    expect(getByText('Long line (>4K)')).toBeTruthy();
  });

  it('toggles line wrapping with the Wrap switch', async () => {
    const { getByRole } = await renderWithTheme(
      <SourceView content={'line 1\nline 2'} fontSize={100} direction="ltr" />,
    );

    const wrapSwitch = getByRole('switch', { name: 'Wrap long lines' });
    expect(wrapSwitch.props.accessibilityState).toEqual({ checked: true });

    await fireEvent.press(wrapSwitch);
    expect(
      getByRole('switch', { name: 'Wrap long lines' }).props.accessibilityState,
    ).toEqual({ checked: false });

    await fireEvent.press(getByRole('switch', { name: 'Wrap long lines' }));
    expect(
      getByRole('switch', { name: 'Wrap long lines' }).props.accessibilityState,
    ).toEqual({ checked: true });
  });

  it('waits for Clipboard.setStringAsync resolution and does not show Copied on failure', async () => {
    const setStringMock = Clipboard.setStringAsync as jest.MockedFunction<
      typeof Clipboard.setStringAsync
    >;

    const firstCopy = createDeferred<boolean>();
    setStringMock.mockReturnValueOnce(firstCopy.promise);

    const { getByLabelText, getByText, queryByText } = await renderWithTheme(
      <SourceView content="raw markdown" fontSize={100} direction="auto" />,
    );

    await fireEvent.press(getByLabelText('Copy full source'));
    expect(setStringMock).toHaveBeenCalledWith('raw markdown');
    // Still pending -> must not show "Copied" yet
    expect(queryByText('Copied')).toBeNull();
    expect(getByText('Copy Full Source')).toBeTruthy();

    // Failed copy (returns false) must not show "Copied"
    await act(async () => {
      firstCopy.resolve(false);
    });
    expect(queryByText('Copied')).toBeNull();

    // Rejected copy must not show "Copied"
    const failedCopy = createDeferred<boolean>();
    setStringMock.mockReturnValueOnce(failedCopy.promise);
    await fireEvent.press(getByLabelText('Copy full source'));
    await act(async () => {
      failedCopy.reject(new Error('Clipboard unavailable'));
    });
    expect(queryByText('Copied')).toBeNull();

    // Successful copy shows "Copied" only after resolution
    const successCopy = createDeferred<boolean>();
    setStringMock.mockReturnValueOnce(successCopy.promise);
    await fireEvent.press(getByLabelText('Copy full source'));
    expect(queryByText('Copied')).toBeNull();

    await act(async () => {
      successCopy.resolve(true);
    });
    await waitFor(() => {
      expect(getByText('Copied')).toBeTruthy();
    });
  });
});

describe('TocPanel', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('renders duplicate heading IDs without React key collision warnings', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const headings: TocHeading[] = [
      { id: 'overview', level: 1, text: 'Overview Alpha' },
      { id: 'overview', level: 2, text: 'Overview Beta' },
    ];

    const { getByText } = await renderWithTheme(
      <TocPanel
        visible={true}
        headings={headings}
        activeHeadingId={null}
        onSelectHeading={jest.fn()}
        onCopySection={jest.fn()}
        onClose={jest.fn()}
      />,
    );

    expect(getByText('Overview Alpha')).toBeTruthy();
    expect(getByText('Overview Beta')).toBeTruthy();

    const duplicateKeyLogged = errorSpy.mock.calls.some((args) =>
      args.some(
        (arg) =>
          typeof arg === 'string' &&
          arg.toLowerCase().includes('two children with the same key'),
      ),
    );
    expect(duplicateKeyLogged).toBe(false);
  });

  it('filters headings by depth 1/2/3, collapses/expands sections, and invokes select callback', async () => {
    const onSelectHeading = jest.fn();
    const onClose = jest.fn();
    const headings: TocHeading[] = [
      { id: 'h-1', level: 1, text: 'Chapter 1' },
      { id: 'h-2', level: 2, text: 'Section 1.1' },
      { id: 'h-3', level: 3, text: 'Detail 1.1.1' },
    ];

    const { getByText, queryByText, getByLabelText } = await renderWithTheme(
      <TocPanel
        visible={true}
        headings={headings}
        activeHeadingId="h-2"
        onSelectHeading={onSelectHeading}
        onCopySection={jest.fn()}
        onClose={onClose}
      />,
    );

    expect(getByText('Chapter 1')).toBeTruthy();
    expect(getByText('Section 1.1')).toBeTruthy();
    expect(getByText('Detail 1.1.1')).toBeTruthy();

    // Depth filter 1
    await fireEvent.press(getByLabelText('Show headings up to level 1'));
    expect(getByText('Chapter 1')).toBeTruthy();
    expect(queryByText('Section 1.1')).toBeNull();
    expect(queryByText('Detail 1.1.1')).toBeNull();

    // Depth filter 2
    await fireEvent.press(getByLabelText('Show headings up to level 2'));
    expect(getByText('Chapter 1')).toBeTruthy();
    expect(getByText('Section 1.1')).toBeTruthy();
    expect(queryByText('Detail 1.1.1')).toBeNull();

    // Depth filter 3
    await fireEvent.press(getByLabelText('Show headings up to level 3'));
    expect(getByText('Detail 1.1.1')).toBeTruthy();

    // Collapse Chapter 1 -> hides children
    await fireEvent.press(getByLabelText('Collapse Chapter 1'));
    expect(queryByText('Section 1.1')).toBeNull();
    expect(queryByText('Detail 1.1.1')).toBeNull();

    // Expand Chapter 1 -> restores children
    await fireEvent.press(getByLabelText('Expand Chapter 1'));
    expect(getByText('Section 1.1')).toBeTruthy();
    expect(getByText('Detail 1.1.1')).toBeTruthy();

    // Select heading -> calls onSelectHeading & onClose
    await fireEvent.press(getByLabelText('Section 1.1'));
    expect(onSelectHeading).toHaveBeenCalledWith('h-2');
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('ReaderWebView', () => {
  beforeEach(() => {
    mockInjectJavaScript.mockClear();
    latestWebViewProps = null;
  });

  it('sendMessage escapes U+2028 and U+2029 line/paragraph separators', async () => {
    const ref = React.createRef<ReaderWebViewHandle>();
    await renderWithTheme(
      <ReaderWebView
        ref={ref}
        html="<p>Hello</p>"
        onMessage={jest.fn()}
        renderId="r-1"
      />,
    );

    ref.current?.sendMessage({
      type: 'SCROLL_TO_HEADING',
      headingId: 'head\u2028line\u2029para',
    });

    expect(mockInjectJavaScript).toHaveBeenCalledTimes(1);
    const injected = mockInjectJavaScript.mock.calls[0][0] as string;
    expect(injected).toContain('\\u2028');
    expect(injected).toContain('\\u2029');
    expect(injected).not.toContain('\u2028');
    expect(injected).not.toContain('\u2029');
  });

  it('filters out native messages with mismatched renderId and forwards matching ones', async () => {
    const onMessage = jest.fn();
    await renderWithTheme(
      <ReaderWebView
        html="<p>Hello</p>"
        onMessage={onMessage}
        renderId="render-2"
      />,
    );

    const nativeOnMessage = latestWebViewProps?.onMessage as (event: {
      nativeEvent: { data: string };
    }) => void;

    nativeOnMessage({
      nativeEvent: {
        data: JSON.stringify({ type: 'READY', renderId: 'render-1' }),
      },
    });
    expect(onMessage).not.toHaveBeenCalled();

    nativeOnMessage({
      nativeEvent: {
        data: JSON.stringify({ type: 'READY', renderId: 'render-2' }),
      },
    });
    expect(onMessage).toHaveBeenCalledTimes(1);
    expect(onMessage).toHaveBeenCalledWith({
      type: 'READY',
      renderId: 'render-2',
    });
  });

  it('invokes onLoadError on native onRenderProcessGone and onError', async () => {
    const onLoadError = jest.fn();
    await renderWithTheme(
      <ReaderWebView
        html="<p>Hello</p>"
        onMessage={jest.fn()}
        onLoadError={onLoadError}
      />,
    );

    const onRenderProcessGone = latestWebViewProps?.onRenderProcessGone as (e: {
      nativeEvent: { didCrash: boolean };
    }) => void;
    const onError = latestWebViewProps?.onError as (e: {
      nativeEvent: { description: string };
    }) => void;

    onRenderProcessGone({ nativeEvent: { didCrash: true } });
    expect(onLoadError).toHaveBeenCalledWith('Document renderer crashed.');

    onRenderProcessGone({ nativeEvent: { didCrash: false } });
    expect(onLoadError).toHaveBeenCalledWith(
      'Document renderer was terminated by the system.',
    );

    onError({ nativeEvent: { description: 'Failed to load frame' } });
    expect(onLoadError).toHaveBeenCalledWith('Failed to load frame');
  });
});
