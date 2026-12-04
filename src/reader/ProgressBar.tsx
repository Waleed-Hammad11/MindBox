import React, { useEffect, useState } from 'react';
import { Animated, View, StyleSheet } from 'react-native';
import { useTheme } from '../theme';

interface ProgressBarProps {
  progress: number; // 0..1
  visible?: boolean;
}

export function ProgressBar({ progress, visible = true }: ProgressBarProps) {
  const theme = useTheme();
  const safeProgress = Number.isFinite(progress) ? progress : 0;
  const clamped = Math.max(0, Math.min(1, safeProgress));
  const [anim] = useState(() => new Animated.Value(clamped));

  useEffect(() => {
    Animated.timing(anim, {
      toValue: clamped,
      duration: 140,
      useNativeDriver: false,
    }).start();
  }, [clamped, anim]);

  const widthInterpolated = anim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  if (!visible) {
    return <View style={styles.collapsed} accessible={false} />;
  }

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(clamped * 100) }}
      style={[styles.track, { backgroundColor: theme.border }]}
    >
      <Animated.View
        style={[
          styles.fill,
          { backgroundColor: theme.accent, width: widthInterpolated },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    height: 3,
    width: '100%',
    overflow: 'hidden',
  },
  collapsed: {
    height: 0,
    width: '100%',
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
  },
});
