import React, { useCallback, useState } from 'react';
import { Animated, Easing, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { useFocusEffect } from 'expo-router';

interface ScreenTransitionProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  direction?: 'horizontal' | 'vertical' | 'fade';
}

export function ScreenTransition({
  children,
  style,
  direction = 'horizontal',
}: ScreenTransitionProps) {
  const [opacity] = useState(() => new Animated.Value(0));
  const [translate] = useState(() => new Animated.Value(16));

  useFocusEffect(
    useCallback(() => {
      opacity.setValue(0);
      translate.setValue(direction === 'fade' ? 0 : 16);

      Animated.parallel([
        Animated.timing(opacity, {
          toValue: 1,
          duration: 210,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(translate, {
          toValue: 0,
          duration: 230,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start();
    }, [direction, opacity, translate]),
  );

  const transformStyle =
    direction === 'vertical'
      ? { transform: [{ translateY: translate }] }
      : direction === 'horizontal'
        ? { transform: [{ translateX: translate }] }
        : {};

  return (
    <Animated.View style={[styles.container, style, { opacity }, transformStyle]}>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
