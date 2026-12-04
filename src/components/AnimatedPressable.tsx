import React, { useState } from 'react';
import {
  Animated,
  Pressable,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

interface AnimatedPressableProps extends Omit<PressableProps, 'style'> {
  style?: StyleProp<ViewStyle>;
  scaleTo?: number;
  children: React.ReactNode;
}

export function AnimatedPressable({
  style,
  scaleTo = 0.97,
  onPressIn,
  onPressOut,
  children,
  ...rest
}: AnimatedPressableProps) {
  const [scale] = useState(() => new Animated.Value(1));
  const [opacity] = useState(() => new Animated.Value(1));

  return (
    <Pressable
      onPressIn={(e) => {
        Animated.parallel([
          Animated.spring(scale, {
            toValue: scaleTo,
            useNativeDriver: true,
            speed: 45,
            bounciness: 4,
          }),
          Animated.timing(opacity, {
            toValue: 0.8,
            duration: 90,
            useNativeDriver: true,
          }),
        ]).start();
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        Animated.parallel([
          Animated.spring(scale, {
            toValue: 1,
            useNativeDriver: true,
            speed: 38,
            bounciness: 6,
          }),
          Animated.timing(opacity, {
            toValue: 1,
            duration: 140,
            useNativeDriver: true,
          }),
        ]).start();
        onPressOut?.(e);
      }}
      {...rest}
    >
      <Animated.View
        style={[
          style,
          { transform: [{ scale }], opacity },
        ]}
      >
        {children}
      </Animated.View>
    </Pressable>
  );
}
