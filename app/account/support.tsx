import React, { useCallback, useRef, useState } from 'react';
import {
  KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Speech from 'expo-speech';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import * as Files from 'expo-file-system/legacy';
import KhielAvatar from '../../components/KhielAvatar';
import KhielCallback from '../../components/KhielCallback';
import { useUser } from '../../context/UserContext';
import { getConfiguredBackendUrl } from '../../utils/backend';
import { getValidAccessToken } from '../../utils/shopify-auth-tokens';

type Message = { role: 'assistant' | 'user'; content: string };
// Only successful online exchanges are sent as context with the next request.
function basicHelp(question: string) {
  if (/\b(password|pin|code|fraud|scam|security|hacked)\b/i.test(question)) {
    return { content: 'Never share a password or sign-in code. Review your account security settings.', label: 'Security', path: '/account/security' };
  }
  if (/\b(call|speak|person|agent|human|staff|representative)\b/i.test(question)) {
    return { content: 'Sign in and tap Connect call when it appears here. Stay on this screen to talk to support. If the button is missing, voice support is unavailable.' };
  }
  if (/\b(return\w*|refund\w*|exchange\w*)\b/i.test(question)) {
    return { content: 'Open Returns to review your options for an item or check a return.', label: 'Returns', path: '/account/returns' };
  }
  if (/\b(pay\w*|card\w*|charge\w*)\b/i.test(question)) {
    return { content: 'Check your payment methods in your account. Keep card details out of chat.', label: 'Payment methods', path: '/account/payment-methods' };
  }
  if (/\b(order\w*|deliver\w*|ship\w*|track\w*|parcel|package)\b/i.test(question)) {
    return { content: 'Open Orders and choose your purchase to check its status and any available tracking.', label: 'Orders', path: '/account/orders' };
  }
  return { content: 'I can help you find orders, returns, payments or account security. Which one do you need?' };
}

const welcome = 'Hi, I’m Khiel, your NOOD assistant. What can I help you with?';

async function post(path: string, data: object, token?: string | null) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    const response = await fetch(getConfiguredBackendUrl().replace(/\/+$/, '') + '/api/support/khiel/' + path, {
      method: 'POST', signal: controller.signal,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: JSON.stringify(data),
    });
    if (!response.ok) throw new Error('Unavailable');
    return await response.json();
  } finally { clearTimeout(timer); }
}

function useKhielVoice() {
  const player = useAudioPlayer(null);
  const status = useAudioPlayerStatus(player);
  const [localSpeaking, setLocalSpeaking] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const generation = useRef(0);
  const file = useRef('');
  const stop = useCallback(() => {
    generation.current++;
    player.pause();
    void Speech.stop().catch(() => {});
    setLocalSpeaking(false);
    if (file.current) {
      void Files.deleteAsync(file.current, { idempotent: true }).catch(() => {});
      file.current = '';
    }
  }, [player]);
  useFocusEffect(useCallback(() => () => stop(), [stop]));
  const say = async (text: string, cloud: boolean) => {
    stop();
    const id = generation.current;
    const current = () => generation.current === id;
    if (cloud) {
      try {
        const data = await post('speech', { text });
        if (!current()) return;
        if (data.success && data.audioBase64) {
          let uri = 'data:audio/mpeg;base64,' + data.audioBase64;
          if (Platform.OS !== 'web' && Files.cacheDirectory) {
            uri = Files.cacheDirectory + 'khiel-' + Date.now() + '-' + id + '.mp3';
            await Files.writeAsStringAsync(uri, data.audioBase64, { encoding: Files.EncodingType.Base64 });
            if (!current()) { await Files.deleteAsync(uri, { idempotent: true }); return; }
            file.current = uri;
          }
          player.replace({ uri });
          player.play();
          return;
        }
      } catch { /* Keep device speech available if cloud synthesis fails. */ }
    }
    if (!current()) return;
    const done = () => { if (current()) setLocalSpeaking(false); };
    Speech.speak(text, { language: 'en', onStart: () => { if (current()) setLocalSpeaking(true); },
      onDone: done, onStopped: done, onError: done });
  };
  return { enabled, speaking: status.playing || localSpeaking, stop, say,
    toggle: () => { stop(); setEnabled(v => !v); } };
}

export default function SupportScreen() {
  const { profileId, isSignedIn } = useUser();
  return <KhielSupport key={isSignedIn ? profileId : 'guest'} signedIn={isSignedIn} />;
}

