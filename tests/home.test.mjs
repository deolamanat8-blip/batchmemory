import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {transformSync} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';

// Render the actual component; keep this TSX loader confined to the test process.
registerHooks({
 resolve(specifier,context,next){
  if(specifier.startsWith('.')&&context.parentURL&&!/\.[a-z]+$/i.test(specifier)){
   for(const suffix of ['.tsx','.ts']){const url=new URL(specifier+suffix,context.parentURL);if(existsSync(fileURLToPath(url)))return next(url.href,context);}
  }
  return next(specifier,context);
 },
 load(url,context,next){
  if(url.startsWith('file:')&&/\.tsx?$/.test(url))return {format:'module',source:transformSync(readFileSync(fileURLToPath(url),'utf8'),{loader:url.endsWith('.tsx')?'tsx':'ts',jsx:'automatic',format:'esm'}).code,shortCircuit:true};
  return next(url,context);
 }
});
const {Dashboard}=await import('../src/Dashboard.tsx');
const {seed,batches}=await import('./fixtures.ts');
const render=(overrides={})=>renderToStaticMarkup(React.createElement(Dashboard,{records:[],batches:[],machines:[],role:'Administrator',onCapture(){},onHistory(){},onQuality(){},onSettings(){},onOpen(){},...overrides}));

test('empty administrator home explains setup without adding records or displaying chart/filter clutter',()=>{
 const html=render();
 assert.match(html,/Set up machines &amp; batches/);assert.match(html,/No observations yet/);assert.match(html,/Register your machines/);
 assert.doesNotMatch(html,/<table|activity-chart|Dashboard time period|Clear filters/);
 assert.doesNotMatch(html,/Record an observation|All caught up/);
});
test('each role receives an appropriate main task without a capture or approval action it cannot use',()=>{
 const configured={batches,machines:[{id:3,name:'Test machine'}]};
 const operator=render({...configured,role:'Operator'});assert.match(operator,/Record an observation/);assert.doesNotMatch(operator,/Review quality|Set up machines/);
 const manager=render({...configured,role:'Production manager'});assert.match(manager,/Find past incidents/);assert.doesNotMatch(manager,/Record an observation|Review quality/);
 const engineer=render({...configured,role:'Quality engineer'});assert.match(engineer,/Review observations/);assert.doesNotMatch(engineer,/Record an observation|Set up machines/);
 const unconfigured=render({role:'Operator'});assert.match(unconfigured,/Ask your administrator/);assert.doesNotMatch(unconfigured,/Record an observation/);
});
test('recent observations are limited to three in date order and keep approved findings distinct',()=>{
 const records=[...seed,{...seed[0],id:'newest',batch:'RECENT-TEST',observedAt:'2026-11-30T09:00:00Z'}];
 const html=render({records,batches,machines:[{id:3,name:'Test machine'}]});
 assert.equal((html.match(/aria-label="Open observation for batch/g)||[]).length,3);
 assert.ok(html.indexOf('Batch RECENT-TEST')<html.indexOf('Batch '+seed[0].batch));
 assert.match(html,/Approved finding/);assert.match(html,/Awaiting review/);assert.match(html,/View all/);
});
