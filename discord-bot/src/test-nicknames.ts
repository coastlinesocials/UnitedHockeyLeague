import assert from 'node:assert/strict';
import { desiredNickname, validNickname, type NicknameProfile } from './nickname-policy.js';

const profile=(p:Partial<NicknameProfile>):NicknameProfile=>({discord_id:'123456789012345678',gamertag:null,platform:null,xbox_gt:null,psn_id:null,...p});
assert.equal(desiredNickname(profile({platform:'xbox',gamertag:'NewXbox',xbox_gt:'OldXbox',psn_id:'PSN'})),'NewXbox');
assert.equal(desiredNickname(profile({platform:'playstation',gamertag:'PSN',xbox_gt:'Xbox'})),'Xbox');
assert.equal(desiredNickname(profile({platform:'playstation',gamertag:'NewPSN',psn_id:'OldPSN'})),'NewPSN');
assert.equal(desiredNickname(profile({xbox_gt:'Xbox',psn_id:'PSN'})),'Xbox');
assert.equal(desiredNickname(profile({psn_id:' PSN '})),'PSN');
assert.equal(desiredNickname(profile({gamertag:'Legacy'})),'Legacy');
assert.equal(desiredNickname(profile({gamertag:' ',psn_id:' ',xbox_gt:' '})),null);
assert.equal(validNickname('Player 1'),true);
assert.equal(validNickname('a'.repeat(32)),true);
assert.equal(validNickname('a'.repeat(33)),false);
assert.equal(validNickname('a\nb'),false);
assert.equal(validNickname(''),false);
console.log('Nickname policy: 12 tests passed');
