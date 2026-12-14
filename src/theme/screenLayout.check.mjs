// Self-check for the layout trees: node src/theme/screenLayout.check.mjs
// Every tree the Themes repo's validator refuses is refused here too and names the same field, the
// good fixture's trees read as written, and the placing and focus rules match Moonfin Core's.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { CATALOGS, DETAILS_CATALOG as details, MEDIA_BAR_CATALOG as bar, PERSON_CATALOG as person, OPEN, arrange, blocks, coverAt, entryOrder, parse, prune, screenTree, siblings, themeTree, widths } from './screenLayout.js'

const root = fileURLToPath(new URL('./fixtures/', import.meta.url))
const read = (path) => JSON.parse(readFileSync(root + path, 'utf8'))

const bad = readdirSync(root + 'bad').filter((n) => n.startsWith('screens_') && n.endsWith('.theme.json'))
assert.ok(bad.length >= 14, 'the tree fixtures are here')
bad.forEach((name) => {
  const screens = read('bad/' + name).screens
  const field = read('bad/' + name.replace(/\.theme\.json$/, '.expect.json')).field
  const screen = Object.keys(screens)[0]
  const catalog = CATALOGS[screen]
  const result = parse(screens[screen].global, catalog, `screens.${screen}.global`)
  assert.equal(result.root, null, `${name} is refused`)
  assert.ok(result.errors.some((e) => e.indexOf(field + ' ') === 0), `${name} names ${field} (${result.errors.join('; ')})`)
  assert.equal(themeTree(screens, screen, catalog), null, `${name} leaves nothing to draw`)
})

const good = read('good/fixture_v2_screens.theme.json')
const tv = screenTree(good.screens, 'details', details)
assert.equal(`${tv.type} ${tv.gap} ${tv.children.length}`, 'column large 7', 'A TV takes the TV tree over the global one, with the content it leaves out added')
assert.equal(`${tv.children[1].type} ${tv.children[1].itemWidth}`, 'rail 0.5', "with the rail's own width")
assert.equal(`${tv.children[2].type} ${tv.children[2].columns}`, 'grid 2', "and the grid's columns")
const sides = tv.children[0].children
assert.equal(`${sides[0].flex} ${sides[1].flex} ${sides[1].gap}`, '1 3 small', 'Each side of a row keeps its share')
assert.equal(`${sides[1].children[2].block} ${sides[1].children[2].path}`, 'overview 0.0.1.2', 'A block keeps its place as the theme wrote it')
assert.equal(blocks(tv).map((b) => b.block).join(' '), 'poster actions title info overview tracks facts episodes cast similar extras chapters collections collection seerrRows seerrFacts streaming reviews seerrTags seerrCollection', 'Blocks come in reading order, and the content a tree leaves out follows them')

const plain = screenTree({ details: { global: good.screens.details.global } }, 'details', details)
assert.equal(plain.children[0].align, 'center', 'An option on a block is kept')
assert.equal(plain.children.slice(5).map((c) => `${c.block}@${c.path}`).join(' '), 'tracks@0.5 facts@0.6 episodes@0.7 collection@0.8 cast@0.9 extras@0.10 chapters@0.11 collections@0.12 similar@0.13 reviews@0.14 seerrFacts@0.15 seerrTags@0.16 streaming@0.17 seerrCollection@0.18 seerrRows@0.19', 'The content a tree leaves out comes at the end of its top column, artwork apart')

assert.equal(parse({ type: 'column', children: ['title', 'seerr'] }, details).root, null, "There's no single seerr block, since each Seerr part has its own")

// The person screen: no block is required, and what a tree leaves out comes back, artwork apart
const personTv = screenTree(good.screens, 'person', person)
assert.equal(blocks(personTv).map((b) => b.block).join(' '), 'poster actions title info overview filmography appearances crew', 'A TV takes the person TV tree')
const personGlobal = screenTree({ person: { global: good.screens.person.global } }, 'person', person)
assert.equal(blocks(personGlobal).map((b) => b.block).join(' '), 'poster title info overview actions filmography appearances crew', 'The person blocks a tree leaves out come at the end of its top column')
assert.ok(parse({ type: 'column', children: ['crew'] }, person).root, 'A person tree needs no actions')
assert.equal(parse({ type: 'row', children: ['title'] }, person).root, null, 'and starts with a column')
assert.equal(parse({ type: 'column', children: ['title', 'cast'] }, person).root, null, "and takes only the person screen's blocks")

