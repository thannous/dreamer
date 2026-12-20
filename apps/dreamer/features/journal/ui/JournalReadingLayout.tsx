import React from 'react';
import { View, type ViewProps } from 'react-native';

/** Keep the seal and share action in the same place for a reading, a preview, or just a story. */
export function JournalReadingLayout({ analysis, seal, questions, symbols, testID, onLayout, className = '' }: {
  analysis?: React.ReactNode;
  seal: React.ReactNode;
  questions?: React.ReactNode;
  symbols?: React.ReactNode;
  testID?: string;
  onLayout?: ViewProps['onLayout'];
  className?: string;
}) {
  return (
    <View testID={testID} onLayout={onLayout} className={`mx-2 mb-8 gap-5 ${className}`}>
      {analysis}
      {seal}
      {questions}
      {symbols}
    </View>
  );
}
