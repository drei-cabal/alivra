import { requireNativeModule } from 'expo';

export function confirmCredential(): Promise<boolean> {
  return requireNativeModule<{ confirm(): Promise<boolean> }>('DeviceCredential').confirm();
}
