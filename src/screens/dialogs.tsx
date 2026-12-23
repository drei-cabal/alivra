import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { Keyboard, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { palette } from './ui';

type Tone = 'error' | 'warning' | 'success' | 'danger';
type Notice = {
  title: string;
  message: string;
  tone: Tone;
  action?: { label: string; run: () => unknown };
};

const Dialogs = createContext<{
  queue: Notice[];
  show: (notice: Notice) => void;
  dismiss: (notice: Notice, accept?: boolean) => void;
} | null>(null);

export function DialogProvider({ children }: React.PropsWithChildren) {
  const [queue, setQueue] = useState<Notice[]>([]);
  const pending = useRef<Notice[]>([]);
  const show = useCallback((notice: Notice) => {
    const last = pending.current.at(-1);
    if (last?.title === notice.title && last.message === notice.message) return;
    Keyboard.dismiss();
    pending.current = [...pending.current, notice];
    setQueue(pending.current);
  }, []);
  const dismiss = useCallback(
    (notice: Notice, accept = false) => {
      if (pending.current[0] !== notice) return;
      pending.current = pending.current.slice(1);
      setQueue(pending.current);
      if (accept && notice.action) {
        const { run } = notice.action;
        void Promise.resolve()
          .then(run)
          .catch((error: unknown) => {
            show({
              title: 'Action failed',
              message: error instanceof Error ? error.message : 'Try again.',
              tone: 'error',
            });
          });
      }
    },
    [show],
  );
  return <Dialogs.Provider value={{ queue, show, dismiss }}>{children}</Dialogs.Provider>;
}

export function useNotice() {
  const { show } = useContext(Dialogs)!;
  return useCallback(
    (title: string, message: string, tone: Tone = 'error') => {
      show({ title, message, tone });
    },
    [show],
  );
}

export function useConfirm() {
  const { show } = useContext(Dialogs)!;
  return useCallback(
    (
      title: string,
      message: string,
      run: () => unknown,
      label = 'Delete',
      tone: 'danger' | 'warning' = 'danger',
    ) => {
      show({ title, message, action: { run, label }, tone });
    },
    [show],
  );
}

export function DialogHost({ t, motion }: { t: ReturnType<typeof palette>; motion: boolean }) {
  const { queue, dismiss } = useContext(Dialogs)!;
  const insets = useSafeAreaInsets();
  const notice = queue[0];
  if (!notice) return null;
  const tone =
    notice.tone === 'success'
      ? t.good
      : notice.tone === 'danger' || notice.tone === 'error'
        ? t.bad
        : t.warning;
  function button(label: string, accept: boolean) {
    return (
      <Pressable
        accessibilityRole="button"
        onPress={() => dismiss(notice!, accept)}
        style={({ pressed }) => ({
          minHeight: 48,
          minWidth: 72,
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: 14,
          paddingVertical: 8,
          borderRadius: 14,
          backgroundColor: accept ? tone : t.tint,
          opacity: pressed ? 0.75 : 1,
        })}
      >
        <Text style={{ color: accept ? t.on : t.accent, ...t.strong, textAlign: 'center' }}>
          {label}
        </Text>
      </Pressable>
    );
  }
  return (
    <Modal
      visible
      transparent
      statusBarTranslucent
      animationType={motion ? 'fade' : 'none'}
      onRequestClose={() => dismiss(notice)}
      testID="alivra-dialog"
    >
      <View
        style={{
          flex: 1,
          paddingTop: insets.top + 16,
          paddingBottom: insets.bottom + 16,
          paddingHorizontal: 20,
          backgroundColor: '#1A10209C',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <View
          accessibilityViewIsModal
          style={{
            width: '100%',
            maxWidth: 420,
            maxHeight: '100%',
            backgroundColor: t.card,
            padding: 16,
            gap: 12,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: t.line,
          }}
        >
          <ScrollView style={{ flexGrow: 0 }} keyboardShouldPersistTaps="handled">
            <Text accessibilityRole="header" style={{ color: tone, fontSize: 21, ...t.strong }}>
              {notice.title}
            </Text>
            <Text accessibilityLiveRegion="polite" style={{ color: t.text, fontSize: 16, marginTop: 10, ...t.regular }}>
              {notice.message}
            </Text>
          </ScrollView>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'flex-end' }}>
            {notice.action && button('Cancel', false)}
            {button(notice.action?.label ?? 'OK', true)}
          </View>
        </View>
      </View>
    </Modal>
  );
}
