import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, Pressable, StyleSheet, Text, Vibration, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { requestRecordingPermissionsAsync } from 'expo-audio';
import * as Speech from 'expo-speech';
import type { IRtcEngine } from 'react-native-agora';
import { getConfiguredBackendUrl } from '../utils/backend';
import { getValidAccessToken } from '../utils/shopify-auth-tokens';

type Info = { state: 'idle' | 'desk' | 'waiting' | 'call'; online: boolean; agent: boolean;
  first?: string; waiting?: number; position?: number; channel?: string; uid?: number;
  token?: string; appId?: string; remaining?: number };
type Action = 'status' | 'online' | 'join' | 'answer' | 'leave' | 'offline';
type Props = { onOpen?: () => void; onBusy?: (value: boolean) => void; quiet?: boolean };
const problems: Record<string, string> = {
  offline: 'The support team is offline. Please try again later.',
  changed: 'The queue changed. Check the next request.',
  busy: 'Please wait a moment before requesting another call.',
  other_device: 'Your account is already taking part on another device.',
  signin: 'Sign back in to use voice support.',
};

async function request(action: Action, session: string, first?: string): Promise<Info> {
  const token = await getValidAccessToken();
  if (!token) throw new Error('signin');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);
  try {
    const response = await fetch(getConfiguredBackendUrl().replace(/\/+$/, '') + '/api/support/khiel/voice', {
      method: 'POST', signal: controller.signal,
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, session, first }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data?.error || 'network');
    return data;
  } finally { clearTimeout(timeout); }
}

