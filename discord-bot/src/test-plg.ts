import { strict as assert } from 'node:assert';
import { desiredKeys } from './plg-policy.js';
const base={discord_id:'123456789012345678',staff:false,participant:false,owner:false,management:false,teams:[] as number[]};
assert.deepEqual([...desiredKeys(base)],[]);
assert.deepEqual([...desiredKeys({...base,staff:true})],['role:staff']);
assert.deepEqual([...desiredKeys({...base,participant:true})],['role:participant']);
assert.deepEqual([...desiredKeys({...base,participant:true,owner:true,teams:[12]})],['role:participant','role:owner','role:team:12']);
assert.deepEqual([...desiredKeys({...base,participant:true,management:true,teams:[13]})],['role:participant','role:management','role:team:13']);
console.log('Pro League desired role checks passed');
