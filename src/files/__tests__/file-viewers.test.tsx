import React from 'react';
import { Platform } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { strToU8, zipSync } from 'fflate';
import { ThemeProvider } from '../../theme';
import type { FolderFile } from '../../data/types';
import { readStoredFileBytes } from '../../data/file-storage';
import { PptxViewer } from '../PptxViewer';
import { WordViewer } from '../WordViewer';
import { XlsxViewer } from '../XlsxViewer';
import { ImageViewer } from '../ImageViewer';
import { OfficeFallbackView } from '../OfficeFallbackView';
import { useWebBlobUrl } from '../../hooks/useWebBlobUrl';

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

jest.mock('react-native-webview', () => {
  const actualReact = jest.requireActual<typeof import('react')>('react');
  const actualRN = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    WebView: ({ source }: { source?: { html?: string } }) =>
      actualReact.createElement(actualRN.Text, {
        testID: 'mock-webview-html',
        children: source?.html ?? '',
      }),
  };
});

jest.mock('../../data/file-storage', () => ({
  readStoredFileBytes: jest.fn(),
  openFileWithExternalApp: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../../hooks/useWebBlobUrl', () => ({
  useWebBlobUrl: jest.fn(() => ({
    url: 'file:///mock-docs/photo.png',
    loading: false,
    error: null,
  })),
}));

const mockReadStoredFileBytes = readStoredFileBytes as jest.MockedFunction<
  typeof readStoredFileBytes
>;
const mockUseWebBlobUrl = useWebBlobUrl as jest.MockedFunction<
  typeof useWebBlobUrl
>;

function makeFile(overrides: Partial<FolderFile> = {}): FolderFile {
  return {
    id: 'file-1',
    folderId: null,
    name: 'Lecture 1',
    fileKind: 'powerpoint',
    extension: '.pptx',
    mimeType:
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    localUri: 'file:///mock-docs/mindbox-files/lecture.pptx',
    sizeBytes: 2048,
    createdAt: 1000,
    updatedAt: 1000,
    ...overrides,
  };
}

function buildMinimalPptx(): Uint8Array {
  return zipSync({
    'ppt/presentation.xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8"?>
<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <p:sldIdLst>
    <p:sldId id="256" r:id="rId1"/>
    <p:sldId id="257" r:id="rId2"/>
  </p:sldIdLst>
</p:presentation>`,
    ),
    'ppt/_rels/presentation.xml.rels': strToU8(
      `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide2.xml"/>
</Relationships>`,
    ),
    'ppt/slides/slide1.xml': strToU8(
      `<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>Intro Slide</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld>
</p:sld>`,
    ),
    'ppt/slides/slide2.xml': strToU8(
      `<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>Second Slide</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld>
</p:sld>`,
    ),
  });
}

function buildMinimalXlsx(): Uint8Array {
  return zipSync({
    'xl/workbook.xml': strToU8(
      `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Grades" sheetId="1" r:id="rId1"/>
    <sheet name="Schedule" sheetId="2" r:id="rId2"/>
  </sheets>
</workbook>`,
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
</Relationships>`,
    ),
    'xl/worksheets/sheet1.xml': strToU8(
      `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    <row r="1"><c r="A1" t="inlineStr"><is><t>Student</t></is></c><c r="B1" t="inlineStr"><is><t>Score</t></is></c></row>
    <row r="2"><c r="A2" t="inlineStr"><is><t>Ada</t></is></c><c r="B2"><v>99</v></c></row>
  </sheetData>
</worksheet>`,
    ),
    'xl/worksheets/sheet2.xml': strToU8(
      `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    <row r="1"><c r="A1" t="inlineStr"><is><t>Week 1</t></is></c></row>
  </sheetData>
</worksheet>`,
    ),
  });
}

