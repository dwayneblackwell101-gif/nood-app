import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo, Animated, Easing, Platform, Pressable, ScrollView,
  StyleSheet, Text, useWindowDimensions, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useVideoPlayer } from 'expo-video';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Redirect, useRouter } from 'expo-router';
import RequireSignIn from '../../components/RequireSignIn';
import { hapticHeavy, hapticSuccess } from '../../utils/haptics';
import { advancePreview, initialPreview, isMysteryBoxPreviewEnabled, TIERS, TAPS_TO_OPEN } from '../../utils/mystery-box-preview';

const STAGE_WIDTH = 316;
const STAGE_HEIGHT = 300;
const IMPACT_ASSET = require('../../assets/mystery-box/impact.mp4');
const REVEAL_ASSET = require('../../assets/mystery-box/reveal.mp4');

function VaultPreview() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const stageScale = Math.min(1, Math.max(0.55, (width - 36) / STAGE_WIDTH));
  const [game, setGame] = useState(initialPreview);
  const current = useRef(game);
  const [phase, setPhase] = useState<'ready' | 'opening' | 'revealed'>('ready');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const mounted = useRef(true);
  const [sound, setSound] = useState(true);
  const soundRef = useRef(true);
  const [reducedMotion, setReducedMotion] = useState(false);

  const impactPlayer = useVideoPlayer(IMPACT_ASSET, player => {
    player.loop = false;
    player.volume = 0.7;
  });
  const revealPlayer = useVideoPlayer(REVEAL_ASSET, player => {
    player.loop = false;
    player.volume = 0.65;
  });

  const shake = useRef(new Animated.Value(0)).current;
  const zoom = useRef(new Animated.Value(1)).current;
  const light = useRef(new Animated.Value(0)).current;
  const lid = useRef(new Animated.Value(0)).current;
  const sparks = useRef(new Animated.Value(0)).current;
  const reveal = useRef(new Animated.Value(0)).current;
  const animation = useRef<Animated.CompositeAnimation | null>(null);
  const tier = TIERS[game.tierIndex];

  useEffect(() => {
    mounted.current = true;
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled().then(value => {
      if (live) setReducedMotion(value);
    }).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener?.('reduceMotionChanged', setReducedMotion);
    return () => {
      live = false;
      mounted.current = false;
      animation.current?.stop();
      subscription?.remove?.();
    };
  }, []);

  function play(isReveal: boolean) {
    if (!soundRef.current) return;
    try {
      const player = isReveal ? revealPlayer : impactPlayer;
      player.currentTime = 0;
      player.play();
    } catch {
      // Audio is optional: a device/player failure must never block the reveal.
    }
  }

  function toggleSound() {
    const next = !soundRef.current;
    soundRef.current = next;
    if (!next) {
      try { impactPlayer.pause(); } catch { /* optional */ }
      try { revealPlayer.pause(); } catch { /* optional */ }
    }
    setSound(next);
  }

  function animate(value: Animated.Value, toValue: number, duration: number) {
    return Animated.timing(value, {
      toValue, duration, easing: Easing.out(Easing.cubic), useNativeDriver: true,
    });
  }

  function unlockInput() {
    if (!mounted.current) return;
    busyRef.current = false;
    setBusy(false);
  }

  function announce(text: string) {
    if (Platform.OS !== 'web') AccessibilityInfo.announceForAccessibility(text);
  }

  function finishReveal() {
    if (!mounted.current) return;
    setPhase('revealed');
    unlockInput();
    void hapticSuccess();
    announce(`${TIERS[current.current.tierIndex].name} — ${TIERS[current.current.tierIndex].prize}. Preview only.`);
  }

  function hitVault() {
    if (busyRef.current || current.current.opened) return;
    busyRef.current = true;
    setBusy(true);

    const previous = current.current;
    const next = advancePreview(previous, Math.random());
    current.current = next;
    setGame(next);
    if (next.opened) setPhase('opening');

    void hapticHeavy();
    play(false);

    if (reducedMotion) {
      light.setValue(next.opened ? 1 : 0);
      sparks.setValue(0);
      if (next.opened) {
        lid.setValue(1);
        reveal.setValue(1);
        play(true);
        finishReveal();
      } else {
        if (next.tierIndex !== previous.tierIndex) announce(`Upgraded to ${TIERS[next.tierIndex].name}`);
        unlockInput();
      }
      return;
    }

    sparks.setValue(0);
    const impact = Animated.parallel([
      Animated.sequence([
        animate(shake, -11, 45), animate(shake, 10, 55),
        animate(shake, -5, 55), animate(shake, 3, 55), animate(shake, 0, 85),
      ]),
      Animated.sequence([animate(zoom, 0.92, 65), animate(zoom, 1.075, 125), animate(zoom, 1, 145)]),
      Animated.sequence([animate(light, 0.86, 70), animate(light, next.tierIndex !== previous.tierIndex ? 0.35 : 0.15, 260)]),
      animate(sparks, 1, 355),
    ]);

    if (!next.opened) {
      animation.current = impact;
      impact.start(({ finished }) => {
        if (!finished || !mounted.current) return;
        if (next.tierIndex !== previous.tierIndex) announce(`Upgraded to ${TIERS[next.tierIndex].name}`);
        unlockInput();
      });
      return;
    }

    animation.current = Animated.sequence([
      impact,
      Animated.parallel([animate(light, 1, 250), animate(zoom, 1.08, 250)]),
    ]);
    animation.current.start(({ finished }) => {
      if (!finished || !mounted.current) return;
      play(true);
      animation.current = Animated.parallel([
        animate(lid, 1, 520),
        animate(reveal, 1, 640),
        animate(zoom, 1, 520),
        animate(light, 0.48, 640),
      ]);
      animation.current.start(({ finished: opened }) => {
        if (opened) finishReveal();
      });
    });
  }

  function reset() {
    if (busyRef.current) return;
    animation.current?.stop();
    try { impactPlayer.pause(); revealPlayer.pause(); } catch { /* optional */ }
    shake.setValue(0);
    zoom.setValue(1);
    light.setValue(0);
    lid.setValue(0);
    sparks.setValue(0);
    reveal.setValue(0);
    const next = initialPreview();
    current.current = next;
    setGame(next);
    setPhase('ready');
  }

  function goBack() {
    if (router.canGoBack()) router.back();
    else router.replace('/account/rewards' as any);
  }

  const buttonText = phase === 'opening' ? 'Opening…' : phase === 'revealed'
    ? 'Play preview again' : game.taps === TAPS_TO_OPEN - 1 ? 'Open mystery box' : 'Tap to charge';

  return (
    <SafeAreaView style={styles.screen}>
      <LinearGradient colors={['#17141F', '#120D12', '#08080C']} style={StyleSheet.absoluteFillObject} />
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to rewards"
          onPress={goBack} style={styles.headerButton}>
          <Ionicons name="chevron-back" color="white" size={25} />
        </Pressable>
        <Text style={styles.headerTitle}>NOOD <Text style={{ color: '#FF884B' }}>REWARDS</Text></Text>
        <Pressable accessibilityRole="button" accessibilityLabel={sound ? 'Mute sound effects' : 'Enable sound effects'}
          accessibilityState={{ selected: sound }} onPress={toggleSound} style={styles.headerButton}>
          <Ionicons name={sound ? 'volume-high-outline' : 'volume-mute-outline'} size={23} color="#FFFFFF" />
        </Pressable>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        <View style={styles.content}>
          <View style={styles.previewPill}><Text style={styles.previewText}>ANIMATION PREVIEW</Text></View>
          <Text style={styles.title}>Mystery Box</Text>
          <Text style={styles.subtitle}>Charge the vault to discover your surprise.</Text>
          <View style={[styles.tierPill, { borderColor: tier.color, backgroundColor: tier.dark + '45' }]}>
            <View style={[styles.tierDot, { backgroundColor: tier.color }]} />
            <Text accessibilityLiveRegion="polite" style={[styles.tierText, { color: tier.light }]}>{tier.name.toUpperCase()} VAULT</Text>
          </View>

          <Pressable accessibilityRole="button" accessibilityLabel={phase === 'revealed'
            ? 'Mystery box is open' : `Charge the mystery box, ${game.taps} of ${TAPS_TO_OPEN} taps`}
            accessibilityState={{ disabled: busy || game.opened }}
            disabled={busy || game.opened} onPress={hitVault}
            style={{ width: STAGE_WIDTH * stageScale, height: STAGE_HEIGHT * stageScale }}>
            <View pointerEvents="none" style={[styles.scene, {
              left: (STAGE_WIDTH * stageScale - STAGE_WIDTH) / 2,
              top: (STAGE_HEIGHT * stageScale - STAGE_HEIGHT) / 2,
              transform: [{ scale: stageScale }],
            }]}>
              <View style={[styles.halo, { borderColor: tier.color + '25', backgroundColor: tier.dark + '28' }]} />
              <View style={[styles.haloInner, { borderColor: tier.color + '36' }]} />
              <Animated.View style={[styles.flash, { backgroundColor: tier.color, opacity: light.interpolate({ inputRange: [0, 1], outputRange: [0, 0.48] }),
                transform: [{ scale: light.interpolate({ inputRange: [0, 1], outputRange: [0.65, 1.25] }) }] }]} />
              <View style={[styles.platformShadow, { backgroundColor: tier.dark + '54' }]} />
              <LinearGradient colors={['#1E181D', '#423039', '#151018']} style={styles.platform} />
              <Animated.View style={[styles.parcel, {
                transform: [{ translateX: shake }, { scale: zoom }],
              }]}>
                <View style={[styles.innerBox, { backgroundColor: tier.dark, borderColor: tier.light }]} />
                <Animated.View style={[styles.internalLight, { opacity: lid, backgroundColor: tier.light }]} />
                <LinearGradient colors={[tier.dark, '#2C1A22']} style={styles.side} />
                <View style={[styles.baseEdge, { backgroundColor: tier.dark }]} />
                <LinearGradient colors={['#FFF8EF', '#D6C7C1', '#95858C']} style={styles.front}>
                  <View style={[styles.frontPanel, { borderColor: tier.color }]}>
                    <LinearGradient colors={[tier.light, tier.color, tier.dark]} style={StyleSheet.absoluteFillObject} />
                    <View style={styles.frontInset}>
                      <Text style={styles.brand}>NOOD</Text>
                      <Text style={styles.brandSub}>MYSTERY BOX</Text>
                    </View>
                  </View>
                  <View style={[styles.leftRail, { backgroundColor: tier.dark }]} />
                  <View style={[styles.rightRail, { backgroundColor: tier.dark }]} />
                  {[0, 1, 2, 3].map(i => <View key={i} style={[styles.bolt, {
                    left: i % 2 ? 197 : 13, top: i > 1 ? 82 : 11, backgroundColor: '#FFF4D9',
                  }]} />)}
                </LinearGradient>
                <Animated.View style={[styles.lid, {
                  transform: [
                    { translateY: lid.interpolate({ inputRange: [0, 1], outputRange: [0, -68] }) },
                    { translateX: lid.interpolate({ inputRange: [0, 1], outputRange: [0, -9] }) },
                    { rotate: lid.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-12deg'] }) },
                  ],
                }]}>
                  <LinearGradient colors={['#FFFDF8', '#E7D5C9', tier.color]} style={styles.lidTop}>
                    <View style={[styles.lidStripe, { backgroundColor: tier.color }]} />
                    <View style={styles.lidHighlight} />
                  </LinearGradient>
                  <LinearGradient colors={[tier.light, tier.color, tier.dark]} style={styles.lidLip} />
                  <View style={[styles.lock, { backgroundColor: tier.dark, borderColor: tier.light }]}>
                    <Ionicons name={game.opened ? 'lock-open' : 'lock-closed'} size={20} color={tier.light} />
                  </View>
                </Animated.View>
              </Animated.View>

              {!reducedMotion && game.taps > 0 && Array.from({ length: 14 }, (_, i) => {
                const angle = i * Math.PI * 2 / 14;
                const distance = 84 + (i % 4) * 13;
                return <Animated.View key={i} style={[styles.spark, {
                  backgroundColor: i % 3 ? tier.light : tier.color,
                  opacity: sparks.interpolate({ inputRange: [0, 0.18, 1], outputRange: [0, 1, 0] }),
                  transform: [
                    { translateX: sparks.interpolate({ inputRange: [0, 1], outputRange: [0, Math.cos(angle) * distance] }) },
                    { translateY: sparks.interpolate({ inputRange: [0, 1], outputRange: [0, Math.sin(angle) * distance] }) },
                    { rotate: `${i * 31}deg` },
                  ],
                }]} />;
              })}

              {game.opened && <Animated.View style={[styles.revealBadge, { borderColor: tier.light,
                opacity: reveal, transform: [
                  { translateY: reveal.interpolate({ inputRange: [0, 1], outputRange: [58, 0] }) },
                  { scale: reveal.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) },
                ] }]}>
                <LinearGradient colors={[tier.light, tier.color, tier.dark]} style={StyleSheet.absoluteFillObject} />
                <Ionicons name="gift-outline" size={35} color="#17121B" />
              </Animated.View>}

              {!reducedMotion && game.opened && Array.from({ length: 20 }, (_, i) => {
                const angle = i * Math.PI * 2 / 20;
                const distance = 100 + (i % 4) * 11;
                return <Animated.View key={i} style={[styles.celebrationSpark, {
                  backgroundColor: i % 2 ? tier.color : '#FFF5D8',
                  opacity: reveal.interpolate({ inputRange: [0, 0.23, 0.85, 1], outputRange: [0, 1, 0.8, 0.6] }),
                  transform: [
                    { translateX: reveal.interpolate({ inputRange: [0, 1], outputRange: [0, Math.cos(angle) * distance] }) },
                    { translateY: reveal.interpolate({ inputRange: [0, 1], outputRange: [0, Math.sin(angle) * distance] }) },
                    { rotate: `${i * 39}deg` },
                  ],
                }]} />;
              })}
            </View>
          </Pressable>

          <View style={styles.chargeRow} accessibilityLabel={`${game.taps} of ${TAPS_TO_OPEN} charges`}>
            {Array.from({ length: TAPS_TO_OPEN }, (_, index) =>
              <View key={index} style={[styles.charge, {
                backgroundColor: index < game.taps ? tier.color : '#282431',
                borderColor: index < game.taps ? tier.light : '#514451',
              }]} />)}
          </View>
          <Text style={styles.chargeCaption}>{game.taps} / {TAPS_TO_OPEN} CHARGES</Text>

          {phase === 'revealed' ? <View style={[styles.rewardCard, { borderColor: tier.color }]}>
            <Text accessibilityLiveRegion="polite" style={[styles.rewardTitle, { color: tier.light }]}>{tier.prize}</Text>
            <Text style={styles.rewardCopy}>You unlocked the {tier.name} tier in this preview.</Text>
            <Text style={styles.disclaimer}>No coupon or store credit has been issued.</Text>
          </View> : <Text style={styles.prompt}>
            {phase === 'opening' ? 'Unsealing your vault…' : game.taps === 0
              ? 'Tap the box to build its charge.'
              : game.taps === TAPS_TO_OPEN - 1 ? 'One last tap to reveal your result.' : 'Keep tapping — your tier may upgrade.'}
          </Text>}

          <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy }}
            disabled={busy} onPress={phase === 'revealed' ? reset : hitVault}
            style={({ pressed }) => [styles.action, { opacity: busy ? 0.6 : pressed ? 0.83 : 1 }]}>
            <LinearGradient colors={['#FF9D53', '#FF651D', '#DC4313']} style={StyleSheet.absoluteFillObject} />
            <Text style={styles.actionText}>{buttonText}</Text>
            <Ionicons name={phase === 'revealed' ? 'refresh' : 'flash'} color="#FFF8F0" size={20} />
          </Pressable>
          <Text style={styles.footer}>Free demonstration only. Not redeemable. No purchases required.</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

