import path from 'node:path';
import {openDatabase,migrateDatabase} from './sqlite.mjs';
import {createLocalAuth} from './local-auth.mjs';

const [email,...nameParts]=process.argv.slice(2);if(!email||!nameParts.length)throw Error('Usage: node server/create-user.mjs email "Staff name"');
const db=openDatabase(path.join(process.env.DATA_DIR||'.work/docker-data','batchmemory.sqlite'));migrateDatabase(db);const auth=createLocalAuth(db);
if(auth.bootstrapRequired())throw Error('Complete administrator setup in the browser first.');
process.stderr.write('New staff password (12–128 characters; hidden): ');
const password=await new Promise(resolve=>{let value='';const tty=process.stdin.isTTY;if(tty)process.stdin.setRawMode(true);process.stdin.setEncoding('utf8');const done=()=>{if(tty)process.stdin.setRawMode(false);process.stdin.pause();process.stdin.removeAllListeners('data');resolve(value);};process.stdin.on('data',chunk=>{for(const char of chunk){if(char==='\u0003'){process.exit(1);}if(char==='\n'||char==='\r'){done();return;}if(char==='\u007f'||char==='\b')value=value.slice(0,-1);else value+=char;}});process.stdin.once('end',done);process.stdin.resume();});
try{auth.createAccount({email,name:nameParts.join(' '),password});console.log('\nAccount created. Assign its workspace role in Settings → Staff access.');}finally{db.close();}
