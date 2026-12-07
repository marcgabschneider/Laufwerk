// imported first by tests that import lib/store statically: DATA_DIR is read when store.ts loads
import fs from 'fs';
import os from 'os';
import path from 'path';
process.env.LAUFWERK_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'lw-'));
