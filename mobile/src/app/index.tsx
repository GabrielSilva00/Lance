import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, type Clip, type Game, type MyPlan } from '../api/client';
import { Avatar, Icon, Wordmark, type IconName } from '../components/ui';
import { StartSheet } from '../components/StartSheet';
import { ViewerHome } from '../components/ViewerHome';
import { offerUpgrade } from '../state/checkout';
import { clipThumb, gameThumb } from '../state/gameMedia';
import { localStore } from '../state/localStore';
import { PLATFORMS } from '../state/liveTargets';
import { loadProfilePhoto } from '../state/profile';
import { DEFAULT_PREFS, isOnboarded, loadPrefs, savePrefs, type RecorderPrefs } from '../state/prefs';
import type { Entitlements } from '../state/plan';
import { proOnly } from '../lib/upsell';
import { useSession } from '../state/session';
import { colors, fonts } from '../theme';

const MONTHS = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
const SPORT: Record<string, string> = {
  futsal: 'Futsal',
  society: 'Society',
  futebol: 'Campo',
  volei: 'Vôlei',
  basquete: 'Basquete',
  handebol: 'Handebol',
  beach_tennis: 'Beach tennis',
};

export default function Home() {
  const { ready, user, channel, offline, plan: entitlements, account } = useSession();
  const [games, setGames] = useState<Game[]>([]);
  const [clips, setClips] = useState<Clip[]>([]);
  const [plan, setPlan] = useState<MyPlan | null>(null);
  const [prefs, setPrefs] = useState<RecorderPrefs>(DEFAULT_PREFS);
  const [busy, setBusy] = useState(false);
  const [startOpen, setStartOpen] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);

  // Primeiro acesso: passo a passo de cada botão antes de gravar.
  useEffect(() => {
    if (user && account?.role !== 'viewer') void isOnboarded().then((ok) => !ok && router.replace('/welcome'));
  }, [user, account?.role]);

  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      api
        .myGames()
        .then((r) => setGames(r.games))
        .catch(() => {});
      api
        .myPlan()
        .then(setPlan)
        .catch(() => {});
      if (channel)
        api
          .channel(channel.handle)
          .then(async (r) => {
            setClips(r.clips);
            // cortes do celular sem miniatura (de versões antigas): gera agora
            const missing = r.clips.filter((c) => !c.thumbUrl && c.videoUrl?.startsWith('file:')).slice(0, 12);
            if (missing.length === 0) return;
            for (const c of missing) {
              const t = await clipThumb(c.videoUrl!);
              if (t) await localStore.updateClip(c.id, { thumbUrl: t }).catch(() => {});
              c.thumbUrl = t;
            }
            setClips([...r.clips]);
          })
          .catch(() => {});
      setPhoto(loadProfilePhoto());
      void loadPrefs().then(setPrefs);
    }, [user, channel]),
  );

  if (!ready) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
  if (!user) return <Redirect href="/login" />;
  if (account?.role === 'viewer') return <ViewerHome />;

  // Gravar: usa a última configuração (esporte, formato, placar, live ou só gravar);
  // pergunta só os times (nome e escudo), que mudam a cada jogo.
  const quickStart = async (home: string, away: string) => {
    setBusy(true);
    try {
      void savePrefs({ lastHome: home, lastAway: away });
      const g = await api.createGame({
        sport: prefs.sport,
        homeTeam: { name: home },
        awayTeam: { name: away },
        visibility: offline ? 'private' : 'public',
        orientation: prefs.orientation,
        display: prefs.display,
        mode: entitlements.plan === 'pro' ? prefs.mode : 'record',
      });
      setStartOpen(false);
      router.push(`/game/${g.id}/record`);
    } catch (e) {
      if (!offerUpgrade(e)) Alert.alert('Sem conexão', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  // Tira jogos encerrados da lista (os cortes continuam em "Cortes").
  const hideGames = (ids: string[]) => {
    const n = ids.length;
    Alert.alert(n === 1 ? 'Tirar este jogo da lista?' : `Tirar ${n} jogos encerrados da lista?`, 'Os cortes continuam salvos em Cortes.', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Tirar da lista',
        style: 'destructive',
        onPress: async () => {
          setGames((gs) => gs.filter((g) => !ids.includes(g.id)));
          const failed = (
            await Promise.all(
              ids.map((id) =>
                api.updateGame(id, { hidden: true }).then(
                  () => false,
                  () => true,
                ),
              ),
            )
          ).some(Boolean);
          if (failed) {
            Alert.alert('Não deu para tirar todos', 'Confira a conexão e tente de novo.');
            api
              .myGames()
              .then((r) => setGames(r.games))
              .catch(() => {});
          }
        },
      },
    ]);
  };

  return (
    <>
      <StartSheet
        open={startOpen}
        busy={busy}
        initial={{ home: '', away: '' }}
        onClose={() => setStartOpen(false)}
        onStart={(h, a) => void quickStart(h, a)}
      />
      <HomeView
        onHide={hideGames}
        name={user.displayName}
        photo={photo}
        offline={offline}
        entitlements={account ? entitlements : undefined}
        games={games}
        clips={clips}
        plan={plan}
        prefs={prefs}
        busy={busy}
        onRecord={() => setStartOpen(true)}
      />
    </>
  );
}

