import React, {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
} from 'react';
import { Platform, View, StyleSheet } from 'react-native';
import { WebView, type WebViewProps, type WebViewMessageEvent } from 'react-native-webview';
import { useTheme } from '../theme';
import type { AppToReaderMessage, ReaderToAppMessage } from './bridge';

type WebViewErrorEvent = Parameters<NonNullable<WebViewProps['onError']>>[0];
type WebViewHttpErrorEvent = Parameters<
  NonNullable<WebViewProps['onHttpError']>
>[0];
type WebViewRenderProcessGoneEvent = Parameters<
  NonNullable<WebViewProps['onRenderProcessGone']>
>[0];
type WebViewLoadEndEvent = Parameters<
  NonNullable<WebViewProps['onLoadEnd']>
>[0];

interface NativeWebViewHandle {
  injectJavaScript: (script: string) => void;
}

const NativeWebView = WebView as unknown as React.ComponentType<
  WebViewProps & { ref?: React.Ref<NativeWebViewHandle> }
>;

export interface ReaderWebViewHandle {
  sendMessage: (message: AppToReaderMessage) => void;
}

export interface ReaderWebViewProps {
  html: string;
  onMessage: (message: ReaderToAppMessage) => void;
  allowScriptsSandbox?: boolean;
  hidden?: boolean;
  renderId?: string;
  onLoadError?: (reason: string) => void;
  onLoadComplete?: (renderId?: string) => void;
}

