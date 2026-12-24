import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AAMOZA_CORE_MODULES,
  generateDockerCompose,
  generateJsonConfig,
  generateYamlConfig,
} from './configGenerator';
import { DEFAULT_HYBRID_STACK, DEFAULT_ROUTING } from './presets';
import { COUNTRY_SERVERS } from './servers';

test('config generators export pure Aamoza VPN JSON, YAML, and Docker Compose', () => {
  const server = COUNTRY_SERVERS[0];
  const jsonText = generateJsonConfig(server, '104.18.32.7', 443, 'cascade', DEFAULT_HYBRID_STACK, DEFAULT_ROUTING, []);
  const parsed = JSON.parse(jsonText);
  assert.equal(parsed.app, 'Aamoza VPN');
  assert.equal(parsed.accountRequired, false);
  assert.equal(parsed.endpoint.cdnHost, '104.18.32.7');
  assert.equal(parsed.endpoint.protocol, 'cascade');

  const yamlText = generateYamlConfig(server, '104.18.32.7', 443, 'cascade', DEFAULT_HYBRID_STACK, DEFAULT_ROUTING, []);
  assert.match(yamlText, /app: "Aamoza VPN"/);
  assert.match(yamlText, /cdn_host: "104.18.32.7"/);

  const composeText = generateDockerCompose(server, '104.18.32.7', 443, 'cascade', DEFAULT_HYBRID_STACK, DEFAULT_ROUTING);
  assert.match(composeText, /aamoza-core/);
  assert.match(composeText, /AAMOZA_CDN_HOST=104.18.32.7/);
  assert.ok(AAMOZA_CORE_MODULES.length >= 3);
});