const mediaBar = screenTree(good.screens, 'mediaBar', bar)
assert.equal(`${mediaBar.type} ${mediaBar.height} ${mediaBar.gap}`, 'overlay 0.8 large', 'The media bar tree starts with an overlay as tall as it says')
const kids = mediaBar.children
assert.equal(`${kids[0].options.scrim} ${kids[2].options.style} ${kids[3].options.style} ${kids[3].align}`, 'start bars pair bottomEnd', 'and its blocks keep their options')
assert.equal(`${kids[0].options.image} ${kids[0].options.position}`, 'thumb topEnd', 'down to the picture and the part of it kept in view')
assert.deepEqual(coverAt('topEnd').resizeMode, { type: 'cover', clipX: 1, clipY: 0 }, 'A backdrop crops to keep its position in view')
assert.deepEqual(coverAt(undefined).resizeMode, { type: 'cover', clipX: 0.5, clipY: 0.5 }, 'or its center')
assert.equal(kids.length, 4, "Nothing comes back that the bar's tree leaves out")
assert.equal(themeTree(good.screens, 'watch', details) || themeTree(good.screens, 'futureScreen', details), null, "A screen this app doesn't draw is passed over")
assert.equal(themeTree(null, 'details', details) || themeTree({ details: 'column' }, 'details', details), null, 'and so is a theme without trees')

;[{ flex: 1.5 }, { flex: 13 }, { flex: '2' }, { align: 'Center' }, { align: true }].forEach((wrong) => {
  assert.equal(parse({ type: 'column', children: [{ block: 'title', ...wrong }, 'actions'] }, details).root, null, `A wrong option on a node fails the tree: ${JSON.stringify(wrong)}`)
})
;[{ height: 0.1 }, { height: 1.2 }, { columns: 3 }, { gap: 'huge' }, { surface: 'glass' }].forEach((wrong) => {
  assert.equal(parse({ type: 'overlay', children: ['logo'], ...wrong }, bar).root, null, `and so does a wrong option on a container: ${JSON.stringify(wrong)}`)
})
assert.equal(parse({ type: 'overlay', height: 1, children: [{ block: 'logo', flex: 12, align: 'bottomEnd' }] }, bar).root.height, 1, 'The ends of each range pass')
assert.equal(parse({ type: 'column', children: ['actions', 7] }, details).root, null, "A node that's neither a block id nor an object fails")
const many = Array.from({ length: 23 }, () => ({ type: 'column', children: ['info'] }))
const crowded = parse({ type: 'column', children: [{ type: 'column', children: many }, { type: 'column', children: many }, 'actions'] }, details)
assert.ok(!crowded.root && crowded.errors.filter((e) => e.indexOf('more than 64 nodes') >= 0).length === 1, 'More than 64 nodes fails once, however far past it goes')

