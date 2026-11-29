import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';

export type FeatherIconName = React.ComponentProps<typeof Feather>['name'];

interface IconBadgeProps {
  name: FeatherIconName;
  color: string;
  backgroundColor: string;
  size?: number;
  iconSize?: number;
  borderRadius?: number;
}

export function IconBadge({
  name,
  color,
  backgroundColor,
  size = 38,
  iconSize = 18,
  borderRadius = 10,
}: IconBadgeProps) {
  return (
    <View
      style={[
        styles.box,
        { width: size, height: size, borderRadius, backgroundColor },
      ]}
    >
      <Feather name={name} size={iconSize} color={color} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    justifyContent: 'center',
    alignItems: 'center',
  },
});
