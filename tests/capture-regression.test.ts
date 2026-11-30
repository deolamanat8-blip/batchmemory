import {test} from 'node:test';
import assert from 'node:assert/strict';
import {extract,correct,emptyDraft} from '../src/domain.ts';

test('a missing or ambiguous downtime never borrows the machine number',()=>{
 assert.equal(extract('machine 3 stopped for minutes',[3]).minutes,null);
 assert.equal(extract('machine 3 stopped 15 or 50 minutes',[3]).minutes,null);
 assert.equal(extract('machine 3 stopped for -15 minutes',[3]).minutes,null);
 assert.equal(extract('machine 3 stopped for 3.5 minutes',[3]).minutes,null);
 assert.equal(extract('machine 3 stopped for minus fifteen minutes',[3]).minutes,null);
 assert.equal(extract('machine 3 stopped for fifteen to fifty minutes',[3]).minutes,null);
});
test('ordinary run time and negative interruptions cannot become reported downtime',()=>{
 const ran=extract('machine 3 ran for 15 minutes',[3]);assert.equal(ran.minutes,null);assert.equal(ran.interruption,null);
 assert.equal(extract('machine 3 did not stop',[3]).interruption,false);
 assert.equal(extract('machine 3 band nahi thi',[3]).interruption,false);
});
test('hours and compound English minutes are interpreted with their units',()=>{
 assert.equal(extract('machine 3 stopped for one hour',[3]).minutes,60);
 assert.equal(extract('machine 3 stopped for thirty five minutes',[3]).minutes,35);
 assert.equal(extract('machine 3 stopped for 1 hour 15 minutes',[3]).minutes,75);
 const draft={...emptyDraft(),stage:'review' as const,batch:'QA-001',machine:3,interruption:true,minutes:15};
 assert.equal(correct(draft,'one hour').minutes,60);
 assert.equal(correct(draft,'Pandrah nahi, pachaas minute').minutes,50);
 assert.equal(correct(draft,'-50 minutes'),draft);
});
test('decimal or negative machine numbers are never silently changed to registered integers',()=>{
 assert.equal(extract('machine 3.5 stopped',[3]).machine,null);
 assert.equal(extract('machine -3 stopped',[3]).machine,null);
});
