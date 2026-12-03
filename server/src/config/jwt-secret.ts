import { randomBytes } from 'node:crypto';

// No persistent default credential, even in development. Production must configure one.
const ephemeralSecret = randomBytes(48).toString('hex');
function obviouslyPredictable(secret: string): boolean {
  const normalized = secret.toLowerCase().replace(/[^a-z0-9]/g, '');
  const sequences = ['abcdefghijklmnopqrstuvwxyz', '0123456789', 'qwertyuiopasdfghjklzxcvbnm'];
  for (const sequence of sequences.flatMap(value => [value, [...value].reverse().join('')])) {
    for (let offset = 0; offset + 10 <= sequence.length; offset++) {
      if (normalized.includes(sequence.slice(offset, offset + 10))) return true;
    }
  }
  for (let size = 1; size <= Math.floor(secret.length / 2); size++) {
    if (secret.length % size === 0 && secret.slice(0, size).repeat(secret.length / size) === secret) return true;
  }
  return /password|letmein|happy[-_ ]?casino[-_ ]?(secret|jwt)/i.test(secret);
}
export function jwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  const knownDefault = /super[-_ ]?secret|change[-_ ]?(in[-_ ]?)?production|change[-_ ]?me|your[-_ ].*(secret|jwt)|default|example/i;
  // These checks only reject obvious weakness: text inspection cannot prove entropy.
  const acceptable = typeof secret === 'string' && secret.length >= 32 && new Set(secret).size >= 12 && !knownDefault.test(secret) && !obviouslyPredictable(secret);
  if (process.env.NODE_ENV === 'production' && !acceptable) throw new Error('JWT_SECRET debe generarse criptográficamente, con al menos 32 caracteres y sin patrones/valores predeterminados en producción');
  return acceptable ? secret : ephemeralSecret;
}
