/**
 * "Achar meus lances": a partir da foto de um jogador, a IA (Claude, com
 * visão) olha quadros de cada corte e diz em quais ele aparece no lance.
 *
 * Reconhece pelo uniforme (cor, número, chuteira, meião, faixa), corpo e
 * posição, não pelo rosto: em vídeo de quadra o rosto quase nunca aparece
 * e reconhecimento facial não é o que queremos aqui. A foto não é guardada.
 */
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod/v4';

export interface ClipFrames {
  clipId: string;
  title: string;
  /** JPEGs (base64) de alguns momentos do corte. */
  frames: string[];
}

export interface PlayerMatch {
  clipId: string;
  appears: boolean;
  confidence: 'alta' | 'media' | 'baixa';
  reason: string;
}

export interface PlayerQuery {
  photoBase64: string;
  photoType: 'image/jpeg' | 'image/png' | 'image/webp';
  /** Dica opcional de quem usa: "camisa 10 azul", "goleiro de laranja". */
  hint?: string;
}

/** Quem responde: Claude em produção, um falso nos testes. */
export type PlayerMatcher = (q: PlayerQuery, clips: ClipFrames[]) => Promise<PlayerMatch[]>;

const Result = z.object({
  clips: z.array(
    z.object({
      clipId: z.string(),
      appears: z.boolean(),
      confidence: z.enum(['alta', 'media', 'baixa']),
      reason: z.string(),
    }),
  ),
});

const SYSTEM = `Você ajuda jogadores amadores (futsal, society, vôlei, basquete) a achar os lances em que aparecem.
Você recebe a foto de referência de um jogador e, para cada corte de vídeo, alguns quadros.
Diga em quais cortes esse jogador aparece participando do lance.

Como comparar:
- Use uniforme (cor e modelo da camisa, número, short, meião, chuteira), acessórios (faixa, joelheira, braçadeira), cabelo visto de longe, porte físico e posição em quadra.
- Não use o rosto e não tente identificar quem a pessoa é: compare só a aparência geral entre a foto e os quadros.
- Dois jogadores do mesmo time têm o mesmo uniforme: só marque "alta" quando o número ou um detalhe exclusivo bater.
- Em dúvida, marque appears=false ou confidence "baixa". Errar para menos é melhor que errar para mais.

Responda em português, com um motivo curto por corte (ex.: "camisa azul nº 10 no ataque, aos 3 quadros").
Devolva um item para cada clipId recebido, com o mesmo clipId.`;

export function claudeMatcher(apiKey: string, model: string): PlayerMatcher {
  const client = new Anthropic({ apiKey });
  return async (q, clips) => {
    const content: Anthropic.Beta.BetaContentBlockParam[] = [
      { type: 'text', text: `Foto de referência do jogador${q.hint ? ` (dica de quem enviou: ${q.hint})` : ''}:` },
      { type: 'image', source: { type: 'base64', media_type: q.photoType, data: q.photoBase64 } },
    ];
    for (const c of clips) {
      content.push({ type: 'text', text: `Corte clipId=${c.clipId} ("${c.title}"), ${c.frames.length} quadros:` });
      for (const f of c.frames) content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: f } });
    }
    content.push({ type: 'text', text: 'Em quais desses cortes o jogador da foto aparece no lance?' });

    const response = await client.beta.messages.parse({
      model,
      max_tokens: 16000,
      system: SYSTEM,
      // Se o modelo recusar, o servidor tenta o substituto padrão na mesma chamada.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: betaZodOutputFormat(Result) },
      messages: [{ role: 'user', content }],
    });
    if (response.stop_reason === 'refusal') throw new Error('A IA não analisou estas imagens.');
    const out = response.parsed_output;
    if (!out) throw new Error('A IA não devolveu uma resposta válida.');
    const known = new Set(clips.map((c) => c.clipId));
    return out.clips.filter((m) => known.has(m.clipId));
  };
}