export default function MysteryBoxScreen() {
  if (!isMysteryBoxPreviewEnabled()) return <Redirect href="/account/rewards" />;
  return (
    <RequireSignIn feature="rewards" title="Sign in to view rewards"
      subtitle="Access the NOOD Rewards experience." icon="gift-outline">
      <VaultPreview />
    </RequireSignIn>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0B090D' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingTop: 8, paddingBottom: 12, justifyContent: 'space-between' },
  headerButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center',
    backgroundColor: '#211B26', borderWidth: 1, borderColor: '#423641' },
  headerTitle: { fontSize: 14, fontWeight: '900', letterSpacing: 2, color: '#FFF2E7' },
  scroll: { flexGrow: 1, alignItems: 'center', paddingBottom: 20 },
  content: { width: '100%', maxWidth: 450, alignItems: 'center', paddingHorizontal: 18, paddingTop: 16 },
  previewPill: { borderWidth: 1, borderColor: '#8C512E', borderRadius: 20, paddingHorizontal: 12, paddingVertical: 5, backgroundColor: '#322019' },
  previewText: { color: '#FFC49D', fontSize: 10, letterSpacing: 1.2, fontWeight: '900' },
  title: { marginTop: 12, fontSize: 36, lineHeight: 43, fontWeight: '900', color: '#FFF7F0', textAlign: 'center' },
  subtitle: { color: '#C7B5BB', fontSize: 14, lineHeight: 20, marginTop: 4, textAlign: 'center' },
  tierPill: { marginTop: 19, minHeight: 35, flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 20, paddingHorizontal: 15 },
  tierDot: { width: 8, height: 8, borderRadius: 4 },
  tierText: { fontSize: 12, fontWeight: '900', letterSpacing: 1.5 },
  scene: { position: 'absolute', width: STAGE_WIDTH, height: STAGE_HEIGHT, alignItems: 'center', justifyContent: 'center' },
  halo: { position: 'absolute', width: 270, height: 270, left: 23, top: 11, borderRadius: 135, borderWidth: 1 },
  haloInner: { position: 'absolute', width: 224, height: 224, left: 46, top: 34, borderRadius: 112, borderWidth: 1 },
  flash: { position: 'absolute', width: 200, height: 200, left: 58, top: 45, borderRadius: 100 },
  platformShadow: { position: 'absolute', width: 280, height: 42, left: 18, top: 239, borderRadius: 140, opacity: 0.46 },
  platform: { position: 'absolute', left: 31, top: 237, width: 254, height: 23, borderRadius: 128, borderWidth: 1, borderColor: '#68514C' },
  parcel: { position: 'absolute', left: 34, top: 66, width: 250, height: 187 },
  innerBox: { position: 'absolute', left: 7, top: 49, width: 224, height: 59, borderRadius: 12, borderWidth: 3 },
  internalLight: { position: 'absolute', left: 22, top: 48, width: 194, height: 61, borderRadius: 20 },
  side: { position: 'absolute', left: 211, top: 76, width: 38, height: 103, borderRadius: 7,
    borderWidth: 1, borderColor: '#FFE0BC5C', transform: [{ skewY: '-16deg' }] },
  baseEdge: { position: 'absolute', left: 3, top: 170, width: 219, height: 13, borderRadius: 7 },
  front: { position: 'absolute', left: 0, top: 76, width: 224, height: 102, borderRadius: 12,
    borderWidth: 1, borderColor: '#FFF0D6', overflow: 'hidden' },
  frontPanel: { position: 'absolute', left: 28, right: 28, top: 8, bottom: 8, borderRadius: 9, borderWidth: 1, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  frontInset: { paddingHorizontal: 12, paddingTop: 9, alignItems: 'center' },
  brand: { color: '#FFFDF4', fontSize: 32, fontWeight: '900', letterSpacing: 2, textShadowColor: '#3C1813', textShadowRadius: 4, textShadowOffset: { width: 0, height: 2 } },
  brandSub: { color: '#FFFFFF', fontSize: 8, fontWeight: '900', letterSpacing: 2 },
  leftRail: { position: 'absolute', left: 19, width: 7, top: 2, bottom: 2, borderRadius: 3 },
  rightRail: { position: 'absolute', right: 19, width: 7, top: 2, bottom: 2, borderRadius: 3 },
  bolt: { position: 'absolute', width: 6, height: 6, borderRadius: 3, borderWidth: 1, borderColor: '#6D5552' },
  lid: { position: 'absolute', left: -4, top: 35, width: 248, height: 64 },
  lidTop: { position: 'absolute', top: 0, left: 0, right: 0, height: 45, borderRadius: 12,
    overflow: 'hidden', borderWidth: 1, borderColor: '#FFF7E6' },
  lidStripe: { position: 'absolute', top: 0, left: 44, right: 44, bottom: 0, opacity: 0.52,
    transform: [{ skewX: '-13deg' }] },
  lidHighlight: { position: 'absolute', height: 3, borderRadius: 2, top: 4, left: 12, right: 12, backgroundColor: '#FFFDF1' },
  lidLip: { position: 'absolute', left: 0, top: 30, width: 239, height: 23, borderRadius: 7,
    borderWidth: 1, borderColor: '#FFF7DB' },
  lock: { position: 'absolute', top: 30, left: 98, width: 42, height: 42, borderRadius: 15,
    borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  spark: { position: 'absolute', left: 155, top: 139, width: 7, height: 12, borderRadius: 2 },
  revealBadge: { position: 'absolute', left: 125, top: 59, width: 66, height: 66, borderRadius: 20, borderWidth: 2,
    alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  celebrationSpark: { position: 'absolute', left: 155, top: 110, width: 6, height: 13, borderRadius: 2 },
  chargeRow: { flexDirection: 'row', justifyContent: 'center', gap: 7, width: '71%', marginTop: -3 },
  charge: { flex: 1, borderWidth: 1, borderRadius: 4, height: 8 },
  chargeCaption: { color: '#A995A2', fontSize: 10, fontWeight: '900', letterSpacing: 1.4, marginTop: 8 },
  prompt: { paddingVertical: 18, color: '#F3D3C0', fontSize: 14, lineHeight: 20, textAlign: 'center', minHeight: 56 },
  action: { width: '100%', minHeight: 58, borderRadius: 17, overflow: 'hidden', borderWidth: 1,
    borderColor: '#FFBD88', flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 9, paddingHorizontal: 10 },
  actionText: { color: '#FFF9F3', fontSize: 17, fontWeight: '900', textAlign: 'center' },
  footer: { color: '#AC9BA4', textAlign: 'center', fontSize: 11, lineHeight: 16, paddingTop: 16 },
  rewardCard: { width: '100%', padding: 14, marginVertical: 14, borderWidth: 1, borderRadius: 16, backgroundColor: '#211A25', alignItems: 'center' },
  rewardTitle: { fontSize: 20, fontWeight: '900', textAlign: 'center' },
  rewardCopy: { color: '#F1DCE3', fontSize: 13, lineHeight: 18, marginTop: 5, textAlign: 'center' },
  disclaimer: { color: '#D1ABB1', fontSize: 11, lineHeight: 16, marginTop: 5, textAlign: 'center' },
});
