import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, Stop } from 'react-native-svg';

// Standalone artwork for app builds that don't already contain the Khiel character.
export default function KhielAvatar({ speaking }: { speaking: boolean }) {
  const mouth = useRef(new Animated.Value(0.28)).current;
  useEffect(() => {
    if (!speaking) { mouth.setValue(0.28); return; }
    const animation = Animated.loop(Animated.sequence([1, 0.32, 0.78, 0.2].map(value =>
      Animated.timing(mouth, { toValue: value, duration: 110, useNativeDriver: true }))));
    animation.start();
    return () => animation.stop();
  }, [mouth, speaking]);
  return (
    <View style={style.shell} accessible accessibilityLabel={speaking ? 'Khiel speaking' : 'Khiel'}>
      <Svg width={84} height={84} viewBox="0 0 100 100">
        <Defs>
          <LinearGradient id="skin" x1="0" y1="0" x2="0.4" y2="1">
            <Stop offset="0" stopColor="#e0ffec"/><Stop offset="1" stopColor="#69d3ae"/>
          </LinearGradient>
        </Defs>
        <Circle cx="50" cy="50" r="49" fill="#fff1e5"/>
        <Path d="M50 26 Q48 15 57 11" stroke="#176456" strokeWidth="4" fill="none"/>
        <Circle cx="57" cy="11" r="6" fill="#ff6500"/>
        <Path d="M50 21 C5 21 7 60 25 76 Q50 104 75 76 C93 60 95 21 50 21Z" stroke="#176456" strokeWidth="2.6" fill="url(#skin)"/>
        {[33,67].map(cx => <React.Fragment key={cx}>
          <Ellipse cx={cx} cy="51" rx="10" ry="14" fill="#11292e" transform={'rotate(' + (cx < 50 ? -26 : 26) + ' ' + cx + ' 51)'}/>
          <Circle cx={cx - 2} cy="46" r="3.4" fill="white"/>
        </React.Fragment>)}
        <Path d="M14 50 Q24 0 74 24 Q88 32 87 51" fill="none" stroke="#ff6803" strokeWidth="5"/>
        <Path d="M87 57 Q87 78 64 78" stroke="#8b340e" strokeWidth="3.5" fill="none"/>
        <Circle cx="64" cy="78" r="4" fill="#8b340e"/>
        {[14,86].map(cx => <Ellipse key={cx} cx={cx} cy="53" rx="7" ry="13" fill="#ff6803"/>)}
      </Svg>
      <Animated.View style={[style.mouth, { transform: [{ scaleY: mouth }] }]} />
    </View>
  );
}
const style = StyleSheet.create({
  shell: { width: 84, height: 84 },
  mouth: { width: 15, height: 12, position: 'absolute', left: 34.5, top: 53, backgroundColor: '#10373a', borderRadius: 9 },
});