/** Tela inicial (separada para dar para pré-visualizar sem login). */
export function HomeView(p: {
  name: string;
  offline: boolean;
  games: Game[];
  clips: Clip[];
  plan: MyPlan | null;
  prefs: RecorderPrefs;
  busy: boolean;
  onRecord: () => void;
  onHide?: (ids: string[]) => void;
  photo?: string | null;
  /** Conta local: mostra o teste grátis ou o convite para o Pro. */
  entitlements?: Entitlements;
}) {
  const insets = useSafeAreaInsets();
  const freeLeft = !p.offline && p.plan?.plan === 'free' && p.plan.limits.gamesPerMonth != null ? p.plan.limits.gamesPerMonth - p.plan.usage.gamesThisMonth : null;
  // a última configuração usada (o "GRAVAR AGORA" repete ela)
  const chips = [
    p.prefs.mode === 'live' && p.entitlements?.plan !== 'free' ? `Ao vivo · ${PLATFORMS[p.prefs.livePlatform]?.name ?? 'YouTube'}` : 'Só gravar',
    SPORT[p.prefs.sport] ?? p.prefs.sport,
    p.prefs.orientation === 'portrait' ? 'Em pé' : 'Deitado',
    p.prefs.display.scoreboard ? 'Placar' : 'Sem placar',
  ];
  const thumbFor = (g: Game) => gameThumb(g.id) ?? p.clips.find((c) => c.gameId === g.id && c.thumbUrl)?.thumbUrl ?? null;

  return (
    <ScrollView style={s.root} contentContainerStyle={{ paddingTop: insets.top + 14, paddingBottom: insets.bottom + 32 }} showsVerticalScrollIndicator={false}>
      {/* topo */}
      <View style={[s.pad, s.row, { justifyContent: 'space-between' }]}>
        <Wordmark size={28} />
        <Pressable onPress={() => router.push('/profile')} accessibilityLabel="Meu perfil" hitSlop={8}>
          <Avatar name={p.name} size={40} uri={p.photo} />
        </Pressable>
      </View>
      <View style={{ height: 16 }} />

      {/* destaque: gravar */}
      <View style={s.pad}>
        <Pressable onPress={p.onRecord} disabled={p.busy} style={({ pressed }) => [s.hero, pressed && { transform: [{ scale: 0.99 }] }]}>
          <View style={s.stripeA} />
          <View style={s.stripeB} />
          <Text style={s.kicker}>PRONTO PARA O JOGO</Text>
          <Text style={s.heroTitle}>GRAVE O JOGO.{'\n'}CORTE O LANCE.</Text>
          <View style={[s.row, { marginTop: 16, gap: 10 }]}>
            <View style={s.recBtn}>
              {p.busy ? <ActivityIndicator color="#fff" /> : <View style={s.recDot} />}
              <Text style={s.recText}>GRAVAR AGORA</Text>
            </View>
          </View>
          <View style={[s.row, { marginTop: 12, gap: 6, flexWrap: 'wrap' }]}>
            {chips.map((c) => (
              <View key={c} style={s.chip}>
                <Text style={s.chipText}>{c}</Text>
              </View>
            ))}
          </View>
        </Pressable>
      </View>

      {/* atalhos */}
      <View style={[s.pad, s.row, { gap: 8, marginTop: 10 }]}>
        <Tile icon="add" label="Novo jogo" sub="times e escudos" onPress={() => router.push('/game/new')} />
        <Tile
          icon="radio-outline"
          label="Ao vivo"
          sub={p.entitlements && p.entitlements.plan !== 'pro' ? 'Pro' : 'YouTube · Insta'}
          onPress={() => (p.entitlements && p.entitlements.plan !== 'pro' ? proOnly('live') : router.push({ pathname: '/game/new', params: { live: 'youtube' } }))}
        />
        <Tile icon="options-outline" label="Ajustes" sub="espera, pausa, botões" onPress={() => router.push('/settings')} />
      </View>

      {p.entitlements && <PlanBanner e={p.entitlements} />}

      {/* números: jogos gravados em destaque */}
      {p.games.length > 0 && (
        <View style={s.pad}>
          <View style={s.bigStat}>
            <Text style={s.bigNum}>{p.games.length}</Text>
            <View style={{ flex: 1 }}>
              <Text style={s.bigLabel}>{p.games.length === 1 ? 'JOGO GRAVADO' : 'JOGOS GRAVADOS'}</Text>
              <Text style={s.bigSub}>Toque num jogo para ver inteiro ou só os melhores momentos.</Text>
            </View>
          </View>
        </View>
      )}

      {/* últimos cortes */}
      <SectionHead title="Últimos lances" action={p.clips.length ? 'VER TODOS' : undefined} onAction={() => router.push('/channel')} />
      {p.clips.length === 0 ? (
        <View style={[s.pad]}>
          <View style={s.empty}>
            <Icon name="film-outline" size={26} color={colors.faint} />
            <Text style={s.emptyText}>Seus lances aparecem aqui.</Text>
          </View>
        </View>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 20, gap: 10 }}>
          {p.clips.slice(0, 10).map((c) => (
            <Pressable key={c.id} onPress={() => router.push(`/clip/${c.id}`)} style={({ pressed }) => [s.clip, pressed && { opacity: 0.8 }]}>
              {c.thumbUrl ? (
                <Image source={{ uri: c.thumbUrl }} style={s.clipImg} />
              ) : (
                <View style={[s.clipImg, s.clipNoImg]}>
                  <Icon name="play" size={22} color={colors.accent} />
                </View>
              )}
              <View style={s.clipPlay}>
                <Icon name="play" size={12} color={colors.accentInk} />
              </View>
              {c.durationSec != null && <Text style={s.clipDur}>{Math.round(c.durationSec)}s</Text>}
              <Text style={s.clipTitle} numberOfLines={2}>
                {c.title}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      )}

      {/* plano */}
      {freeLeft != null && (
        <View style={s.pad}>
          <Pressable onPress={() => router.push('/plans')} style={s.plan}>
            <View style={{ flex: 1 }}>
              <Text style={s.planTitle}>{freeLeft > 0 ? `${freeLeft} ${freeLeft === 1 ? 'jogo grátis' : 'jogos grátis'} este mês` : 'Jogos grátis do mês usados'}</Text>
              <Text style={s.planSub}>Live, voz, escudos e mais.</Text>
            </View>
            <Text style={s.planCta}>VER PRO →</Text>
          </Pressable>
        </View>
      )}

      {/* jogos */}
      <SectionHead
        title="Jogos"
        action={p.onHide && p.games.some((g) => g.status === 'ended') ? 'LIMPAR ENCERRADOS' : undefined}
        onAction={() => p.onHide?.(p.games.filter((g) => g.status === 'ended').map((g) => g.id))}
      />
      <View style={s.pad}>
        {p.games.length === 0 ? (
          <Text style={s.emptyText}>Nenhum jogo ainda.</Text>
        ) : (
          p.games.slice(0, 12).map((g) => <GameRow key={g.id} game={g} thumb={thumbFor(g)} onHide={p.onHide && g.status === 'ended' ? () => p.onHide!([g.id]) : undefined} />)
        )}
      </View>

      {/* ajuda */}
      <SectionHead title="Aprenda" />
      <View style={[s.pad, { gap: 8 }]}>
        <Guide icon="school-outline" title="Como usar cada botão" sub="CORTAR, voz, controle, placar" onPress={() => router.push('/help')} />
        <Guide icon="logo-youtube" title="Live no YouTube e Instagram" sub="Passo a passo com links" onPress={() => router.push('/live-help')} />
        {!p.offline && <Guide icon="sparkles-outline" title="Achar meus lances com IA" sub="Mande a foto do jogador" onPress={() => router.push('/find-player')} />}
      </View>
    </ScrollView>
  );
}

function Tile(p: { icon: IconName; label: string; sub: string; onPress: () => void }) {
  return (
    <Pressable onPress={p.onPress} style={({ pressed }) => [s.tile, pressed && { opacity: 0.7 }]}>
      <View style={s.tileIcon}>
        <Icon name={p.icon} size={20} color={colors.accent} />
      </View>
      <Text style={s.tileLabel}>{p.label}</Text>
      <Text style={s.tileSub} numberOfLines={1}>
        {p.sub}
      </Text>
    </Pressable>
  );
}

function Stat(p: { value: number; label: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <Text style={s.statNum}>{p.value}</Text>
      <Text style={s.statLabel}>{p.label}</Text>
    </View>
  );
}

function SectionHead(p: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={[s.pad, s.row, { justifyContent: 'space-between', marginTop: 28, marginBottom: 12 }]}>
      <View style={s.row}>
        <View style={s.tick} />
        <Text style={s.sectionTitle}>{p.title}</Text>
      </View>
      {p.action && (
        <Pressable onPress={p.onAction} hitSlop={8}>
          <Text style={s.sectionAction}>{p.action}</Text>
        </Pressable>
      )}
    </View>
  );
}

