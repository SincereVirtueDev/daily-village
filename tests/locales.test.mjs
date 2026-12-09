import test from 'node:test';
import assert from 'node:assert/strict';
import {translate,translateTextNode} from '../public/locales.mjs';

test('language translation preserves whitespace and falls back for unknown text',()=>{
  assert.equal(translateTextNode('  How to play  ','vi'),'  Cách chơi  ');
  assert.equal(translate('Not enough resources','vi'),'Không đủ tài nguyên');
  assert.equal(translate('Invalid JSON','vi'),'Dữ liệu không hợp lệ');
  assert.equal(translate('Unrecognized server message','vi'),'Unrecognized server message');
  assert.equal(translate('How to play','en'),'How to play');
});
