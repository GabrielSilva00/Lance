import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import type { TutorialVisual as V } from '../lib/tutorial';
import { colors, fonts } from '../theme';
import { Icon } from './ui';

/** Desenho simples do botão/recurso explicado, no estilo da tela de gravação. */
export function TutorialVisual({ kind }: { kind: V }) {
  const pulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.9, duration: 500, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 500, useNativeDriver: true }),
        Animated.delay(700),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  const cutButton = (sub: string) => (
    <Animated.View style={[v.ring, { transform: [{ scale: pulse }] }]}>
      <View style={v.inner}>
        <Text style={v.cutText}>CORTAR</Text>
        <Text style={v.cutSub}>{sub}</Text>
      </View>
    </Animated.View>
  );

  let body: React.ReactNode;
  switch (kind) {
    case 'cut':
      body = (
        <>
          <View style={v.timeline}>
            {Array.from({ length: 12 }).map((_, i) => (
              <View key={i} style={[v.tick, i >= 8 && { backgroundColor: colors.accent }]} />
            ))}
          </View>
          <Text style={v.caption}>OS ÚLTIMOS 30s VIRAM UM CORTE</Text>
          {cutButton('30s')}
        </>
      );
      break;
    case 'hold':
      body = (
        <>
          {cutButton('SEGURE: 60s')}
          <View style={[v.row, { marginTop: 14 }]}>
            <Icon name="hand-left-outline" size={20} color={colors.accent} />
            <Text style={v.caption}>SEGURE ATÉ VIBRAR</Text>
          </View>
        </>
      );
      break;
    case 'score':
    case 'logos':
      body = (
        <>
          <View style={v.bug}>
            {kind === 'logos' ? <Icon name="shield" size={20} color={colors.accent} /> : <View style={[v.bar, { backgroundColor: colors.accent }]} />}
            <Text style={v.bugName}>CASA</Text>
            <Animated.Text style={[v.bugNum, { transform: [{ scale: pulse }] }]}>2</Animated.Text>
            <View style={v.sep} />
            {kind === 'logos' ? <Icon name="shield-half" size={20} color="#2F6FED" /> : <View style={[v.bar, { backgroundColor: '#2F6FED' }]} />}
            <Text style={v.bugName}>VIS</Text>
            <Text style={v.bugNum}>1</Text>
            <View style={v.sep} />
            <Text style={v.bugClock}>12:30</Text>
            <Text style={v.bugClock}>1ºT</Text>
          </View>
          <Text style={[v.caption, { marginTop: 14 }]}>{kind === 'logos' ? 'O ESCUDO VAI PARA O VÍDEO' : 'TOQUE NO NÚMERO = GOL · SEGURE = TIRA'}</Text>
        </>
      );
      break;
    case 'tags':
      body = (
        <View style={[v.row, { flexWrap: 'wrap', justifyContent: 'center' }]}>
          {['GOL', 'DEFESA', 'FALTA', 'JOGADA'].map((t, i) => (
            <Animated.View key={t} style={[v.tag, i === 0 && { borderColor: colors.accent, transform: [{ scale: pulse }] }]}>
              <Text style={v.tagText}>{t}</Text>
            </Animated.View>
          ))}
        </View>
      );
      break;
    case 'missed':
      body = (
        <>
          <Animated.View style={[v.square, { transform: [{ scale: pulse }] }]}>
            <Icon name="play-back" size={26} color="#fff" />
          </Animated.View>
          <View style={[v.row, { marginTop: 14 }]}>
            {[1, 2, 5, 10].map((m) => (
              <View key={m} style={[v.chip, m === 2 && { borderColor: colors.accent }]}>
                <Text style={v.chipNum}>{m}</Text>
                <Text style={v.chipUnit}>MIN</Text>
              </View>
            ))}
          </View>
        </>
      );
      break;
    case 'voice':
      body = (
        <>
          <View style={v.bubble}>
            <Text style={v.bubbleText}>“CORTA!”</Text>
          </View>
          <Animated.View style={[v.mic, { transform: [{ scale: pulse }] }]}>
            <Icon name="mic" size={34} color={colors.accentInk} />
          </Animated.View>
        </>
      );
      break;
    case 'volume':
      body = (
        <View style={[v.row, { gap: 26 }]}>
          <View style={v.phone}>
            <Animated.View style={[v.volKey, { top: 26, transform: [{ scale: pulse }] }]} />
            <View style={[v.volKey, { top: 58 }]} />
          </View>
          <Icon name="add" size={22} color={colors.muted} />
          <View style={v.remote}>
            <Icon name="bluetooth" size={18} color={colors.accent} />
            <Animated.View style={[v.remoteBtn, { transform: [{ scale: pulse }] }]} />
          </View>
        </View>
      );
      break;
    case 'pause':
      body = (
        <>
          <View style={v.preview}>
            <View style={[v.blur, { backgroundColor: 'rgba(0,0,0,0.35)' }]} />
            <Text style={[v.wm, { transform: [] }]}>INTERVALO</Text>
            <Text style={[v.caption, { marginBottom: 0, color: '#fff' }]}>FURACÃO 2 X 1 LEÕES</Text>
          </View>
          <View style={[v.row, { marginTop: 12 }]}>
            <Icon name="pause" size={18} color={colors.accent} />
            <Text style={[v.caption, { marginBottom: 0 }]}>♪ MÚSICA NA LIVE · VÍDEO PULA O TRECHO</Text>
          </View>
        </>
      );
      break;
    case 'live':
      body = (
        <>
          <View style={[v.livePill]}>
            <View style={v.liveDot} />
            <Text style={v.liveText}>AO VIVO · YOUTUBE</Text>
          </View>
          <Text style={[v.caption, { marginTop: 14 }]}>YOUTUBE · INSTAGRAM · FACEBOOK</Text>
        </>
      );
      break;
    case 'summary':
      body = (
        <View style={v.row}>
          {[1, 2, 3].map((i) => (
            <View key={i} style={v.film}>
              <Icon name="film-outline" size={20} color={colors.muted} />
            </View>
          ))}
          <Icon name="arrow-forward" size={20} color={colors.accent} />
          <View style={[v.film, { width: 86, borderColor: colors.accent }]}>
            <Icon name="play" size={22} color={colors.accent} />
          </View>
        </View>
      );
      break;
    case 'sell':
      body = (
        <View style={v.preview}>
          <View style={v.blur} />
          <Text style={v.wm}>PRÉVIA · LANCE</Text>
          <View style={v.price}>
            <Text style={v.priceText}>BAIXAR · R$ 5,00</Text>
          </View>
        </View>
      );
      break;
    case 'ai':
      body = (
        <View style={[v.row, { gap: 14 }]}>
          <View style={v.photo}>
            <Icon name="person" size={34} color={colors.muted} />
            <Text style={v.jersey}>10</Text>
          </View>
          <Icon name="sparkles" size={22} color={colors.accent} />
          <View style={{ gap: 6 }}>
            {[true, false, true].map((ok, i) => (
              <View key={i} style={[v.clipRow, ok && { borderLeftColor: colors.accent }]}>
                <Icon name={ok ? 'checkmark' : 'close'} size={14} color={ok ? colors.accent : colors.faint} />
                <Text style={[v.clipText, !ok && { color: colors.faint }]}>Lance {i + 1}</Text>
              </View>
            ))}
          </View>
        </View>
      );
      break;
    default:
      body = <Icon name="checkmark-circle" size={72} color={colors.accent} />;
  }
  return <View style={v.stage}>{body}</View>;
}

