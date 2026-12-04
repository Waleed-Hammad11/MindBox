import React, { useContext } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { darkTheme, useTheme } from '../theme';

const DEFAULT_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };

interface ErrorBoundaryProps {
  children: React.ReactNode;
  onReset?: () => void;
  onGoHome?: () => void;
  fallbackTitle?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

interface ErrorFallbackProps {
  error: Error | null;
  title?: string;
  onTryAgain: () => void;
  onGoHome?: () => void;
}

function ErrorFallback({
  error,
  title = 'Something went wrong',
  onTryAgain,
  onGoHome,
}: ErrorFallbackProps) {
  const contextTheme = useTheme();
  const theme = contextTheme ?? darkTheme;
  const insets = useContext(SafeAreaInsetsContext) ?? DEFAULT_INSETS;
  const summary =
    error?.message?.trim() ||
    'An unexpected rendering error occurred. Your local notes are safe.';

  return (
    <ScrollView
      style={[styles.scroll, { backgroundColor: theme.background }]}
      contentContainerStyle={[
        styles.container,
        {
          paddingTop: Math.max(24, insets.top + 16),
          paddingBottom: Math.max(24, insets.bottom + 16),
          paddingLeft: Math.max(24, insets.left + 16),
          paddingRight: Math.max(24, insets.right + 16),
        },
      ]}
      bounces={false}
      showsVerticalScrollIndicator={false}
    >
      <View
        style={[
          styles.card,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}
      >
        <View style={[styles.iconBox, { backgroundColor: theme.panel3 }]}>
          <Feather name="alert-triangle" size={28} color={theme.danger} />
        </View>

        <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
        <Text
          style={[styles.message, { color: theme.muted }]}
          numberOfLines={4}
        >
          {summary}
        </Text>

        <View style={styles.actions}>
          <TouchableOpacity
            style={[styles.primaryBtn, { backgroundColor: theme.accent }]}
            onPress={onTryAgain}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Try Again"
          >
            <Feather name="refresh-cw" size={16} color={theme.onAccent} />
            <Text style={[styles.primaryText, { color: theme.onAccent }]}>
              Try Again
            </Text>
          </TouchableOpacity>

          {onGoHome ? (
            <TouchableOpacity
              style={[
                styles.secondaryBtn,
                { backgroundColor: theme.panel2, borderColor: theme.border },
              ]}
              onPress={onGoHome}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Back to Home"
            >
              <Feather name="home" size={16} color={theme.text} />
              <Text style={[styles.secondaryText, { color: theme.text }]}>
                Back to Home
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    </ScrollView>
  );
}

/**
 * React Error Boundary rendering a themed MindBox recovery card so unexpected
 * render errors never crash the entire workspace without recovery options.
 */
export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    if (__DEV__) {
      console.error('ErrorBoundary caught render error:', error, info.componentStack);
    }
  }

  private handleReset = () => {
    this.setState({ hasError: false, error: null });
    this.props.onReset?.();
  };

  private handleGoHome = () => {
    this.setState({ hasError: false, error: null });
    this.props.onGoHome?.();
  };

  render() {
    if (this.state.hasError) {
      return (
        <ErrorFallback
          error={this.state.error}
          title={this.props.fallbackTitle}
          onTryAgain={this.handleReset}
          onGoHome={this.props.onGoHome ? this.handleGoHome : undefined}
        />
      );
    }
    return this.props.children;
  }
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
  },
  container: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  card: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 18,
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
  },
  iconBox: {
    width: 64,
    height: 64,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 19,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 8,
  },
  message: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 22,
  },
  actions: {
    width: '100%',
    gap: 10,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 46,
    borderRadius: 12,
    paddingHorizontal: 18,
  },
  primaryText: {
    fontSize: 15,
    fontWeight: '700',
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 18,
  },
  secondaryText: {
    fontSize: 15,
    fontWeight: '600',
  },
});
