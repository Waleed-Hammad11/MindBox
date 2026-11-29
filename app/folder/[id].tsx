import React from 'react';
import { useLocalSearchParams, Stack } from 'expo-router';
import { useFolderStore } from '../../src/state';
import { FolderBrowser } from '../../src/components';

export default function FolderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const breadcrumb = useFolderStore((s) => s.breadcrumb);
  const currentFolder =
    breadcrumb.length > 0 ? breadcrumb[breadcrumb.length - 1] : null;

  return (
    <>
      <Stack.Screen options={{ title: currentFolder?.name ?? 'Folder' }} />
      <FolderBrowser folderId={id ?? null} showBreadcrumb />
    </>
  );
}
