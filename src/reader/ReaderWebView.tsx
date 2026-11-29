import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from 'react';
import { Platform, View, StyleSheet } from 'react-native';
import { WebView, type WebViewProps } from 'react-native-webview';
import type { WebViewMessageEvent } from 'react-native-webview';
import { useTheme } from '../theme';
import type { AppToReaderMessage, ReaderToAppMessage } from './bridge';

interface NativeWebViewHandle {
  injectJavaScript: (script: string) => void;
}

const NativeWebView = WebView as unknown as React.ComponentType<
  WebViewProps & { ref?: React.Ref<NativeWebViewHandle> }
>;

export interface ReaderWebViewHandle {
  sendMessage: (message: AppToReaderMessage) => void;
}

interface ReaderWebViewProps {
  html: string;
  onMessage: (message: ReaderToAppMessage) => void;
}

export const ReaderWebView = forwardRef<ReaderWebViewHandle, ReaderWebViewProps>(
  function ReaderWebView({ html, onMessage }, ref) {
    const theme = useTheme();
    const webViewRef = useRef<NativeWebViewHandle | null>(null);
    const iframeRef = useRef<HTMLIFrameElement | null>(null);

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
          const serialized = JSON.stringify(message);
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
        try {
          const parsed =
            typeof event.data === 'string'
              ? (JSON.parse(event.data) as ReaderToAppMessage)
              : (event.data as ReaderToAppMessage);
          if (parsed && parsed.type) {
            onMessage(parsed);
          }
        } catch {
          // Ignore non-MindBox window messages
        }
      };
      window.addEventListener('message', listener);
      return () => window.removeEventListener('message', listener);
    }, [onMessage]);

    const handleNativeMessage = (event: WebViewMessageEvent) => {
      try {
        const parsed = JSON.parse(event.nativeEvent.data) as ReaderToAppMessage;
        if (parsed && parsed.type) {
          onMessage(parsed);
        }
      } catch {
        // Ignore malformed bridge payloads
      }
    };

    if (Platform.OS === 'web') {
      return (
        <View style={[styles.container, { backgroundColor: theme.background }]}>
          {React.createElement('iframe', {
            ref: iframeRef,
            srcDoc: html,
            sandbox: 'allow-scripts',
            title: 'MindBox Reader',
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

    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <NativeWebView
          ref={webViewRef}
          source={{ html }}
          originWhitelist={['about:blank']}
          javaScriptEnabled={true}
          domStorageEnabled={false}
          allowFileAccess={false}
          allowUniversalAccessFromFileURLs={false}
          mixedContentMode="never"
          onMessage={handleNativeMessage}
          style={[styles.webview, { backgroundColor: theme.background }]}
        />
      </View>
    );
  },
);

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  webview: {
    flex: 1,
  },
});
