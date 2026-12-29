import { describe,it,expect } from 'vitest';
import { resolveAsset } from '../../src/prototype/server.js';
describe('prototype static allowlist',()=>{
  it('serves the app and known assets',()=>{expect(resolveAsset('/')).toMatchObject({file:'index.html'});expect(resolveAsset('/model.js')).toMatchObject({file:'model.js'});});
  it('never exposes private workspace paths',()=>{for(const p of ['/.local/ingestion/user-samples-01.private.json','/../package.json','/%2e%2e/package.json','/src/ingestion/contracts.ts'])expect(resolveAsset(p)).toBeNull();});
});