function GameRow({ game, onHide, thumb }: { game: Game & { createdAt?: number }; onHide?: () => void; thumb: string | null }) {
  const d = new Date(game.createdAt ?? Date.now());
  const live = game.status === 'live';
  const status = live ? (game.mode === 'live' ? 'AO VIVO' : 'GRAVANDO') : game.status === 'ended' ? 'ENCERRADO' : 'NOVO';
  return (
    <Pressable
      onPress={() => router.push(game.status === 'ended' ? `/game/${game.id}` : `/game/${game.id}/record`)}
      onLongPress={onHide}
      style={({ pressed }) => [s.game, pressed && { opacity: 0.6 }]}
    >
      {/* miniatura do jogo com a data por cima */}
      <View style={s.gameThumb}>
        {thumb ? <Image source={{ uri: thumb }} style={StyleSheet.absoluteFill} /> : null}
        <View style={s.dateBadge}>
          <Text style={s.dateDay}>{String(d.getDate()).padStart(2, '0')}</Text>
          <Text style={s.dateMonth}>{MONTHS[d.getMonth()]}</Text>
        </View>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.gameTitle} numberOfLines={1}>
          {game.homeTeam.name} <Text style={{ color: colors.faint }}>x</Text> {game.awayTeam.name}
        </Text>
        <Text style={[s.gameMeta, live && { color: colors.rec }]}>
          {status} · {SPORT[game.sport] ?? game.sport}
          {game.mode === 'live' ? ' · LIVE' : ''}
        </Text>
      </View>
      {game.display.scoreboard ? (
        <Text style={s.score}>
          {game.scoreboard.home}
          <Text style={{ color: colors.faint }}>-</Text>
          {game.scoreboard.away}
        </Text>
      ) : (
        <Icon name="chevron-forward" size={18} color={colors.faint} />
      )}
      {onHide && (
        <Pressable onPress={onHide} hitSlop={10} style={s.hide} accessibilityLabel="Tirar da lista">
          <Icon name="close" size={16} color={colors.muted} />
        </Pressable>
      )}
    </Pressable>
  );
}

