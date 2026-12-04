import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedPressable, ScreenTransition } from '../src/components';
import { useTheme } from '../src/theme';

export default function NotFoundScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();

  return (
    <ScreenTransition direction="fade" style={{ backgroundColor: theme.background }}>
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
        <View style={[styles.iconBox, { backgroundColor: theme.panel3 }]}>
          <Feather name="compass" size={28} color={theme.accent} />
        </View>
        <Text style={[styles.title, { color: theme.text }]}>Screen not found</Text>
        <Text style={[styles.subtitle, { color: theme.muted }]}>
          This MindBox route does not exist or its link is no longer valid.
        </Text>
        <AnimatedPressable
          style={[styles.btn, { backgroundColor: theme.accent }]}
          onPress={() => router.replace('/')}
          accessibilityRole="button"
          accessibilityLabel="Back to Home"
        >
          <Feather name="home" size={16} color={theme.onAccent} />
          <Text style={[styles.btnText, { color: theme.onAccent }]}>
            Back to Home
          </Text>
        </AnimatedPressable>
      </ScrollView>
    </ScreenTransition>
  );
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
    marginBottom: 8,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    maxWidth: 300,
    marginBottom: 22,
  },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 20,
    minHeight: 46,
    borderRadius: 12,
  },
  btnText: {
    fontSize: 15,
    fontWeight: '700',
  },
});
