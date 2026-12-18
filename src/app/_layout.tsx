import { Stack } from 'expo-router/stack';
import { SQLiteProvider } from 'expo-sqlite';
import * as SplashScreen from 'expo-splash-screen';
import { Text } from 'react-native';
import { initialize } from '../ledger/database';

// Let the first usable screen (including a locked ledger or a read error) dismiss the logo.
void SplashScreen.preventAutoHideAsync();
SplashScreen.setOptions({ duration: 180, fade: true });

export function ErrorBoundary() {
  return <Text onLayout={SplashScreen.hide} accessibilityRole="alert" style={{ padding: 48 }}>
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
