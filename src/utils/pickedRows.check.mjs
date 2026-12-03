// Self-check for which server a picked row belongs to, and how found rows join the saved ones:
//   node src/utils/pickedRows.check.mjs
import assert from 'node:assert/strict'
import { isActiveServerRow, makePickedRow, mergeFoundRows, otherSavedServerKeys } from './pickedRows.js'

const PUBLIC = 'https://jf.example.com'
const LAN = 'http://192.168.1.7:8096'
const OTHER = 'http://other.lan:8096'
const servers = [
  { url: PUBLIC + '/', candidateAddresses: null },
  { url: OTHER, candidateAddresses: null },
  { url: 'http://plex.home:32400', candidateAddresses: ['http://plex.home:32400', 'https://plex.away:32400'] },
]

const others = otherSavedServerKeys(PUBLIC, servers)
assert.deepEqual(others.sort(), ['http://other.lan:8096', 'http://plex.home:32400', 'http://plex.home:32400', 'https://plex.away:32400'].sort())
assert.equal(otherSavedServerKeys(PUBLIC, []), null, 'an empty list is not known yet')
assert.equal(otherSavedServerKeys(PUBLIC, undefined), null)
assert.deepEqual(otherSavedServerKeys('https://plex.away:32400', servers).indexOf('http://plex.home:32400'), -1, 'the active Plex server is known by every address')

assert.equal(isActiveServerRow(PUBLIC + '/', PUBLIC, others), true, 'the same address however it is spelled')
assert.equal(isActiveServerRow(LAN, PUBLIC, others), true, 'an address no other saved server has')
assert.equal(isActiveServerRow(OTHER, PUBLIC, others), false, 'another saved server')
assert.equal(isActiveServerRow('https://plex.away:32400', PUBLIC, others), false, 'a Plex server by its away address')
assert.equal(isActiveServerRow(LAN, PUBLIC, null), false, 'unknown servers mean exact match only')

const row = (serverUrl, itemId, enabled, name = 'Old name') => makePickedRow({ source: 'collections', serverUrl, itemId, name }, enabled, 0)
const found = (serverUrl, itemId, name = 'Marvel') => makePickedRow({ source: 'collections', serverUrl, itemId, name }, false, 0)
const ids = (rows) => rows.map((r) => r.id)

// A row Moonbase saved under the LAN address is the found one, not a second copy.
{
  const saved = [row(LAN, 'a', true)]
  const out = mergeFoundRows(saved, [found(PUBLIC, 'a')], PUBLIC, others)
  assert.deepEqual(ids(out.rows), ids(saved), 'the saved row is kept under its own address')
  assert.equal(out.rows[0].name, 'Marvel', 'and takes the current name')
  assert.equal(out.rows[0].enabled, true)
  assert.equal(out.added.length, 0, 'no switched-off copy is added')
  assert.equal(out.changed, true)
}

// Without the saved server list only the same address matches, so a copy is added and the LAN row stays.
{
  const saved = [row(LAN, 'a', true)]
  const out = mergeFoundRows(saved, [found(PUBLIC, 'a')], PUBLIC, null)
  assert.deepEqual(ids(out.rows), ids(saved))
  assert.equal(out.added.length, 1)
}

// Copies older versions left are folded into the switched-on one.
{
  const on = row(PUBLIC, 'a', true)
  const offCopy = row(LAN, 'a', false)
  const out = mergeFoundRows([offCopy, on], [found(PUBLIC, 'a', 'Old name')], PUBLIC, others)
  assert.deepEqual(ids(out.rows), [on.id], 'the switched-off copy is folded away')
  assert.equal(out.changed, true)
}

// A switched-on row under an unknown address is kept first and never dropped, so the own copies fold into it.
{
  const foreignOn = row(LAN, 'a', true)
  const ownOn = row(PUBLIC, 'a', true)
  const ownOff = row(PUBLIC + '/', 'a', false)
  const out = mergeFoundRows([ownOn, foreignOn, ownOff], [found(PUBLIC, 'a', 'Old name')], PUBLIC, others)
  assert.deepEqual(ids(out.rows), [foreignOn.id], 'the own copies fold, the foreign switched-on row stays')
}

// Gone from the list: only a row under the list's own address is dropped.
{
  const own = row(PUBLIC, 'gone', true)
  const lan = row(LAN, 'gone-too', true)
  const otherServer = row(OTHER, 'x', true)
  const out = mergeFoundRows([own, lan, otherServer], [found(PUBLIC, 'a')], PUBLIC, others)
  assert.deepEqual(ids(out.rows), [lan.id, otherServer.id])
  assert.deepEqual(ids(out.added), [found(PUBLIC, 'a').id])
}

// A list that came back empty leaves its rows alone.
{
  const saved = [row(PUBLIC, 'a', true), row(OTHER, 'b', true)]
  const out = mergeFoundRows(saved, [], PUBLIC, others)
  assert.deepEqual(out.rows, saved)
  assert.equal(out.changed, false)
}

// Another server's list matches only its own address, so the active server's row of the same item stays put.
{
  const mine = row(PUBLIC, 'a', true)
  const theirs = row(OTHER, 'a', false)
  const out = mergeFoundRows([mine, theirs], [found(OTHER, 'a', 'Old name')], PUBLIC, others)
  assert.deepEqual(ids(out.rows), [mine.id, theirs.id])
  assert.equal(out.added.length, 0)
}

// An item listed twice is added once, and a section-type row is never touched.
{
  const typeRow = { id: 'pluginDynamic:server:' + PUBLIC + ':server:type:recommended', source: 'server', serverUrl: PUBLIC, itemId: 'type:recommended', enabled: true }
  const server = (id) => makePickedRow({ source: 'server', serverUrl: PUBLIC, itemId: id, name: 'S' }, false, 0)
  const out = mergeFoundRows([typeRow], [server('s1'), server('s1')], PUBLIC, others)
  assert.deepEqual(ids(out.rows), [typeRow.id])
  assert.deepEqual(ids(out.added), [server('s1').id])
}

console.log('pickedRows ok')
