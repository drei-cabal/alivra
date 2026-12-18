import { Stack } from 'expo-router/stack';
import { SQLiteProvider } from 'expo-sqlite';
import { Text } from 'react-native';
import { initialize } from '../ledger/database';

export function ErrorBoundary() {
  return <Text accessibilityRole="alert" style={{ padding: 48 }}>
    Could not open your ledger. Close and reopen the app. Your records have not been reset.
  </Text>;
}

export default function Layout() {
  return (
    <SQLiteProvider databaseName="ledger.db" onInit={initialize}>
      <Stack screenOptions={{ headerShown: false }} />
    </SQLiteProvider>
  );
}