function Guide(p: { icon: IconName; title: string; sub: string; onPress: () => void }) {
  return (
    <Pressable onPress={p.onPress} style={({ pressed }) => [s.guide, pressed && { opacity: 0.7 }]}>
      <Icon name={p.icon} size={22} color={colors.accent} />
      <View style={{ flex: 1 }}>
        <Text style={s.guideTitle}>{p.title}</Text>
        <Text style={s.guideSub}>{p.sub}</Text>
      </View>
      <Icon name="chevron-forward" size={18} color={colors.faint} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  pad: { paddingHorizontal: 20 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  hello: { color: colors.muted, fontFamily: fonts.bodyMedium, fontSize: 15, marginTop: 14, marginBottom: 12 },

  hero: { backgroundColor: '#15171B', borderRadius: 10, padding: 20, overflow: 'hidden', borderWidth: 1, borderColor: colors.line },
  stripeA: { position: 'absolute', right: -60, top: -40, width: 90, height: 320, backgroundColor: colors.accent, transform: [{ rotate: '24deg' }] },
  stripeB: { position: 'absolute', right: 26, top: -40, width: 16, height: 320, backgroundColor: colors.accent, opacity: 0.35, transform: [{ rotate: '24deg' }] },
  kicker: { color: colors.accent, fontFamily: fonts.label, fontSize: 12, letterSpacing: 1.6 },
  heroTitle: { color: '#F3F2EE', fontFamily: fonts.display, fontSize: 40, lineHeight: 40, marginTop: 8, includeFontPadding: false, maxWidth: '85%' },
  heroSub: { color: colors.muted, fontFamily: fonts.body, fontSize: 14, lineHeight: 20, marginTop: 10, maxWidth: '80%' },
  recBtn: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.rec, height: 52, paddingHorizontal: 18, borderRadius: 6 },
  recDot: { width: 14, height: 14, borderRadius: 7, backgroundColor: '#fff' },
  recText: { color: '#fff', fontFamily: fonts.heading, fontSize: 20, letterSpacing: 1.2 },
  chip: { borderWidth: 1, borderColor: '#2B2E35', borderRadius: 3, paddingHorizontal: 8, paddingVertical: 3 },
  chipText: { color: '#A3A7AE', fontFamily: fonts.label, fontSize: 12, letterSpacing: 0.8 },

  tile: { flex: 1, backgroundColor: colors.surface, borderRadius: 8, padding: 12, gap: 3 },
  tileIcon: { width: 34, height: 34, borderRadius: 4, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  tileLabel: { color: colors.fg, fontFamily: fonts.heading, fontSize: 17, textTransform: 'uppercase' },
  tileSub: { color: colors.faint, fontFamily: fonts.body, fontSize: 12 },

  stats: {
    flexDirection: 'row',
    marginTop: 10,
    marginHorizontal: 20,
    paddingHorizontal: 0,
    paddingVertical: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  statNum: { color: colors.fg, fontFamily: fonts.display, fontSize: 30, includeFontPadding: false },
  statLabel: { color: colors.muted, fontFamily: fonts.label, fontSize: 11, letterSpacing: 1.2 },
  statSep: { width: StyleSheet.hairlineWidth, backgroundColor: colors.line },

  tick: { width: 14, height: 3, backgroundColor: colors.accent },
  sectionTitle: { color: colors.fg, fontFamily: fonts.heading, fontSize: 15, letterSpacing: 1.6, textTransform: 'uppercase' },
  sectionAction: { color: colors.accent, fontFamily: fonts.heading, fontSize: 14, letterSpacing: 1 },

  clip: { width: 168 },
  clipImg: { width: 168, aspectRatio: 16 / 10, borderRadius: 6, backgroundColor: '#000' },
  clipNoImg: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  clipPlay: { position: 'absolute', left: 8, top: 8, width: 24, height: 24, borderRadius: 3, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  clipDur: {
    position: 'absolute',
    right: 8,
    top: 8,
    color: '#fff',
    backgroundColor: 'rgba(0,0,0,0.7)',
    fontFamily: fonts.heading,
    fontSize: 12,
    paddingHorizontal: 5,
    borderRadius: 3,
    overflow: 'hidden',
  },
  clipTitle: { color: colors.fg, fontFamily: fonts.bodyMedium, fontSize: 13, lineHeight: 17, marginTop: 6 },

  empty: { alignItems: 'center', gap: 8, padding: 22, borderRadius: 8, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.line },
  emptyText: { color: colors.muted, fontFamily: fonts.body, fontSize: 14, textAlign: 'center', lineHeight: 20 },

  plan: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 24, padding: 16, borderRadius: 8, backgroundColor: colors.accent },
  planTitle: { color: colors.accentInk, fontFamily: fonts.heading, fontSize: 18, textTransform: 'uppercase' },
  planSub: { color: colors.accentInk, fontFamily: fonts.body, fontSize: 13, opacity: 0.8, marginTop: 2 },
  planCta: { color: colors.accentInk, fontFamily: fonts.heading, fontSize: 15, letterSpacing: 1 },
  offline: { color: colors.faint, fontFamily: fonts.label, fontSize: 12, letterSpacing: 1.2, marginTop: 20 },

  game: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  date: { width: 42, height: 48, borderRadius: 4, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  dateDay: { color: '#fff', fontFamily: fonts.display, fontSize: 18, lineHeight: 19, includeFontPadding: false },
  dateMonth: { color: 'rgba(255,255,255,0.8)', fontFamily: fonts.label, fontSize: 10, letterSpacing: 1 },
  gameTitle: { color: colors.fg, fontFamily: fonts.bodyBold, fontSize: 15 },
  gameMeta: { color: colors.muted, fontFamily: fonts.label, fontSize: 12, letterSpacing: 1.1, marginTop: 2 },
  gear: { width: 38, height: 38, borderRadius: 4, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  gameThumb: { width: 92, aspectRatio: 16 / 10, borderRadius: 4, overflow: 'hidden', backgroundColor: colors.surface, justifyContent: 'flex-end' },
  dateBadge: { alignSelf: 'flex-start', backgroundColor: 'rgba(0,0,0,0.65)', paddingHorizontal: 6, paddingVertical: 2, borderTopRightRadius: 4, alignItems: 'center' },
  bigStat: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 12, padding: 16, borderRadius: 8, backgroundColor: colors.surface, borderLeftWidth: 4, borderLeftColor: colors.accent },
  bigNum: { color: colors.fg, fontFamily: fonts.display, fontSize: 56, includeFontPadding: false, minWidth: 56, textAlign: 'center' },
  bigLabel: { color: colors.fg, fontFamily: fonts.heading, fontSize: 20, letterSpacing: 1 },
  bigSub: { color: colors.muted, fontFamily: fonts.body, fontSize: 13, marginTop: 2 },
  hide: { width: 30, height: 30, borderRadius: 4, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  score: { color: colors.fg, fontFamily: fonts.display, fontSize: 24, includeFontPadding: false },

  guide: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: colors.surface, borderRadius: 8, padding: 14 },
  guideTitle: { color: colors.fg, fontFamily: fonts.heading, fontSize: 17, letterSpacing: 0.3 },
  guideSub: { color: colors.muted, fontFamily: fonts.body, fontSize: 13 },
});

/** Teste grátis (dias que faltam) ou convite para o Pro depois do teste. */
function PlanBanner({ e }: { e: Entitlements }) {
  if (e.plan === 'pro' && !e.trial) return null;
  const trial = e.trial;
  return (
    <View style={s.pad}>
      <Pressable onPress={() => router.push('/plans')} style={({ pressed }) => [s.plan, { marginTop: 14 }, pressed && { opacity: 0.85 }]}>
        <View style={{ flex: 1 }}>
          <Text style={s.planTitle}>
            {trial ? `PRO GRÁTIS · ${e.trialDaysLeft === 1 ? 'ÚLTIMO DIA' : `FALTAM ${e.trialDaysLeft} DIAS`}` : e.trialEnded ? 'SEU TESTE DO PRO ACABOU' : 'VOCÊ ESTÁ NO GRÁTIS'}
          </Text>
          <Text style={s.planSub}>
            {trial
              ? 'Tudo liberado. Depois vira Grátis, sem cobrança.'
              : 'Grave e corte à vontade. Live, voz e escudos no Pro.'}
          </Text>
        </View>
        <Text style={s.planCta}>{trial ? 'PLANOS →' : 'VER PRO →'}</Text>
      </Pressable>
    </View>
  );
}
