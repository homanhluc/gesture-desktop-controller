import { existsSync } from 'node:fs';
import { join } from 'node:path';

/** Máy có sẵn chương trình này không. */
export const hasProgram = (name: string, path = process.env.PATH ?? ''): boolean => path.split(':').some((folder) => folder !== '' && existsSync(join(folder, name)));
