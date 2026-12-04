import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { ThemeProvider } from '../../theme';
import { FakeDB } from '../../data/fake-db';
import { getFolderDeleteSummary } from '../../data/folder-summary';
import { Breadcrumb } from '../Breadcrumb';
import { ErrorBoundary } from '../ErrorBoundary';
import { SearchBar } from '../SearchBar';
import { ConfirmDialog } from '../ConfirmDialog';
import { ActionMenu } from '../ActionMenu';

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

function renderWithTheme(ui: React.ReactElement) {
  return render(<ThemeProvider mode="dark">{ui}</ThemeProvider>);
}

describe('Shared UI Flows, ErrorBoundary & Folder Summary', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('catches render errors in ErrorBoundary and supports Try Again and Back to Home recovery', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    let shouldThrow = true;
    const onGoHome = jest.fn();
    const onReset = jest.fn();

    function UnstableChild() {
      if (shouldThrow) {
        throw new Error('Synthetic viewer failure');
      }
      return (
        <View>
          <Text>Recovered View</Text>
        </View>
      );
    }

    const { getByText, getByLabelText } = await renderWithTheme(
      <ErrorBoundary
        fallbackTitle="Viewer crashed"
        onReset={onReset}
        onGoHome={onGoHome}
      >
        <UnstableChild />
      </ErrorBoundary>,
    );

    expect(getByText('Viewer crashed')).toBeTruthy();
    expect(getByText('Synthetic viewer failure')).toBeTruthy();

    await fireEvent.press(getByLabelText('Back to Home'));
    expect(onGoHome).toHaveBeenCalledTimes(1);

    shouldThrow = false;
    await fireEvent.press(getByLabelText('Try Again'));
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(getByText('Recovered View')).toBeTruthy();
  });

  it('computes accurate recursive folder delete summary', async () => {
    const db = new FakeDB();
    await db.initialize();

    const empty = await db.createFolder('Empty', null);
    expect(await getFolderDeleteSummary(db, empty)).toBe(
      'This folder is empty. This cannot be undone.',
    );

    const parent = await db.createFolder('Course', null);
    const child = await db.createFolder('Week 1', parent.id);
    const note = await db.createNote('Syllabus', 'markdown', child.id);
    await db.createHighlight({
      noteId: note.id,
      color: 'yellow',
      comment: null,
      exact: 'Exam',
      prefix: '',
      suffix: '',
    });
    await db.createFile({
      folderId: parent.id,
      name: 'slides.pptx',
      fileKind: 'powerpoint',
      extension: '.pptx',
      mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      localUri: 'file:///docs/slides.pptx',
      sizeBytes: 100,
    });

    const summary = await getFolderDeleteSummary(db, parent);
    expect(summary).toContain('1 subfolder');
    expect(summary).toContain('1 note');
    expect(summary).toContain('1 file');
    expect(summary).toContain('1 highlight');
  });

  it('renders SearchBar RTL text direction and clears query cleanly', async () => {
    const onChangeText = jest.fn();
    const onClear = jest.fn();
    const { getByLabelText, getByRole } = await renderWithTheme(
      <SearchBar value="محاضرة" onChangeText={onChangeText} onClear={onClear} />,
    );

    const input = getByRole('search');
    expect(input.props.style).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ writingDirection: 'rtl', textAlign: 'right' }),
      ]),
    );

    await fireEvent.press(getByLabelText('Clear search'));
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it('renders ConfirmDialog and ActionMenu with callbacks and dismissal', async () => {
    const onConfirm = jest.fn();
    const onCancel = jest.fn();
    const { getByText, getByLabelText } = await renderWithTheme(
      <>
        <ConfirmDialog
          visible={true}
          title="Delete item?"
          message="Permanent action."
          confirmLabel="Remove"
          onConfirm={onConfirm}
          onCancel={onCancel}
        />
        <ActionMenu
          visible={true}
          title="Options"
          items={[
            { label: 'Rename', icon: 'edit-2', onPress: jest.fn() },
            { label: 'Delete', icon: 'trash-2', onPress: jest.fn(), destructive: true },
          ]}
          onClose={jest.fn()}
        />
      </>,
    );

    expect(getByText('Delete item?')).toBeTruthy();
    await fireEvent.press(getByLabelText('Cancel'));
    expect(onCancel).toHaveBeenCalledTimes(1);
    await fireEvent.press(getByLabelText('Remove'));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(getByText('Rename')).toBeTruthy();
  });

  it('enforces flexGrow: 0 and flexShrink: 0 on Breadcrumb root ScrollView to prevent vertical flex gap', async () => {
    const onNavigate = jest.fn();
    const { toJSON, getByLabelText } = await renderWithTheme(
      <Breadcrumb
        path={[
          {
            id: 'folder-1',
            parentId: null,
            name: 'Lectures',
            createdAt: 1,
            updatedAt: 1,
          },
        ]}
        onNavigate={onNavigate}
      />,
    );

    const tree = toJSON();
    expect(tree).not.toBeNull();
    expect(Array.isArray(tree)).toBe(false);
    const rootNode = tree as { type: string; props: { style?: unknown } };
    expect(rootNode.type).toContain('ScrollView');

    const flatStyle = StyleSheet.flatten(
      rootNode.props.style as React.ComponentProps<typeof View>['style'],
    );
    expect(flatStyle).toMatchObject({
      flexGrow: 0,
      flexShrink: 0,
    });

    await fireEvent.press(getByLabelText('Navigate to Home'));
    expect(onNavigate).toHaveBeenCalledWith(null);
  });
});
