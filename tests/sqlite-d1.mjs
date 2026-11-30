import {openDatabase} from '../server/sqlite.mjs';
import fs from 'node:fs';
import path from 'node:path';
export const sqliteD1=openDatabase;
export function applySchema(db){const files=fs.readdirSync(new URL('../drizzle/',import.meta.url)).filter(f=>f.endsWith('.sql')).sort();for(const file of files)db.sqlite.exec(fs.readFileSync(new URL('../drizzle/'+file,import.meta.url),'utf8'));}
