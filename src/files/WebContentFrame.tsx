import React, { useCallback, useMemo, useState } from 'react';
import {
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { WebView } from 'react-native-webview';
import { useTheme } from '../theme';

interface WebContentFrameProps {
  html: string;
  title?: string;
  allowScripts?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * Unified offline sandboxed HTML viewer for read-only content across Web & Native.
 */
export function WebContentFrame({
  html,
  title = 'Document Preview',
  allowScripts = false,
  style,
}: WebContentFrameProps) {
  const theme = useTheme();
  const [errorState, setErrorState] = useState<{
    html: string;
    message: string;
  } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const renderError =
    errorState && errorState.html === html ? errorState.message : null;

  const memoizedSource = useMemo(() => ({ html }), [html]);

  const handleRetry = useCallback(() => {
    setErrorState(null);
    setReloadKey((k) => k + 1);
  }, []);

  const renderFallback = useCallback(
    (message: string) => (
      <View style={[styles.errorBox, { backgroundColor: theme.background }]}>
        <Feather name="alert-circle" size={28} color={theme.danger} />
        <Text style={[styles.errorText, { color: theme.muted }]}>{message}</Text>
        <TouchableOpacity
          style={[styles.retryBtn, { backgroundColor: theme.accent }]}
          onPress={handleRetry}
          accessibilityRole="button"
          accessibilityLabel="Retry rendering content"
        >
          <Text style={[styles.retryText, { color: theme.onAccent }]}>Retry</Text>
        </TouchableOpacity>
      </View>
    ),
    [handleRetry, theme.accent, theme.background, theme.danger, theme.muted, theme.onAccent],
  );

  if (Platform.OS === 'web') {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }, style]}>
        {React.createElement('iframe', {
          srcDoc: html,
          sandbox: allowScripts ? 'allow-scripts' : '',
          title,
          style: {
            width: '100%',
            height: '100%',
            border: 'none',
            backgroundColor: theme.background,
          },
        })}
      </View>
    );
  }

  if (renderError) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }, style]}>
        {renderFallback(renderError)}
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background }, style]}>
      <WebView
        key={reloadKey}
        source={memoizedSource}
        originWhitelist={['about:blank']}
        javaScriptEnabled={allowScripts}
        domStorageEnabled={false}
        allowFileAccess={false}
        allowUniversalAccessFromFileURLs={false}
        setSupportMultipleWindows={false}
        mixedContentMode="never"
        onError={(e) =>
          setErrorState({
            html,
            message: e.nativeEvent?.description || 'Unable to render content.',
          })
        }
        onHttpError={(e) =>
          setErrorState({
            html,
            message: `Unable to render content (HTTP ${e.nativeEvent?.statusCode ?? 0}).`,
          })
        }
        onRenderProcessGone={() =>
          setErrorState({
            html,
            message: 'Renderer stopped unexpectedly. Tap Retry to reload.',
          })
        }
        onContentProcessDidTerminate={() =>
          setErrorState({
            html,
            message: 'Content process terminated. Tap Retry to reload.',
          })
        }
        renderError={(_domain, _code, desc) =>
          renderFallback(desc || 'Unable to render content.')
        }
        style={[styles.webview, { backgroundColor: theme.background }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  webview: {
    flex: 1,
  },
  errorBox: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    gap: 12,
  },
  errorText: {
    fontSize: 13.5,
    textAlign: 'center',
    maxWidth: 320,
  },
  retryBtn: {
    minWidth: 96,
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  retryText: {
    fontSize: 14,
    fontWeight: '700',
  },
});