function KhielSupport({ signedIn }: { signedIn: boolean }) {
  const router = useRouter();
  const chat = useRef<ScrollView>(null);
  const voice = useKhielVoice();
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [guide, setGuide] = useState<ReturnType<typeof basicHelp>>();
  const context = useRef<Message[]>([]);
  const [talking, setTalking] = useState(false);
  const inFlight = useRef(false);
  const active = useRef(false);
  const quiet = useRef(false);
  useFocusEffect(useCallback(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []));

  async function send(text: string) {
    const content = text.trim();
    if (!content || talking || inFlight.current) return;
    inFlight.current = true;
    quiet.current = !voice.enabled;
    voice.stop();
    setBusy(true);
    setGuide(undefined);

    setDraft('');
    const history: Message[] = [...context.current.slice(-8), { role: 'user', content }];
    setMessages([...messages, { role: 'user', content }]);
    try {
      const token = signedIn ? await getValidAccessToken() : null;
      if (signedIn && !token) throw new Error('Session expired');
      const reply = await post('message', { messages: history }, token);
      if (!reply.success || !reply.message) throw new Error('No reply');
      context.current = [...history, { role: 'assistant', content: reply.message }];
      setMessages([...messages, { role: 'user', content }, { role: 'assistant', content: reply.message }]);
      if (active.current && !quiet.current) void voice.say(reply.message, reply.provider === 'openai');
    } catch {
      context.current = [];
      const help = basicHelp(content);
      setGuide(help);
      setMessages([...messages, { role: 'user', content }, { role: 'assistant', content: help.content }]);
      if (active.current && !quiet.current) void voice.say(help.content, false);
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }

  return (
    <SafeAreaView style={s.page}>
      <KeyboardAvoidingView style={s.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={s.header}>
          <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={s.icon}>
            <Ionicons name="arrow-back" size={24} color="#231b17"/>
          </Pressable>
          <KhielAvatar speaking={voice.speaking} />
          <View style={s.fill}>
            <Text style={s.title}>Khiel</Text>
            <Text style={s.sub}>{voice.speaking ? 'Speaking…' : 'NOOD support'}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={voice.enabled ? 'Mute Khiel' : 'Unmute Khiel'}
            onPress={() => { quiet.current = voice.enabled; voice.toggle(); }} style={s.icon}>
            <Ionicons name={voice.enabled ? 'volume-high-outline' : 'volume-mute-outline'} size={23} color="#231b17"/>
          </Pressable>
        </View>
        <ScrollView ref={chat} style={s.fill} keyboardShouldPersistTaps="handled" contentContainerStyle={s.thread}
          onContentSizeChange={() => chat.current?.scrollToEnd({ animated: true })}>
          <Text style={s.theirs}>{welcome}</Text>
          {!messages.length && !talking && !busy && ['Where is my order?', 'Help with a return'].map(label =>
            <Pressable key={label} accessibilityRole="button" style={s.suggestion} onPress={() => send(label)}>
              <Text style={s.link}>{label}</Text>
            </Pressable>)}
          {messages.map((m, index) => <Text key={index} selectable style={m.role === 'user' ? s.mine : s.theirs}>{m.content}</Text>)}
          {busy && <Text style={s.sub}>Khiel is thinking…</Text>}
          {guide && <Text accessibilityLiveRegion="polite" style={s.sub}>AI chat is unavailable. Showing basic help.</Text>}
          {guide?.path && !talking && <Pressable accessibilityRole="button" style={s.suggestion}
            onPress={() => router.push((signedIn ? guide.path : '/account/auth') as any)}>
            <Text style={s.link}>{signedIn ? guide.label : 'Sign in to continue'}</Text>
          </Pressable>}
        </ScrollView>
        {signedIn ? <KhielCallback onOpen={() => { quiet.current = true; voice.stop(); }}
          onBusy={setTalking} quiet={!voice.enabled} /> :
          <Pressable style={s.login} accessibilityRole="button" onPress={() => router.push('/account/auth' as any)}>
            <Text style={s.link}>Sign in for order help and voice support</Text>
          </Pressable>}
        <View style={s.composer}>
          <TextInput value={draft} maxLength={2000} onChangeText={setDraft} style={s.field}
            editable={!busy && !talking} placeholder="Ask Khiel…" placeholderTextColor="#766b64" accessibilityLabel="Ask Khiel"
            returnKeyType="send" onSubmitEditing={() => send(draft)} />
          <Pressable accessibilityRole="button" accessibilityLabel="Send" onPress={() => send(draft)}
            disabled={!draft.trim() || busy || talking} style={[s.icon, s.send, (!draft.trim() || busy || talking) && s.inactive]}>
            <Ionicons name="arrow-up" size={23} color="white"/>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#fff' },
  fill: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderBottomWidth: 1, borderColor: '#f4eae3' },
  title: { color: '#231b17', fontSize: 24, fontWeight: '800' },
  sub: { fontSize: 14, color: '#705e53' },
  icon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  thread: { padding: 18, gap: 12 },
  theirs: { alignSelf: 'flex-start', maxWidth: '88%', color: '#231b17', backgroundColor: '#f5f4f2', fontSize: 16, lineHeight: 23, borderRadius: 18, borderTopLeftRadius: 4, padding: 15 },
  mine: { alignSelf: 'flex-end', maxWidth: '88%', color: '#fff', backgroundColor: '#ac3a03', fontSize: 16, lineHeight: 23, borderRadius: 18, borderBottomRightRadius: 4, padding: 15 },
  suggestion: { alignSelf: 'flex-start', padding: 12, borderRadius: 18, borderColor: '#f9caad', borderWidth: 1 },
  link: { color: '#a43900', fontWeight: '700', fontSize: 15 },
  login: { alignItems: 'center', padding: 12 },
  composer: { flexDirection: 'row', alignItems: 'center', padding: 14, gap: 10 },
  field: { paddingHorizontal: 16, paddingVertical: 12, color: '#231b17', fontSize: 16, backgroundColor: '#f5f4f2', flex: 1, borderRadius: 24 },
  send: { backgroundColor: '#c34700' },
  inactive: { backgroundColor: '#b0a49c' },
});
