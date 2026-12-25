import { describe, it, expect } from 'vitest';
import {
  decodeEnvBytes,
  encodeEnvText,
  sanitizeEnvExportFilename,
} from '../src/features/environment/envFileService.js';
import { LIMITS } from '../src/core/validation.js';
import { ERROR_CODES } from '../src/core/errors.js';

describe('.env verbatim preservation', () => {
  it('round-trips comments, blank lines, quotes, multiline values, CRLF/LF, Unicode, $, and = byte-for-byte', () => {
    const complexEnv = [
      '# Header comment (பூட்டு offline vault)',
      '',
      'PLAIN=hello_world=with=equals',
      "SINGLE_QUOTED='value with $VAR and spaces'",
      'DOUBLE_QUOTED="escaped \\"quote\\" and $HOME"',
      'MULTILINE_KEY="-----BEGIN DUMMY KEY-----',
      'line-two-synthetic-only',
      'line-three-unicode-தமிழ்-🔑',
      '-----END DUMMY KEY-----"',
      'TRAILING_SPACES=keep   ',
      '',
      '# Final CRLF test below',
      'LAST_KEY=ok',
    ].join('\r\n') + '\r\nMIXED_LF=line\nEND_NO_NL';

    const originalBytes = new TextEncoder().encode(complexEnv);
    const decoded = decodeEnvBytes(originalBytes);
    expect(decoded).toBe(complexEnv);

    const reEncoded = encodeEnvText(decoded);
    expect(reEncoded).toEqual(originalBytes);
  });

  it('preserves leading UTF-8 BOM byte-for-byte', () => {
    const rawText = '\uFEFF# With BOM\r\nAPP_NAME="Pootu"\r\n';
    const rawBytes = new TextEncoder().encode(rawText);
    expect(rawBytes[0]).toBe(0xef);
    expect(rawBytes[1]).toBe(0xbb);
    expect(rawBytes[2]).toBe(0xbf);

    const decoded = decodeEnvBytes(rawBytes);
    expect(decoded.charCodeAt(0)).toBe(0xfeff);
    expect(encodeEnvText(decoded)).toEqual(rawBytes);
  });

  it('rejects invalid UTF-8 bytes and oversized .env files (> 1 MiB)', () => {
    const badUtf8 = new Uint8Array([0xff, 0xfe, 0xfd]);
    expect(() => decodeEnvBytes(badUtf8)).toThrowError(
      expect.objectContaining({ code: ERROR_CODES.VALIDATION_FAILED })
    );

    const oversized = new Uint8Array(LIMITS.MAX_ENV_FILE_BYTES + 1).fill(0x41);
    expect(() => decodeEnvBytes(oversized)).toThrowError(
      expect.objectContaining({ code: ERROR_CODES.FILE_TOO_LARGE })
    );
    expect(() => encodeEnvText('A'.repeat(LIMITS.MAX_ENV_FILE_BYTES + 1))).toThrowError(
      expect.objectContaining({ code: ERROR_CODES.FIELD_TOO_LARGE })
    );
  });

  it('sanitizes export filenames against traversal and invalid Windows chars', () => {
    expect(sanitizeEnvExportFilename('../../evil:.env*')).toBe('evil_.env_');
    expect(sanitizeEnvExportFilename('.env.production')).toBe('.env.production');
    expect(sanitizeEnvExportFilename('', 'Staging')).toBe('.env.staging');
    expect(sanitizeEnvExportFilename('')).toBe('.env');
  });
});
