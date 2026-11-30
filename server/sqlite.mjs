import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';

/** D1's small prepared-statement interface, backed by durable local SQLite. */
export function openDatabase(filename=':memory:'){
 const sqlite=new DatabaseSync(filename);sqlite.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;');
 const execute=(sql,values,kind)=>{
  const stmt=sqlite.prepare(sql);
  if(kind==='first')return stmt.get(...values)??null;
  if(kind==='all')return {results:stmt.all(...values),meta:{changes:0}};
  const result=stmt.run(...values);return {results:[],meta:{changes:Number(result.changes)}};
 };
 const prepare=sql=>({bind(...values){return {sql,values,async first(){return execute(sql,values,'first');},async all(){return execute(sql,values,'all');},async run(){return execute(sql,values,'run');}};}});
 return {sqlite,prepare,async batch(statements){
  // No awaits inside this transaction: other requests cannot observe partial writes.
  sqlite.exec('BEGIN IMMEDIATE');try{const results=statements.map(s=>execute(s.sql,s.values,/^\s*SELECT\b/i.test(s.sql)?'all':'run'));sqlite.exec('COMMIT');return results;}catch(e){sqlite.exec('ROLLBACK');throw e;}
 },close(){sqlite.close();}};
}

export function migrateDatabase(db,directory=new URL('../drizzle/',import.meta.url)){
 db.sqlite.exec('CREATE TABLE IF NOT EXISTS docker_migrations (name TEXT PRIMARY KEY, hash TEXT NOT NULL)');
 for(const file of readdirSync(directory).filter(f=>f.endsWith('.sql')).sort()){
  const sql=readFileSync(directory instanceof URL?new URL(file,directory):path.join(directory,file),'utf8'),hash=createHash('sha256').update(sql).digest('hex');
  const applied=db.sqlite.prepare('SELECT hash FROM docker_migrations WHERE name=?').get(file);
  if(applied){if(applied.hash!==hash)throw Error('An applied migration changed: '+file);continue;}
  db.sqlite.exec('BEGIN IMMEDIATE');try{db.sqlite.exec(sql);db.sqlite.prepare('INSERT INTO docker_migrations (name,hash) VALUES (?,?)').run(file,hash);db.sqlite.exec('COMMIT');}catch(e){db.sqlite.exec('ROLLBACK');throw e;}
 }
}
