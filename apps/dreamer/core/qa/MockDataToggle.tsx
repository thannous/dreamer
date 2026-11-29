/**
 * Dev-only "Demo / Worst case / Empty / One / 1,000" switch for the mock journal
 * (break-ui harness). Mounted by the root layout only in a `__DEV__` mock build that
 * asks for it (`?data=` on the web, EXPO_PUBLIC_MOCK_DATA_TOGGLE=true on native); it
 * never ships. On the Existing or Plus profile, switching reseeds the journal through
 * the regular mock storage boundary; from a guest it signs in as Existing first (once).
 * Plain chrome on purpose: it is not part of the design under test.
 */
import React, { useState, useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useOptionalDreamsActions } from '@/apps/dreamer/features/journal/DreamsContext';
import { getCurrentUser, signInMock, type MockProfile } from '@/shared/auth/auth';
import { getMockDataset, setMockDataset, subscribeMockDataset, type MockDataset } from '@/apps/dreamer/core/mock-data/mockDataset';

const SEGMENTS: { id: MockDataset; label: string }[] = [
  { id: 'demo', label: 'Demo' },
  { id: 'worst', label: 'Worst case' },
  { id: 'empty', label: 'Empty' },
  { id: 'one', label: 'One' },
  { id: 'huge', label: '1,000' },
];

async function reloadJournal(reloadDreams: (() => Promise<void>) | undefined): Promise<void> {
  const user = await getCurrentUser();
  const profile = user?.user_metadata?.profile as MockProfile | undefined;
  if (profile === 'existing' || profile === 'plus') {
    // Already a populated account: swap only the journal so onboarding and settings stay.
    const { reseedPredefinedDreams } = await import('@/apps/dreamer/features/journal/storage/mock');
    reseedPredefinedDreams();
    await reloadDreams?.();
    return;
  }
  // Guest or empty account: become Existing once (this resets mock storage, onboarding included).
  await signInMock('existing');
}

export function MockDataToggle() {
  const insets = useSafeAreaInsets();
  const dataset = useSyncExternalStore(subscribeMockDataset, getMockDataset, getMockDataset);
  const [collapsed, setCollapsed] = useState(false);
  const dreamsActions = useOptionalDreamsActions();

  const select = (next: MockDataset) => {
    setMockDataset(next);
    void reloadJournal(dreamsActions?.reloadDreams);
  };

  return (
    <View pointerEvents="box-none" style={[styles.host, { bottom: insets.bottom + 92 }]}>
      <View style={styles.track} testID="dev.mockDataToggle">
        {collapsed ? null : SEGMENTS.map((segment) => {
          const active = segment.id === dataset;
          return (
            <Pressable
              key={segment.id}
              testID={`dev.mockData.${segment.id}`}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => select(segment.id)}
              style={[styles.segment, active && styles.segmentActive]}
            >
              <Text style={[styles.label, active && styles.labelActive]}>{segment.label}</Text>
            </Pressable>
          );
        })}
        <Pressable accessibilityRole="button" accessibilityLabel={collapsed ? 'Show data toggle' : 'Hide data toggle'} onPress={() => setCollapsed((value) => !value)} style={styles.segment}>
          <Text style={styles.label}>{collapsed ? `data: ${dataset}` : '×'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  host: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 9999 },
  track: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', maxWidth: '96%', padding: 3, borderRadius: 10, backgroundColor: '#d4d4d8' },
  segment: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 7 },
  segmentActive: { backgroundColor: '#ffffff' },
  label: { fontSize: 12, color: '#52525b', fontFamily: 'System' },
  labelActive: { color: '#18181b', fontWeight: '600' },
});
