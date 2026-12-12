// Tests unitaires des fonctions pures (analyse de « help », comparaison de mods, drapeau, répétitions).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const data = fs.mkdtempSync(path.join(os.tmpdir(), 'gtnh-unites-'));
Object.assign(process.env, {
  MODE: 'demo', DATA_DIR: data, BACKUP_DIR_SSD: path.join(data, 'ssd'), BACKUP_DIR_HDD: path.join(data, 'hdd'),
  PINS_FILE: path.join(data, 'p.json'), TRASH_DIR: path.join(data, 'c'),
});
const { analyserAide } = await import('../server/commandesServeur.js');
const { baseMod, comparerMods, ajouterDrapeau } = await import('../server/majModpack.js');
const { prochaine } = await import('../server/planification.js');

test('help 1.7.10 : lignes collées, page et total', () => {
  const r = analyserAide('§e--- Showing help page 2 of 5 (/help <page>) ---§r/give <player> <item> [amount]/list/op <player>/weather <clear/rain/thunder> [duration]/tp [target player] <destination player> OR /tp [target player] <x> <y> <z>');
  assert.equal(r.page, 2);
  assert.equal(r.pages, 5);
  assert.deepEqual(r.commandes.map((c) => c.cmd), ['give', 'list', 'op', 'weather', 'tp', 'tp']);
  assert.equal(r.commandes[3].usage, 'weather <clear/rain/thunder> [duration]');
  assert.equal(r.commandes[4].usage, 'tp [target player] <destination player>');
});

test('mods : nom de base sans version, comparaison', () => {
  assert.equal(baseMod('GT5-Unofficial-5.09.45.12.jar'), 'gt5-unofficial');
  assert.equal(baseMod('NotEnoughItems-2.6.40-GTNH.jar'), 'notenoughitems');
  assert.equal(baseMod('Thaumcraft-1.7.10-4.2.3.5.jar'), 'thaumcraft');
  assert.equal(baseMod('appliedenergistics2-rv3-beta-512-GTNH.jar'), 'appliedenergistics2-rv3-beta');
  const r = comparerMods(['A-1.0.jar', 'B-1.0.jar', 'C-2.jar'], ['A-1.1.jar', 'C-2.jar', 'D-1.jar']);
  assert.deepEqual(r.retires, ['B-1.0.jar']);
  assert.deepEqual(r.ajoutes, ['D-1.jar']);
  assert.deepEqual(r.majs, [{ de: 'A-1.0.jar', vers: 'A-1.1.jar' }]);
  assert.equal(r.inchanges, 1);
});

test('drapeau du premier démarrage : ligne java, pas les commentaires', () => {
  const s = '#!/bin/bash\n# java est lancé plus bas\njava -Xmx12G @java9args.txt nogui\n';
  const r = ajouterDrapeau(s, '-Dfml.queryResult=confirm');
  assert.equal(r.split('\n')[2], 'java -Dfml.queryResult=confirm -Xmx12G @java9args.txt nogui');
  assert.equal(r.split('\n')[1], '# java est lancé plus bas');
  assert.equal(ajouterDrapeau(r, '-Dfml.queryResult=confirm'), r);
  assert.equal(ajouterDrapeau('/usr/lib/jvm/java-21/bin/java -jar x.jar', '-D=x'), '/usr/lib/jvm/java-21/bin/java -D=x -jar x.jar');
  assert.equal(ajouterDrapeau('#!/bin/sh\n$JAVA -jar x.jar\n', '-D=x'), null);
});

test('répétition hebdomadaire : jour suivant autorisé, même heure', () => {
  const base = new Date(2026, 11, 11, 20, 0, 0); // vendredi 11 déc. 2026, 20 h
  const n = new Date(prochaine(base.toISOString(), [6], base.getTime()));
  assert.equal(n.getDay(), 6);
  assert.equal(n.getHours(), 20);
  assert.equal(n.getDate(), 12);
  const m = new Date(prochaine(base.toISOString(), [5], base.getTime()));
  assert.equal(m.getDate(), 18);
});