// The details page prunes blocks with nothing to show and walks focus through what's left
const tree = parse({ type: 'column', children: [{ type: 'row', children: [{ type: 'column', children: ['poster', 'actions'] }, { type: 'column', children: ['title', 'overview'] }] }, { type: 'grid', columns: 2, children: ['cast', 'similar', 'extras', 'collections'] }] }, details).root
const pruned = prune(tree, { poster: true, actions: true, title: true, cast: true, similar: true, collections: true })
assert.equal(blocks(pruned).map((b) => b.block).join(' '), 'poster actions title cast similar collections', 'Pruning drops the blocks with nothing to show')
assert.equal(pruned.children[1].children[2].path, '0.1.3', 'and the grid closes up, each cell keeping its path')
assert.equal(tree.children[1].children.length, 4, 'without touching the tree it came from')
assert.equal(prune(tree, {}).children.length, 0, 'A container left empty goes, and the top one stays')
const grid = tree.children[1]
assert.equal(siblings(grid, 0, 'down').join(','), '2,3', 'Down a grid tries the cell under first')
assert.equal(siblings(grid, 3, 'up').join(','), '1,0', 'and up from the second column too')
assert.equal(siblings(grid, 2, 'right').join(',') + '|' + siblings(grid, 2, 'left').join(','), '3|', 'Sideways a grid stays on its line')
assert.equal(siblings(tree.children[0], 0, 'right').join(',') + '|' + siblings(tree.children[0], 0, 'down').join(','), '1|', 'A row only moves sideways')
assert.equal(siblings(tree, 0, 'down').join(',') + '|' + siblings(tree, 1, 'left').join(','), '1|', 'and a column only up and down')
assert.equal(siblings({ type: 'overlay', children: ['backdrop', 'actions'] }, 0, 'right').length, 0, 'An overlay has no way through it')
const origin = { left: 0, top: 500, right: 400, bottom: 600 }
const rects = [{ left: 500, top: 0, right: 900, bottom: 100 }, { left: 500, top: 480, right: 900, bottom: 560 }, null, { left: 1500, top: 500, right: 1900, bottom: 600 }]
assert.equal(entryOrder(rects, 'right', origin, 53).join(','), '1,0,3,2', 'Coming from the side, the nearest level child is first and a child with nothing to focus last')
assert.equal(entryOrder(rects, '', origin, 53).join(','), '0,1,2,3', "Without a direction it's reading order")

// Where the details page puts each block
const measure = (id, width) => (id === 'title' ? [200, 50] : [width, 100])
const laidTree = parse({ type: 'column', gap: 'large', children: [{ type: 'row', gap: 'none', children: [{ block: 'poster', flex: 1 }, { type: 'column', gap: 'none', flex: 3, children: [{ block: 'title', align: 'center' }, 'overview'] }] }, { type: 'rail', gap: 'none', itemWidth: 0.5, surface: 'card', children: ['cast', 'similar', 'extras'] }, 'actions'] }, details).root
const w = widths(laidTree, 1000)
assert.equal(`${w.byBlock.poster} ${w.byBlock.title} ${w.byBlock.cast} ${w.byPath['0.1']}`, '250 750 473 1000', "A row shares its width by flex, and a rail item takes its share of the card's inside")
const laid = arrange(laidTree, 0, 0, 1000, measure, { '0.1': 473 })
const poster = laid.blocks.poster
assert.equal(`${poster.x} ${poster.width} ${poster.clip[0] === -OPEN} ${poster.clip[1]}`, '0 250 true 277', 'A cell is cut off a little past the edge it shares with the next')
const title = laid.blocks.title
assert.equal(`${title.x} ${title.y} ${title.width} ${title.clip[0]} ${title.clip[1] === OPEN}`, '525 0 750 223 true', 'A narrow block sits by its alignment in the width it got')
assert.equal(`${laid.blocks.overview.x} ${laid.blocks.overview.y}`, '250 50', 'and a column stacks what comes after it')
const cast = laid.blocks.cast
const similar = laid.blocks.similar
assert.equal(`${cast.x} ${cast.y} ${cast.clip[1]} ${similar.x} ${similar.clip[0]} ${similar.clip[1]} ${laid.blocks.extras.clip[0]}`, '-446 217 54 27 0 527 473', "A rail slides inside its card, and its viewport isn't cut off")
const railBox = laid.rails['0.1']
assert.equal(`${railBox.x} ${railBox.w} ${railBox.h} ${railBox.reach}`, '27 946 100 473', 'A rail keeps its box and how far it can slide')
const card = laid.cards['0.1']
assert.equal(`${card.join(' ')} ${laid.size[1]}`, '0 197 1000 140 484', 'A card wraps its padded content')
const overlay = parse({ type: 'column', children: [{ type: 'overlay', gap: 'none', height: 0.5, children: ['backdrop', { block: 'title', align: 'bottomEnd' }] }, 'actions'] }, details).root.children[0]
const laidOverlay = arrange(overlay, 0, 0, 1000, measure)
const fill = laidOverlay.fills.backdrop.rect
assert.equal(`${fill[2]} ${fill[3]} ${laidOverlay.blocks.title.x} ${laidOverlay.blocks.title.y}`, '1000 540 800 490', "The backdrop fills an overlay as tall as it asks, and the rest sit by their alignment")

console.log(`screenLayout ok (${bad.length} refused trees)`)