function buildMinimalDocx(): Uint8Array {
  return zipSync({
    'word/document.xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p>
      <w:pPr><w:pStyle w:val="Heading1"/></w:pPr>
      <w:r><w:t>Chapter 1 Overview</w:t></w:r>
    </w:p>
    <w:p>
      <w:r><w:t>Smart City architecture specification.</w:t></w:r>
    </w:p>
  </w:body>
</w:document>`,
    ),
  });
}

function renderWithTheme(ui: React.ReactElement) {
  return render(<ThemeProvider mode="dark">{ui}</ThemeProvider>);
}

describe('Office & Media Viewers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('renders PptxViewer slide canvas, navigates slides, toggles scroll mode, and zooms cleanly', async () => {
    const origOs = Platform.OS;
    Platform.OS = 'android';
    mockReadStoredFileBytes.mockResolvedValueOnce(buildMinimalPptx());

    try {
      const file = makeFile();
      const { getByText, getByLabelText, getByTestId } = await renderWithTheme(
        <PptxViewer file={file} />,
      );

      expect(mockReadStoredFileBytes).toHaveBeenCalledWith(file.localUri);
      await waitFor(
        () => {
          expect(getByText('Slide 1 / 2')).toBeTruthy();
          expect(getByTestId('mock-webview-html').props.children).toContain(
            'Intro Slide',
          );
        },
        { timeout: 4000 },
      );

      await fireEvent.press(getByLabelText('Next slide'));
      expect(getByText('Slide 2 / 2')).toBeTruthy();
      expect(getByTestId('mock-webview-html').props.children).toContain(
        'Second Slide',
      );

      await fireEvent.press(getByLabelText('Zoom in'));
      expect(getByText('125%')).toBeTruthy();

      await fireEvent.press(getByLabelText('Switch to scroll view'));
      const scrollHtml = getByTestId('mock-webview-html').props.children as string;
      expect(scrollHtml).toContain('Intro Slide');
      expect(scrollHtml).toContain('Second Slide');
    } finally {
      Platform.OS = origOs;
    }
  });

  it('renders WordViewer docx content, toggles theme mode, zooms, and opens outline', async () => {
    const origOs = Platform.OS;
    Platform.OS = 'android';
    mockReadStoredFileBytes.mockResolvedValueOnce(buildMinimalDocx());

    try {
      const file = makeFile({
        id: 'docx-1',
        name: 'Chapters_1-3',
        fileKind: 'word',
        extension: '.docx',
        mimeType:
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        localUri: 'file:///mock-docs/chapters.docx',
      });
      const { getByText, getByLabelText, getByTestId } = await renderWithTheme(
        <WordViewer file={file} />,
      );

      expect(mockReadStoredFileBytes).toHaveBeenCalledWith(file.localUri);
      await waitFor(
        () => {
          const html = getByTestId('mock-webview-html').props.children as string;
          expect(html).toContain('Chapter 1 Overview');
          expect(html).toContain('Smart City architecture specification.');
        },
        { timeout: 4000 },
      );

      await fireEvent.press(getByLabelText('Zoom in'));
      expect(getByText('125%')).toBeTruthy();

      await fireEvent.press(getByLabelText('Switch to Theme mode'));
      await fireEvent.press(getByLabelText('Open document outline'));
      expect(getByText('Chapter 1 Overview')).toBeTruthy();
    } finally {
      Platform.OS = origOs;
    }
  });

  it('displays fallback on legacy binary .doc file in WordViewer', async () => {
    mockReadStoredFileBytes.mockResolvedValueOnce(
      new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
    );

    const { getByText } = await renderWithTheme(
      <WordViewer
        file={makeFile({
          id: 'doc-legacy',
          name: 'Legacy.doc',
          fileKind: 'word',
          extension: '.doc',
          localUri: 'file:///mock-docs/legacy.doc',
        })}
      />,
    );

    await waitFor(
      () => {
        expect(getByText('Legacy.doc')).toBeTruthy();
        expect(getByText('Open with App')).toBeTruthy();
      },
      { timeout: 4000 },
    );
  });

  it('displays fallback on corrupt pptx deck', async () => {
    mockReadStoredFileBytes.mockResolvedValueOnce(
      new Uint8Array([0x50, 0x4b, 0x00, 0x00]),
    );

    const { getByText } = await renderWithTheme(
      <PptxViewer
        file={makeFile({
          id: 'file-bad',
          name: 'Broken.pptx',
          localUri: 'file:///mock-docs/broken.pptx',
        })}
      />,
    );

    await waitFor(
      () => {
        expect(getByText('Broken.pptx')).toBeTruthy();
        expect(getByText('Open with App')).toBeTruthy();
      },
      { timeout: 4000 },
    );
  });

  it('switches sheets and applies debounced filter in XlsxViewer', async () => {
    const origOs = Platform.OS;
    Platform.OS = 'android';
    mockReadStoredFileBytes.mockResolvedValueOnce(buildMinimalXlsx());

    try {
      const { getByText, getByLabelText, getByTestId } = await renderWithTheme(
        <XlsxViewer
          file={makeFile({
            id: 'xlsx-1',
            name: 'Scores',
            fileKind: 'excel',
            extension: '.xlsx',
            localUri: 'file:///mock-docs/scores.xlsx',
          })}
        />,
      );

      await waitFor(() => {
        expect(getByText('Grades')).toBeTruthy();
        expect(getByText('Schedule')).toBeTruthy();
      });

      expect(getByTestId('mock-webview-html').props.children).toContain('Ada');

      jest.useFakeTimers();
      await fireEvent.changeText(getByLabelText('Filter spreadsheet rows'), 'Week');
      await act(async () => {
        jest.advanceTimersByTime(250);
      });

      await fireEvent.press(getByLabelText('Sheet Schedule'));
      expect(getByTestId('mock-webview-html').props.children).toContain('Week 1');
    } finally {
      Platform.OS = origOs;
    }
  });

  it('renders ImageViewer zoom controls and fallback error when blob fails', async () => {
    const imgFile = makeFile({
      id: 'img-1',
      name: 'Diagram',
      fileKind: 'image',
      extension: '.png',
      mimeType: 'image/png',
      localUri: 'file:///mock-docs/diagram.png',
    });

    const { getByText, getByLabelText, rerender } = await renderWithTheme(
      <ImageViewer file={imgFile} />,
    );

    expect(getByText('100%')).toBeTruthy();
    await fireEvent.press(getByLabelText('Zoom in'));
    expect(getByText('150%')).toBeTruthy();

    mockUseWebBlobUrl.mockReturnValueOnce({
      url: null,
      loading: false,
      error: 'Missing image file',
    });
    await rerender(
      <ThemeProvider mode="dark">
        <ImageViewer file={{ ...imgFile, id: 'img-2' }} />
      </ThemeProvider>,
    );

    expect(getByText('Missing image file')).toBeTruthy();
    expect(getByText('Diagram.png')).toBeTruthy();
  });

  it('formats subtitle without duplicate extension in OfficeFallbackView', async () => {
    const { getByText } = await renderWithTheme(
      <OfficeFallbackView
        file={makeFile({ name: 'Notes.pptx', extension: '.pptx' })}
        message="Unable to preview"
      />,
    );

    expect(getByText('Notes.pptx')).toBeTruthy();
    expect(getByText('Unable to preview')).toBeTruthy();
  });
});
