import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerMembers } from '../src/lib/home-cell/attendance-register.ts';
const memberships = [{id:'live',member_id:'current',cell_id:'cell',care_members:{id:'current',other_names:'Fixture',surname:'Current'}}];
const marks = [
 {id:'a',meeting_id:'meeting',member_id:'moved-123456',visitor_name:null,status:'late'},
 {id:'b',meeting_id:'meeting',member_id:'current',visitor_name:null,status:'present'},
 {id:'c',meeting_id:'other',member_id:'private',visitor_name:null,status:'absent'},
 {id:'d',meeting_id:'meeting',member_id:null,visitor_name:'visit:visitor',status:'present'}
];
let rows=registerMembers(memberships,marks,'cell','meeting');
assert.deepEqual(rows.map(x=>x.member_id),['current','moved-123456']);
assert.equal(rows[1].care_members.other_names,'Previously recorded member');
assert.equal(memberships.length,1,'Does not mutate the people directory');
assert.equal(registerMembers(memberships,marks,'cell').length,1,'New meeting does not inherit other meeting marks');
assert.equal(registerMembers(memberships,[...marks,marks[0]],'cell','meeting').length,2,'No duplicate recorded member');
const known={id:'known',member_id:'moved-123456',cell_id:'other',care_members:{id:'moved-123456',other_names:'Fixture',surname:'Moved'}};
assert.equal(registerMembers([...memberships,known],marks,'cell','meeting')[1].care_members.surname,'Moved');
const statuses=new Map(marks.filter(x=>x.member_id).map(x=>[x.member_id,x.status]));
const payload=rows.map(x=>({member_id:x.member_id,status:statuses.get(x.member_id)}));
assert.deepEqual(payload,[{member_id:'current',status:'present'},{member_id:'moved-123456',status:'late'}]);
for(const file of ['LeaderApp.tsx','HomeCellWorkspace.tsx']) {
 const source=readFileSync(new URL('../src/components/home-cell/'+file,import.meta.url),'utf8');
 assert(source.includes('registerMembers('),file+' uses preservation helper');
}
console.log('PASS register preservation: transferred/current/unknown members, meeting isolation, deduplication, names, unchanged directory and saved status');
