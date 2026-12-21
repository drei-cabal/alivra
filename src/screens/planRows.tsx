import React from 'react';
import { View } from 'react-native';
import { Card, useApp } from './ui';

export function DividedList({ children }: React.PropsWithChildren) {
  const { t } = useApp();
  return (
    <Card style={{ gap: 0, paddingVertical: 4 }}>
      {React.Children.toArray(children).map((child, index) => (
        <View
          key={React.isValidElement(child) ? child.key : index}
          style={{ borderTopWidth: index ? 1 : 0, borderColor: t.line, paddingVertical: t.gap / 2 }}
        >
          {child}
        </View>
      ))}
    </Card>
  );
}
