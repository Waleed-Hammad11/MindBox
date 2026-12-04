import React, { useEffect, useState } from 'react';
import { Animated, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { detectTextDirection } from '../editor/direction';

export type ToastTone = 'success' | 'error' | 'info' | 'warning';

interface ToastProps {
  visible: boolean;
  message: string;
  tone?: ToastTone;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss?: () => void;
}

export function Toast({
  visible,
  message,
  tone = 'success',
  actionLabel,
  onAction,
  onDismiss,
}: ToastProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [anim] = useState(() => new Animated.Value(0));
  const [mounted, setMounted] = useState(visible);
  const [prevKey, setPrevKey] = useState(`${visible}:${message}`);
  const [locallyDismissed, setLocallyDismissed] = useState(false);

  const currentKey = `${visible}:${message}`;
  if (currentKey !== prevKey) {
    setPrevKey(currentKey);
    if (visible && !mounted) {
      setMounted(true);
    }
    if (locallyDismissed) {
      setLocallyDismissed(false);
    }
  }

  const effectiveVisible = visible && !locallyDismissed;

  useEffect(() => {
    if (effectiveVisible) {
      Animated.spring(anim, {
        toValue: 1,
        useNativeDriver: true,
        speed: 22,
        bounciness: 6,
      }).start();
    } else {
      Animated.timing(anim, {
        toValue: 0,
        duration: 150,
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) setMounted(false);
      });
    }
  }, [effectiveVisible, anim]);

  if (!mounted && !effectiveVisible) return null;

  const translateY = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [24, 0],
  });

  const toneConfig: Record<ToastTone, { icon: keyof typeof Feather.glyphMap; color: string }> = {
    success: { icon: 'check', color: theme.h3 },
    error: { icon: 'alert-circle', color: theme.danger },
    warning: { icon: 'alert-triangle', color: theme.h4 },
    info: { icon: 'info', color: theme.accent },
  };
  const { icon, color } = toneConfig[tone];
  const msgDir = detectTextDirection(message);
  const showDismiss = tone === 'error' || Boolean(onDismiss);

  const handleDismiss = () => {
    setLocallyDismissed(true);
    onDismiss?.();
  };

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.wrapper,
        {
          left: Math.max(16, insets.left),
          right: Math.max(16, insets.right),
          bottom: 16 + insets.bottom,
          opacity: anim,
          transform: [{ translateY }],
        },
      ]}
    >
      <View
        accessibilityLiveRegion="polite"
        accessibilityRole="alert"
        style={[
          styles.toast,
          { backgroundColor: theme.surfaceElevated, borderColor: tone === 'error' ? theme.danger : theme.borderStrong },
        ]}
      >
        <View style={[styles.iconBox, { borderColor: color }]}>
          <Feather name={icon} size={13} color={color} />
        </View>
        <Text
          style={[
            styles.message,
            {
              color: theme.text,
              textAlign: msgDir === 'rtl' ? 'right' : 'left',
              writingDirection: msgDir,
            },
          ]}
          numberOfLines={3}
        >
          {message}
        </Text>
        {actionLabel && onAction ? (
          <TouchableOpacity
            onPress={onAction}
            style={styles.actionBtn}
            accessibilityRole="button"
            accessibilityLabel={actionLabel}
          >
            <Text style={[styles.actionText, { color: theme.accent }]}>
              {actionLabel}
            </Text>
          </TouchableOpacity>
        ) : null}
        {showDismiss ? (
          <TouchableOpacity
            onPress={handleDismiss}
            style={styles.dismissBtn}
            accessibilityRole="button"
            accessibilityLabel="Dismiss notification"
          >
            <Feather name="x" size={16} color={theme.muted} />
          </TouchableOpacity>
        ) : null}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    alignItems: 'center',
    zIndex: 80,
  },
  toast: {
    width: '100%',
    maxWidth: 480,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 14,
    borderWidth: 1,
    gap: 10,
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.28,
    shadowRadius: 10,
  },
  iconBox: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 1.5,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  message: {
    flex: 1,
    fontSize: 13.5,
    lineHeight: 19,
    fontWeight: '500',
  },
  actionBtn: {
    minWidth: 44,
    minHeight: 44,
    paddingHorizontal: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  actionText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  dismissBtn: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    marginEnd: -6,
  },
});