export default function KhielCallback({ onOpen, onBusy, quiet }: Props) {
  const [info, setInfo] = useState<Info>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [connected, setConnected] = useState(false);
  const [muted, setMuted] = useState(false);
  const engine = useRef<IRtcEngine | null>(null);
  const previous = useRef<Info | undefined>(undefined);
  const execute = useRef<(a: Action) => void>(() => {});
  const props = useRef({ onOpen, onBusy, quiet });
  props.current = { onOpen, onBusy, quiet };
  const [foreground, setForeground] = useState(AppState.currentState !== 'background');

  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active' || state === 'background') setForeground(state === 'active');
    });
    return () => sub.remove();
  }, []);

  useFocusEffect(useCallback(() => {
    if (!foreground || Platform.OS === 'web') return;
    const session = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2) + '-nood';
    let alive = true, serial = 0, lastSpeech = 0;
    let pending: Action | undefined;
    let timer: ReturnType<typeof setTimeout>;
    const update = async (action: Action) => {
      const leaving = action === 'leave' || action === 'offline';
      // A tap supersedes a background refresh. Ignore its stale response.
      if (!alive || (pending && (action === 'status' || (pending !== 'status' && !leaving)))) return;
      const seq = ++serial;
      pending = action;
      clearTimeout(timer);
      if (action !== 'status') { setBusy(true); setMessage(''); }
      const old = previous.current;
      if (leaving) {
        engine.current?.muteLocalAudioStream(true);
        setInfo(undefined);
        void Speech.stop().catch(() => {});
      }
      try {
        if (action === 'join' || action === 'online' || action === 'answer') {
          props.current.onOpen?.();
          if (!(await requestRecordingPermissionsAsync()).granted) throw new Error('microphone');
          if (!alive || seq !== serial) return;
        }
        const next = await request(action, session, old?.first);
        if (!alive || seq !== serial) {
          if (action !== 'status') void request('offline', session).catch(() => {});
          return;
        }
        previous.current = next;
        setInfo(next);
        if (next.state !== 'waiting' && old?.state === 'waiting') void Speech.stop().catch(() => {});
        if (next.state === 'waiting' && (next.position !== old?.position || Date.now() - lastSpeech >= 20000)) {
          lastSpeech = Date.now();
          if (!props.current.quiet) {
            void Speech.stop().catch(() => {});
            Speech.speak(next.position === 1 ? 'You are next in line.' :
              'You are number ' + next.position + ' in the NOOD support line.', { language: 'en' });
          }
        }
        if (next.state === 'desk' && next.first && old?.first !== next.first) {
          Vibration.vibrate(350);
          if (!props.current.quiet) Speech.speak('A customer is waiting.', { language: 'en' });
        }
        if (old?.state === 'call' && next.state !== 'call') setMessage('Call ended.');
        else if (old?.state === 'waiting' && next.state === 'idle' && !leaving) setMessage('The wait ended. Try again or keep chatting.');
      } catch (error) {
        if (!alive || seq !== serial) return;
        const code = error instanceof Error ? error.message : '';
        if (code === 'disabled' || leaving) {
          previous.current = undefined;
          setInfo(undefined);
          if (leaving) { setMessage('Audio stopped. Reopen support to reconnect.'); void request('offline', session).catch(() => {}); return; }
        }
        if (code === 'microphone') setMessage('Allow microphone access in Settings to make a call.');
        else if (code !== 'disabled' && action !== 'status') setMessage(problems[code] || 'Could not connect. Please try again.');
        if (action === 'status' && old && old.state !== 'idle') {
          previous.current = undefined;
          setInfo(undefined);
          void Speech.stop().catch(() => {});
          void request('offline', session).catch(() => {});
          setMessage('Voice support disconnected. Reopen support to retry.');
          return;
        }
        if (code === 'disabled') return;
      } finally {
        if (alive && seq === serial) {
          pending = undefined;
          setBusy(false);
        }
      }
      if (alive && seq === serial) timer = setTimeout(() => update('status'),
        previous.current && previous.current.state !== 'idle' ? 3000 : 12000);
    };
    execute.current = update;
    void update('status');
    return () => {
      alive = false;
      clearTimeout(timer);
      execute.current = () => {};
      engine.current?.muteLocalAudioStream(true);
      if (previous.current && previous.current.state !== 'idle') {
        void request('offline', session).catch(() => {});
        void Speech.stop().catch(() => {});
      }
      previous.current = undefined;
      setInfo(undefined);
      setBusy(false);
      props.current.onBusy?.(false);
    };
  }, [foreground]));

  const state = info?.state;
  useEffect(() => { props.current.onBusy?.(state === 'waiting' || state === 'call'); }, [state]);
  const { appId, token, channel, uid, remaining } = info || {};
  // Stop local capture even if a token refresh or a network request stalls.
  useEffect(() => {
    if (!channel || remaining == null) return;
    const deadline = setTimeout(() => execute.current('leave'), Math.max(0, remaining));
    return () => clearTimeout(deadline);
  }, [channel, remaining]);
  useEffect(() => {
    if (!channel || !appId || !uid || !token) return;
    props.current.onOpen?.();
    void Speech.stop().catch(() => {});
    let stopped = false;
    const end = () => { if (!stopped) { stopped = true; execute.current('leave'); } };
    let timeout: ReturnType<typeof setTimeout>;
    try {
      // Load only during a native call so the support chat also works on web.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const sdk: typeof import('react-native-agora') = require('react-native-agora');
      const rtc = sdk.createAgoraRtcEngine();
      engine.current = rtc;
      if (rtc.initialize({ appId }) !== 0) throw new Error();
      rtc.registerEventHandler({
        onUserJoined: (_connection, peer) => {
          if (!stopped && peer === (uid === 1 ? 2 : 1)) {
            clearTimeout(timeout);
            setConnected(true);
          }
        },
        onUserOffline: (_connection, peer) => { if (peer === (uid === 1 ? 2 : 1)) end(); },
        onRequestToken: end,
        onConnectionLost: end,
        onError: end,
      });
      rtc.enableAudio();
      rtc.disableVideo();
      timeout = setTimeout(end, 22000);
      if (rtc.joinChannel(token, channel, uid, {
        channelProfile: sdk.ChannelProfileType.ChannelProfileCommunication,
        clientRoleType: sdk.ClientRoleType.ClientRoleBroadcaster,
        publishMicrophoneTrack: true, publishCameraTrack: false, autoSubscribeAudio: true, autoSubscribeVideo: false,
      }) !== 0) throw new Error();
    } catch { end(); }
    return () => {
      stopped = true;
      clearTimeout(timeout);
      engine.current?.leaveChannel();
      engine.current?.release();
      engine.current = null;
      setConnected(false);
      setMuted(false);
    };
  }, [appId, channel, uid, token]);

  if (!info && !message) return null;
  const button = (label: string, action: Action) => (
    <Pressable accessibilityRole="button" style={s.action} disabled={busy}
      onPress={() => execute.current(action)}><Text style={s.button}>{label}</Text></Pressable>);
  return (
    <View style={s.box}>
      {state === 'idle' && (info?.agent ? button('Go online for support', 'online') :
        info?.online ? button('Connect call', 'join') : <Text style={s.text}>Voice support is offline.</Text>)}
      {state === 'desk' && <>
        <Text accessibilityLiveRegion="polite" style={s.text}>{info?.waiting} waiting</Text>
        {!!info?.waiting && button('Answer next', 'answer')}
        {button('Go offline', 'offline')}
      </>}
      {state === 'waiting' && <>
        <Text accessibilityLiveRegion="polite" style={s.text}>{info?.position === 1 ? 'You’re next in line' :
          'Number ' + info?.position + ' in line'}</Text>
        {button('Leave queue', 'leave')}
      </>}
      {state === 'call' && <>
        <Text style={s.text}>{connected ? 'Connected' : 'Connecting…'}</Text>
        <Pressable style={s.action} accessibilityRole="button" onPress={() => {
          if (engine.current?.muteLocalAudioStream(!muted) === 0) setMuted(!muted);
        }}><Text style={s.button}>{muted ? 'Unmute' : 'Mute'}</Text></Pressable>
        {button('End call', 'leave')}
      </>}
      {!!message && <Text style={s.note}>{message}</Text>}
      {info?.online && <Text style={s.note}>Keep this screen open for in-app calls.</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  box: { backgroundColor: '#fff3e8', borderRadius: 16, marginHorizontal: 14, padding: 12, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  action: { backgroundColor: '#b43d00', paddingVertical: 12, paddingHorizontal: 15, borderRadius: 16 },
  button: { color: 'white', fontWeight: '700', fontSize: 15 },
  text: { fontSize: 15, fontWeight: '600', color: '#372317' },
  note: { fontSize: 13, width: '100%', color: '#6b4738' },
});
