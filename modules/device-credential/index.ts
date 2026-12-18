import { requireNativeModule } from 'expo';

export function isUnlocked() {
  return requireNativeModule<{ isUnlocked(): boolean }>('DeviceCredential').isUnlocked();
}
export function isSecure() {
  return requireNativeModule<{ isSecure(): boolean }>('DeviceCredential').isSecure();
}

export function confirmCredential(): Promise<boolean> {
  return requireNativeModule<{ confirm(): Promise<boolean> }>('DeviceCredential').confirm();
}
