// Metro resolves this file for web so the native Agora SDK stays out of the browser bundle.
import type NativeCallback from './KhielCallback';
import type { ComponentProps } from 'react';

export default function KhielCallback(_props: ComponentProps<typeof NativeCallback>) {
  return null;
}
