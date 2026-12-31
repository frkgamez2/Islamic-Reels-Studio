// Hadith taken word for word from HadeethEnc.com (assets/hadith/hadeethenc.json), for wordings that the built-in library lacks.
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { ROOT } from '../config.js';

const LIST = JSON.parse(readFileSync(path.join(ROOT, 'assets', 'hadith', 'hadeethenc.json'), 'utf8'));
export const hadithSource = (id) => LIST[id];