const v = StyleSheet.create({
  stage: { height: 230, alignItems: 'center', justifyContent: 'center', backgroundColor: '#050607', borderRadius: 6, borderWidth: 1, borderColor: colors.line },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  caption: { color: colors.muted, fontFamily: fonts.label, fontSize: 12, letterSpacing: 1.3, marginBottom: 10 },
  ring: { width: 128, height: 128, borderRadius: 64, padding: 5, backgroundColor: '#fff' },
  inner: { flex: 1, borderRadius: 64, backgroundColor: colors.rec, alignItems: 'center', justifyContent: 'center' },
  cutText: { color: '#fff', fontFamily: fonts.display, fontSize: 28, includeFontPadding: false },
  cutSub: { color: '#fff', fontFamily: fonts.heading, fontSize: 13, letterSpacing: 1 },
  timeline: { flexDirection: 'row', gap: 4, marginBottom: 8 },
  tick: { width: 14, height: 8, borderRadius: 1, backgroundColor: colors.surface2 },
  bug: { flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: 'rgba(20,22,26,0.95)', height: 44, paddingRight: 10, borderRadius: 4, overflow: 'hidden' },
  bar: { width: 5, alignSelf: 'stretch' },
  bugName: { color: '#fff', fontFamily: fonts.heading, fontSize: 16 },
  bugNum: { color: '#fff', fontFamily: fonts.display, fontSize: 26, includeFontPadding: false },
  sep: { width: 1, alignSelf: 'stretch', backgroundColor: colors.line },
  bugClock: { color: '#fff', fontFamily: fonts.heading, fontSize: 16 },
  tag: { borderWidth: 1, borderColor: colors.line, borderRadius: 4, height: 40, paddingHorizontal: 14, justifyContent: 'center', backgroundColor: colors.surface, margin: 3 },
  tagText: { color: '#fff', fontFamily: fonts.heading, fontSize: 16, letterSpacing: 1 },
  square: { width: 56, height: 56, borderRadius: 4, borderWidth: 1, borderColor: colors.accent, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  chip: { width: 50, height: 50, borderRadius: 4, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  chipNum: { color: '#fff', fontFamily: fonts.display, fontSize: 20, includeFontPadding: false },
  chipUnit: { color: colors.muted, fontFamily: fonts.label, fontSize: 9, letterSpacing: 1 },
  bubble: { backgroundColor: '#fff', borderRadius: 6, paddingHorizontal: 16, paddingVertical: 8, marginBottom: 14 },
  bubbleText: { color: '#111', fontFamily: fonts.display, fontSize: 26 },
  mic: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  phone: { width: 70, height: 130, borderRadius: 10, borderWidth: 2, borderColor: colors.muted },
  volKey: { position: 'absolute', right: -7, width: 5, height: 24, borderRadius: 2, backgroundColor: colors.accent },
  remote: { width: 50, height: 80, borderRadius: 25, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'space-evenly' },
  remoteBtn: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.accent },
  livePill: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.rec, height: 40, paddingHorizontal: 14, borderRadius: 4 },
  liveDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#fff' },
  liveText: { color: '#fff', fontFamily: fonts.heading, fontSize: 18, letterSpacing: 1 },
  film: { width: 46, height: 46, borderRadius: 4, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  preview: { width: 240, height: 140, borderRadius: 4, overflow: 'hidden', backgroundColor: '#2a3a2a', alignItems: 'center', justifyContent: 'center' },
  blur: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(120,140,120,0.45)' },
  wm: { color: 'rgba(255,255,255,0.8)', fontFamily: fonts.display, fontSize: 26, transform: [{ rotate: '-18deg' }] },
  price: { position: 'absolute', bottom: 8, backgroundColor: colors.accent, borderRadius: 4, paddingHorizontal: 10, paddingVertical: 4 },
  priceText: { color: colors.accentInk, fontFamily: fonts.heading, fontSize: 14, letterSpacing: 0.8 },
  photo: { width: 74, height: 96, borderRadius: 4, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  jersey: { color: colors.accent, fontFamily: fonts.display, fontSize: 20 },
  clipRow: { flexDirection: 'row', alignItems: 'center', gap: 6, borderLeftWidth: 3, borderLeftColor: colors.line, backgroundColor: colors.surface, paddingHorizontal: 8, height: 26, borderRadius: 2 },
  clipText: { color: '#fff', fontFamily: fonts.bodyMedium, fontSize: 12 },
});
