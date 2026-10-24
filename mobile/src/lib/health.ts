/**
 * Política de qualidade: decide resolução/bitrate e avisos a partir de
 * temperatura, bateria e rede. Pura, para ser testada sem aparelho.
 */

export type ThermalState = 'nominal' | 'fair' | 'serious' | 'critical';
export type Profile = '1080p30' | '720p30' | '540p30' | '480p24';
export type ConnectionQuality = 'boa' | 'instável' | 'ruim' | 'sem internet';

export const PROFILES: Record<Profile, { width: number; height: number; fps: number; liveKbps: number }> = {
  '1080p30': { width: 1920, height: 1080, fps: 30, liveKbps: 4500 },
  '720p30': { width: 1280, height: 720, fps: 30, liveKbps: 2500 },
  '540p30': { width: 960, height: 540, fps: 30, liveKbps: 1400 },
  '480p24': { width: 854, height: 480, fps: 24, liveKbps: 800 },
};

const ORDER: Profile[] = ['1080p30', '720p30', '540p30', '480p24'];

export interface DeviceHealth {
  thermal: ThermalState;
  /** 0–1, ou -1 se desconhecido. */
  batteryLevel: number;
  charging: boolean;
  lowPowerMode: boolean;
  /** Banda de subida medida pelo encoder, em kbps; null = sem medida. */
  uplinkKbps: number | null;
  online: boolean;
  freeDiskBytes: number | null;
}

export interface Recommendation {
  /** Perfil da gravação local. */
  recordProfile: Profile;
  /** Perfil e bitrate da live (pode ser menor que a gravação local). */
  liveProfile: Profile;
  liveKbps: number;
  connection: ConnectionQuality;
  warnings: string[];
  /** true quando devemos sugerir o modo economia. */
  suggestSaver: boolean;
}

export function connectionQuality(online: boolean, uplinkKbps: number | null): ConnectionQuality {
  if (!online) return 'sem internet';
  if (uplinkKbps == null) return 'instável';
  if (uplinkKbps >= 3000) return 'boa';
  if (uplinkKbps >= 1200) return 'instável';
  return 'ruim';
}

function step(p: Profile, n: number): Profile {
  return ORDER[Math.min(ORDER.length - 1, ORDER.indexOf(p) + n)]!;
}

/** Minutos de gravação que cabem no disco no perfil escolhido (aprox.). */
export function minutesOfDisk(freeBytes: number, profile: Profile): number {
  // gravação local ~ 2x o bitrate da live
  const bytesPerMin = (PROFILES[profile].liveKbps * 2 * 1000 * 60) / 8;
  return Math.floor(freeBytes / bytesPerMin);
}

export function recommend(h: DeviceHealth, preferred: Profile = '1080p30', saverMode = false): Recommendation {
  const warnings: string[] = [];
  let record = saverMode ? step(preferred, 1) : preferred;

  if (h.thermal === 'fair') warnings.push('Celular esquentando: deixe na sombra e tire a capinha.');
  if (h.thermal === 'serious') {
    record = step(record, 1);
    warnings.push('Celular quente: qualidade reduzida para não desligar.');
  }
  if (h.thermal === 'critical') {
    record = '480p24';
    warnings.push('Temperatura crítica: live em qualidade mínima. A gravação continua.');
  }

  if (h.batteryLevel >= 0 && !h.charging) {
    if (h.batteryLevel <= 0.1) warnings.push('Bateria em 10%: ligue o carregador ou power bank agora.');
    else if (h.batteryLevel <= 0.2) warnings.push('Bateria baixa: conecte o carregador.');
  }
  if (h.lowPowerMode) record = step(record, 1);

  if (h.freeDiskBytes != null) {
    const mins = minutesOfDisk(h.freeDiskBytes, record);
    if (mins < 30) warnings.push(`Pouco espaço: cabem ~${mins} min de gravação.`);
  }

  const connection = connectionQuality(h.online, h.uplinkKbps);
  // A live usa no máximo ~75% da banda medida, nunca acima do perfil.
  let live = record;
  if (h.uplinkKbps != null) {
    while (PROFILES[live].liveKbps > h.uplinkKbps * 0.75 && live !== '480p24') live = step(live, 1);
  }
  const liveKbps = h.uplinkKbps != null ? Math.min(PROFILES[live].liveKbps, Math.round(h.uplinkKbps * 0.75)) : PROFILES[live].liveKbps;

  if (connection === 'sem internet') warnings.push('Sem internet: gravando no celular, a live volta sozinha.');
  else if (connection === 'ruim') warnings.push('Internet fraca: live em qualidade baixa.');

  return {
    recordProfile: record,
    liveProfile: live,
    liveKbps: Math.max(300, liveKbps),
    connection,
    warnings,
    suggestSaver: h.thermal === 'serious' || h.thermal === 'critical' || (h.batteryLevel >= 0 && h.batteryLevel <= 0.2 && !h.charging),
  };
}
