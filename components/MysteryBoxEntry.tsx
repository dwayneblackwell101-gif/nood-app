import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { isMysteryBoxPreviewEnabled } from '../utils/mystery-box-preview';

export default function MysteryBoxEntry() {
  const router = useRouter();
  if (!isMysteryBoxPreviewEnabled()) return null;
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel="Try the NOOD mystery box animation preview"
      activeOpacity={0.9}
      onPress={() => router.push('/account/mystery-box' as any)}
      style={styles.card}
    >
      <LinearGradient colors={['#2D1A16', '#100F16']} style={StyleSheet.absoluteFillObject} />
      <View style={styles.iconWrap}>
        <LinearGradient colors={['#FF9A51', '#D74414']} style={StyleSheet.absoluteFillObject} />
        <Ionicons name="cube-outline" size={31} color="#FFF4E6" />
      </View>
      <View style={styles.copy}>
        <Text style={styles.title}>Mystery Box</Text>
        <Text style={styles.subtitle}>Four taps. A surprise reveal.</Text>
        <Text style={styles.preview}>Animation preview · no real rewards</Text>
      </View>
      <Ionicons name="chevron-forward" color="#FFAC75" size={22} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: { marginBottom: 16, overflow: 'hidden', borderRadius: 24, borderWidth: 1,
    borderColor: '#704029', padding: 16, flexDirection: 'row', alignItems: 'center', gap: 13 },
  iconWrap: { width: 56, height: 56, borderRadius: 18, overflow: 'hidden',
    alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#FFD5A4' },
  copy: { flex: 1 },
  title: { fontSize: 19, color: '#FFFFFF', fontWeight: '900' },
  subtitle: { fontSize: 13, lineHeight: 18, marginTop: 4, color: '#F0D4C5' },
  preview: { fontSize: 11, lineHeight: 15, marginTop: 5, color: '#FFB88F', fontWeight: '700' },
});