function escapeJsSeparators(serializedJson: string): string {
  return serializedJson
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export const ReaderWebView = memo(
  forwardRef<ReaderWebViewHandle, ReaderWebViewProps>(function ReaderWebView(
    {
      html,
      onMessage,
      allowScriptsSandbox: _allowScriptsSandbox = false,
      hidden = false,
      renderId,
      onLoadError,
      onLoadComplete,
    },
    ref,
  ) {
    const theme = useTheme();
    const webViewRef = useRef<NativeWebViewHandle | null>(null);
    const iframeRef = useRef<HTMLIFrameElement | null>(null);
    const onMessageRef = useRef(onMessage);
    const onLoadErrorRef = useRef(onLoadError);
    const onLoadCompleteRef = useRef(onLoadComplete);
    const renderIdRef = useRef(renderId);
    const loadErroredRef = useRef(false);

    useEffect(() => {
      onMessageRef.current = onMessage;
      onLoadErrorRef.current = onLoadError;
      onLoadCompleteRef.current = onLoadComplete;
      renderIdRef.current = renderId;
    }, [onMessage, onLoadError, onLoadComplete, renderId]);

    useEffect(() => {
      loadErroredRef.current = false;
    }, [html, renderId]);

    useEffect(() => {
      if (!hidden) return;
      if (Platform.OS === 'web') {
        if (
          typeof document !== 'undefined' &&
          iframeRef.current &&
          document.activeElement === iframeRef.current
        ) {
          iframeRef.current.blur();
        }
        iframeRef.current?.contentWindow?.postMessage(
          JSON.stringify({ type: 'CLEAR_SELECTION' }),
          '*',
        );
        return;
      }
      webViewRef.current?.injectJavaScript(
        '(function(){try{var s=window.getSelection&&window.getSelection();if(s)s.removeAllRanges();if(document.activeElement&&document.activeElement.blur)document.activeElement.blur();}catch(_){}})();true;',
      );
    }, [hidden]);

    useImperativeHandle(
      ref,
      () => ({
        sendMessage: (message: AppToReaderMessage) => {
          if (Platform.OS === 'web') {
            iframeRef.current?.contentWindow?.postMessage(
              JSON.stringify(message),
              '*',
            );
            return;
          }
          const serialized = escapeJsSeparators(JSON.stringify(message));
          webViewRef.current?.injectJavaScript(
            `window.__mindboxReceiveMessage && window.__mindboxReceiveMessage(${serialized}); true;`,
          );
        },
      }),
      [],
    );

    useEffect(() => {
      if (Platform.OS !== 'web') return;
      const listener = (event: MessageEvent) => {
        if (event.source !== iframeRef.current?.contentWindow) {
          return;
        }
        try {
          const parsed =
            typeof event.data === 'string'
              ? (JSON.parse(event.data) as ReaderToAppMessage)
              : (event.data as ReaderToAppMessage);
          if (!parsed || !parsed.type) return;
          if (
            renderIdRef.current !== undefined &&
            parsed.renderId !== renderIdRef.current
          ) {
            return;
          }
          onMessageRef.current(parsed);
        } catch {
          // Ignore non-MindBox window messages
        }
      };
      window.addEventListener('message', listener);
      return () => window.removeEventListener('message', listener);
    }, []);

    const handleNativeMessage = useMemo(
      () => (event: WebViewMessageEvent) => {
        try {
          const parsed = JSON.parse(event.nativeEvent.data) as ReaderToAppMessage;
          if (!parsed || !parsed.type) return;
          if (
            renderIdRef.current !== undefined &&
            parsed.renderId !== renderIdRef.current
          ) {
            return;
          }
          onMessageRef.current(parsed);
        } catch {
          // Ignore malformed bridge payloads
        }
      },
      [],
    );

    const handleNativeLoadStart = useCallback(() => {
      loadErroredRef.current = false;
    }, []);

    const handleNativeError = useCallback((event: WebViewErrorEvent) => {
      loadErroredRef.current = true;
      const reason =
        event.nativeEvent?.description || 'Failed to load document.';
      onLoadErrorRef.current?.(reason);
    }, []);

    const handleNativeHttpError = useCallback((event: WebViewHttpErrorEvent) => {
      loadErroredRef.current = true;
      const status = event.nativeEvent?.statusCode;
      const desc = event.nativeEvent?.description || 'HTTP load error';
      onLoadErrorRef.current?.(status ? `${desc} (${status})` : desc);
    }, []);

    const handleRenderProcessGone = useCallback(
      (event: WebViewRenderProcessGoneEvent) => {
        loadErroredRef.current = true;
        const reason = event.nativeEvent?.didCrash
          ? 'Document renderer crashed.'
          : 'Document renderer was terminated by the system.';
        onLoadErrorRef.current?.(reason);
      },
      [],
    );

    const handleContentProcessDidTerminate = useCallback(() => {
      loadErroredRef.current = true;
      onLoadErrorRef.current?.('Document renderer process terminated.');
    }, []);

    const handleNativeLoadEnd = useCallback((event: WebViewLoadEndEvent) => {
      if (loadErroredRef.current) return;
      if (event?.nativeEvent && 'code' in event.nativeEvent) return;
      onLoadCompleteRef.current?.(renderIdRef.current);
    }, []);

    // Memoize source object reference so parent progress updates never re-serialize large HTML across the bridge.
    const nativeSource = useMemo(() => ({ html }), [html]);
    const bgStyle = useMemo(
      () => ({ backgroundColor: theme.background }),
      [theme.background],
    );

    const renderBlankError = useCallback(
      () => <View style={[styles.webview, bgStyle]} />,
      [bgStyle],
    );

    if (Platform.OS === 'web') {
      return (
        <View
          style={[styles.container, bgStyle]}
          aria-hidden={hidden || undefined}
        >
          {React.createElement('iframe', {
            ref: iframeRef,
            srcDoc: html,
            // Both modes require allow-scripts for the MindBox bridge; allow-same-origin is intentionally omitted.
            sandbox: 'allow-scripts',
            title: 'MindBox Reader',
            'aria-hidden': hidden ? true : undefined,
            tabIndex: hidden ? -1 : 0,
            onLoad: () => {
              onLoadCompleteRef.current?.(renderIdRef.current);
            },
            onError: () => {
              onLoadErrorRef.current?.('Failed to render document frame.');
            },
            style: {
              width: '100%',
              height: '100%',
              border: 'none',
              backgroundColor: theme.background,
              display: hidden ? 'none' : 'block',
            },
          })}
        </View>
      );
    }

    return (
      <View
        collapsable={false}
        pointerEvents={hidden ? 'none' : 'auto'}
        importantForAccessibility={hidden ? 'no-hide-descendants' : 'yes'}
        style={[styles.container, bgStyle]}
      >
        <NativeWebView
          ref={webViewRef}
          source={nativeSource}
          originWhitelist={['about:blank']}
          javaScriptEnabled={true}
          domStorageEnabled={false}
          allowFileAccess={false}
          allowUniversalAccessFromFileURLs={false}
          setSupportMultipleWindows={false}
          mixedContentMode="never"
          onMessage={handleNativeMessage}
          onLoadStart={handleNativeLoadStart}
          onError={handleNativeError}
          onHttpError={handleNativeHttpError}
          onRenderProcessGone={handleRenderProcessGone}
          onContentProcessDidTerminate={handleContentProcessDidTerminate}
          onLoadEnd={handleNativeLoadEnd}
          renderError={renderBlankError}
          style={[styles.webview, bgStyle]}
        />
      </View>
    );
  }),
);

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  webview: {
    flex: 1,
  },
});
