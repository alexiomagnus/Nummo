import test from 'node:test';
import assert from 'node:assert/strict';
import { currentNames, isMemberPicture, maxMemberPicture, parseMemberProfile, profileName, profileStamp, profileStep } from '../src/domain/memberProfile.ts';

test('Profilo nei gruppi: sono ammessi solo avatar, foto Google e piccoli JPEG', () => {
  const jpeg = 'data:image/jpeg;base64,';
  for (const picture of ['', 'avatar:orbits', 'https://lh3.googleusercontent.com/a/ACg8oc_x-y=s96-c', jpeg + 'AAAA']) assert.ok(isMemberPicture(picture), picture);
  for (const picture of [null, 'orbits', 'https://example.com/a.png', 'https://lh3.googleusercontent.com.example.com/a', 'https://lh3xgoogleusercontent.com/a',
    'https://lh3.googleusercontent.com/a?x=1', 'data:image/svg+xml,<svg/>', 'data:image/png;base64,AAAA', jpeg + 'A'.repeat(maxMemberPicture)]) assert.ok(!isMemberPicture(picture), String(picture));
  assert.deepEqual(parseMemberProfile({ name: '  Ada   B ', picture: 'javascript:1' }), { name: 'Ada B', picture: '' });
  assert.deepEqual(parseMemberProfile(undefined), { name: '', picture: '' });
  assert.equal(profileName('a'.repeat(60)).length, 40);
});

test('Profilo nei gruppi: nomi aggiornati, unici e uguali per tutti, senza toccare gli ID', () => {
  const roster = [{ id: 'a', name: 'Emma' }, { id: 'b', name: 'Emma 2' }, { id: 'c', name: 'Leo' }];
  const profile = (name: string) => ({ name, picture: '' });
  assert.deepEqual([...currentNames(roster, new Map())], [['a', 'Emma'], ['b', 'Emma 2'], ['c', 'Leo']]);
  assert.deepEqual([...currentNames(roster, new Map([['b', profile('Emma')], ['c', profile('')]]))], [['a', 'Emma'], ['b', 'Emma 2'], ['c', 'Leo']]);
  assert.deepEqual([...currentNames(roster, new Map([['a', profile('LEO')], ['b', profile('Maria')]]))], [['a', 'LEO'], ['b', 'Maria'], ['c', 'Leo 2']]);
});

test('Profilo nei gruppi: un dispositivo scrive solo ciò che è cambiato, due diversi non si rispondono', () => {
  const x = { name: 'X', picture: '' }, y = { name: 'Y', picture: 'avatar:drop' }, empty = { name: '', picture: '' };
  assert.equal(profileStep(x, undefined, null), 'write');
  assert.equal(profileStep(empty, undefined, null), 'none');
  assert.equal(profileStep(x, x, null), 'remember');
  assert.equal(profileStep(x, x, profileStamp(x)), 'none');
  // Another device changed it: this one, still with the old one, stays quiet; then a change made here goes out.
  assert.equal(profileStep(x, y, profileStamp(x)), 'none');
  assert.equal(profileStep(x, y, null), 'remember');
  assert.equal(profileStep(y, x, profileStamp(x)), 'write');
});
