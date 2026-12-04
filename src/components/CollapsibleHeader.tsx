import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

const COLLAPSE_DURATION_MS = 180;

interface CollapsibleHeaderProps {
  hidden: boolean;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

/**
 * Smoothly collapses and expands a header vertically while avoiding clipping
 * when settled in the visible state.
 */
export function CollapsibleHeader({
  hidden,
  children,
  style,
}: CollapsibleHeaderProps) {
  const [heightAnim] = useState(() => new Animated.Value(0));
  const [opacityAnim] = useState(() => new Animated.Value(hidden ? 0 : 1));
  const animRef = useRef<Animated.CompositeAnimation | null>(null);
  const prevAnimatedHiddenRef = useRef(hidden);

  const [measuredHeight, setMeasuredHeight] = useState(0);
  const [prevHidden, setPrevHidden] = useState(hidden);
  const [settledHidden, setSettledHidden] = useState(hidden);
  const [isAnimating, setIsAnimating] = useState(false);

  if (prevHidden !== hidden) {
    setPrevHidden(hidden);
    if (hidden || measuredHeight > 0) {
      setIsAnimating(true);
    }
  }

  const shouldConstrainHeight = hidden || settledHidden || isAnimating;

  const handleLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const h = event.nativeEvent.layout.height;
      if (!hidden && !settledHidden && !isAnimating && h > 0) {
        if (h !== measuredHeight) {
          setMeasuredHeight(h);
        }
        heightAnim.setValue(h);
      }
    },
    [heightAnim, hidden, isAnimating, measuredHeight, settledHidden],
  );

  useEffect(() => {
    if (prevAnimatedHiddenRef.current === hidden) {
      return;
    }
    prevAnimatedHiddenRef.current = hidden;

    animRef.current?.stop();

    if (hidden) {
      const animation = Animated.parallel([
        Animated.timing(heightAnim, {
          toValue: 0,
          duration: COLLAPSE_DURATION_MS,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: false,
        }),
        Animated.timing(opacityAnim, {
          toValue: 0,
          duration: COLLAPSE_DURATION_MS,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: false,
        }),
      ]);
      animRef.current = animation;
      animation.start(({ finished }) => {
        if (finished) {
          animRef.current = null;
          setIsAnimating(false);
          setSettledHidden(true);
        }
      });
      return;
    }

    if (measuredHeight <= 0) {
      const animation = Animated.timing(opacityAnim, {
        toValue: 1,
        duration: COLLAPSE_DURATION_MS,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      });
      animRef.current = animation;
      animation.start(({ finished }) => {
        if (finished) {
          animRef.current = null;
          setIsAnimating(false);
          setSettledHidden(false);
        }
      });
      return;
    }

    const animation = Animated.parallel([
      Animated.timing(heightAnim, {
        toValue: measuredHeight,
        duration: COLLAPSE_DURATION_MS,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
      Animated.timing(opacityAnim, {
        toValue: 1,
        duration: COLLAPSE_DURATION_MS,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
    ]);
    animRef.current = animation;
    animation.start(({ finished }) => {
      if (finished) {
        animRef.current = null;
        setIsAnimating(false);
        setSettledHidden(false);
      }
    });
  }, [heightAnim, hidden, measuredHeight, opacityAnim]);

  useEffect(() => {
    return () => {
      animRef.current?.stop();
    };
  }, []);

  return (
    <Animated.View
      onLayout={handleLayout}
      pointerEvents={hidden ? 'none' : 'auto'}
      accessibilityElementsHidden={hidden}
      importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
      style={[
        style,
        shouldConstrainHeight
          ? {
              height: heightAnim,
              opacity: opacityAnim,
              overflow: 'hidden',
            }
          : {
              opacity: opacityAnim,
            },
      ]}
    >
      {children}
    </Animated.View>
  );
}
