import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { apply } = require('../plugins/withReleaseSigning.js') as { apply: (s: string) => string };

const GRADLE = `android {
    signingConfigs {
        debug {
            storeFile file('debug.keystore')
        }
    }
    buildTypes {
        debug {
            signingConfig signingConfigs.debug
        }
        release {
            // Caution!
            signingConfig signingConfigs.debug
            minifyEnabled false
        }
    }
}`;

describe('assinatura da versão da loja', () => {
  it('usa a chave de envio no release e mantém a de debug no debug', () => {
    const out = apply(GRADLE);
    expect(out).toContain("storeFile file(System.getenv('LANCE_UPLOAD_STORE_FILE'))");
    expect(out).toContain("signingConfig System.getenv('LANCE_UPLOAD_STORE_FILE') ? signingConfigs.release : signingConfigs.debug");
    expect(out.match(/signingConfig signingConfigs\.debug/g)).toHaveLength(1);
  });
  it('não aplica duas vezes', () => {
    expect(apply(apply(GRADLE))).toBe(apply(GRADLE));
  });
});
