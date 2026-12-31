import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const { IDEAS, match } = createRequire(import.meta.url)('../assets/mood.js');
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

// name | type | years | rating | genres | director | cast | description. Ids are made up for the fixture.
const FIXTURE = `
Inception|movie|2010|8.8|Action,Adventure,Sci-Fi|Christopher Nolan|Leonardo DiCaprio,Elliot Page|A thief who steals corporate secrets through dream-sharing technology is given the task of planting an idea into the mind of a C.E.O.
Interstellar|movie|2014|8.7|Adventure,Drama,Sci-Fi|Christopher Nolan|Matthew McConaughey,Anne Hathaway|When Earth becomes uninhabitable, an ex-NASA pilot leads a crew through a wormhole to find a new planet for humans.
The Dark Knight|movie|2008|9.0|Action,Crime,Drama|Christopher Nolan|Christian Bale,Heath Ledger|Batman must accept one of the greatest psychological tests of his ability to fight injustice when the Joker wreaks havoc on Gotham.
Memento|movie|2000|8.4|Mystery,Thriller|Christopher Nolan|Guy Pearce,Carrie-Anne Moss|A man with short-term memory loss attempts to track down his wife's murderer.
Heat|movie|1995|8.3|Action,Crime,Drama|Michael Mann|Al Pacino,Robert De Niro|A group of high-end professional thieves start to feel the heat from the LAPD after a verbal clue at their latest heist.
Ocean's Eleven|movie|2001|7.7|Crime,Thriller,Comedy|Steven Soderbergh|George Clooney,Brad Pitt|Danny Ocean and his ten accomplices plan to rob three Las Vegas casinos simultaneously.
Back to the Future|movie|1985|8.5|Adventure,Comedy,Sci-Fi|Robert Zemeckis|Michael J. Fox,Christopher Lloyd|A teenager is accidentally sent thirty years into the past in a time-traveling DeLorean invented by his close friend.
Groundhog Day|movie|1993|8.0|Comedy,Fantasy,Romance|Harold Ramis|Bill Murray,Andie MacDowell|A cynical TV weatherman finds himself reliving the same day over and over again.
Forrest Gump|movie|1994|8.8|Drama,Romance|Robert Zemeckis|Tom Hanks,Robin Wright|The history of the United States from the 1950s to the 70s unfolds from the perspective of an Alabama man who yearns to be reunited with his childhood sweetheart.
Cast Away|movie|2000|7.8|Adventure,Drama,Romance|Robert Zemeckis|Tom Hanks,Helen Hunt|A FedEx executive must transform himself to survive a crash landing on a deserted island.
Saving Private Ryan|movie|1998|8.6|Drama,War|Steven Spielberg|Tom Hanks,Matt Damon|Following the Normandy Landings, a group of soldiers go behind enemy lines to retrieve a paratrooper whose brothers have been killed.
Jurassic Park|movie|1993|8.2|Action,Adventure,Sci-Fi|Steven Spielberg|Sam Neill,Laura Dern|A theme park suffers a power breakdown that allows its cloned dinosaur exhibits to run amok.
Schindler's List|movie|1993|9.0|Biography,Drama,History|Steven Spielberg|Liam Neeson,Ben Kingsley|In German-occupied Poland during World War II, an industrialist becomes concerned for his Jewish workforce.
12 Angry Men|movie|1957|9.0|Crime,Drama|Sidney Lumet|Henry Fonda,Lee J. Cobb|The jury in a New York City murder trial is frustrated by a single member who forces them to consider the evidence.
A Few Good Men|movie|1992|7.7|Drama,Thriller|Rob Reiner|Tom Cruise,Jack Nicholson,Demi Moore|Military lawyer Lieutenant Daniel Kaffee defends Marines accused of murder.
Top Gun: Maverick|movie|2022|8.2|Action,Drama|Joseph Kosinski|Tom Cruise,Jennifer Connelly|After thirty years, Maverick is still pushing the envelope as a top naval aviator.
The Conjuring|movie|2013|7.5|Horror,Mystery,Thriller|James Wan|Patrick Wilson,Vera Farmiga|Paranormal investigators work to help a family terrorized by a dark presence in their farmhouse.
The Others|movie|2001|7.6|Horror,Mystery,Thriller|Alejandro Amenábar|Nicole Kidman,Fionnula Flanagan|A woman who lives in her darkened old family house becomes convinced that the home is haunted.
Saw|movie|2004|7.6|Horror,Mystery,Thriller|James Wan|Cary Elwes,Leigh Whannell|Two strangers awaken in a room and discover they are pawns in a deadly game run by a notorious serial killer.
Alien|movie|1979|8.5|Horror,Sci-Fi|Ridley Scott|Sigourney Weaver,Tom Skerritt|The crew of a commercial spacecraft encounters a deadly lifeform after investigating a mysterious transmission.
Knives Out|movie|2019|7.9|Comedy,Crime,Drama|Rian Johnson|Daniel Craig,Ana de Armas|A detective investigates the death of the patriarch of an eccentric, combative family.
Se7en|movie|1995|8.6|Crime,Drama,Mystery|David Fincher|Morgan Freeman,Brad Pitt|Two detectives hunt a serial killer who uses the seven deadly sins as his motives.
Zodiac|movie|2007|7.7|Crime,Drama,Mystery|David Fincher|Jake Gyllenhaal,Robert Downey Jr.|A San Francisco cartoonist becomes an amateur detective obsessed with tracking down the Zodiac Killer.
Notting Hill|movie|1999|7.2|Comedy,Drama,Romance|Roger Michell|Hugh Grant,Julia Roberts|The life of a simple bookshop owner changes when he meets the most famous film star in the world.
When Harry Met Sally...|movie|1989|7.7|Comedy,Drama,Romance|Rob Reiner|Billy Crystal,Meg Ryan|Harry and Sally have known each other for years, and are very good friends, but they fear sex would ruin the friendship.
The Notebook|movie|2004|7.8|Drama,Romance|Nick Cassavetes|Gena Rowlands,Ryan Gosling|A poor yet passionate young man falls in love with a rich young woman, giving her a sense of freedom.
Paddington|movie|2014|7.3|Adventure,Comedy,Family|Paul King|Hugh Bonneville,Ben Whishaw|A young Peruvian bear travels to London in search of a home and meets the kindly Brown family.
Toy Story|movie|1995|8.3|Adventure,Animation,Comedy|John Lasseter|Tom Hanks,Tim Allen|A cowboy doll is profoundly threatened when a new spaceman action figure supplants him as top toy.
WALL·E|movie|2008|8.4|Adventure,Animation,Family|Andrew Stanton|Ben Burtt,Elissa Knight|A small waste-collecting robot inadvertently embarks on a space journey that will decide the fate of mankind.
Coco|movie|2017|8.4|Adventure,Animation,Drama|Lee Unkrich|Anthony Gonzalez,Gael García Bernal|Aspiring musician Miguel enters the Land of the Dead to find his great-great-grandfather, a legendary singer.
Spirited Away|movie|2001|8.6|Adventure,Animation,Family|Hayao Miyazaki|Rumi Hiiragi,Miyu Irino|A sullen girl wanders into a world ruled by gods, witches and spirits, where humans are changed into beasts.
My Neighbor Totoro|movie|1988|8.1|Animation,Comedy,Family|Hayao Miyazaki|Hitoshi Takagi,Noriko Hidaka|Two girls move to the country to be near their ailing mother and have adventures with forest spirits.
Ex Machina|movie|2014|7.7|Drama,Sci-Fi,Thriller|Alex Garland|Alicia Vikander,Domhnall Gleeson|A young programmer evaluates the human qualities of a highly advanced humanoid A.I.
Lady Bird|movie|2017|7.4|Comedy,Drama|Greta Gerwig|Saoirse Ronan,Laurie Metcalf|In 2002, an artistically inclined girl comes of age in Sacramento, California during her senior year of high school.
Hidden Figures|movie|2016|7.8|Biography,Drama,History|Theodore Melfi|Taraji P. Henson,Octavia Spencer|The story of a team of female African-American mathematicians who served a vital role in NASA.
Parasite|movie|2019|8.5|Drama,Thriller|Bong Joon Ho|Song Kang-ho,Lee Sun-kyun,Cho Yeo-jeong|Greed and class discrimination threaten the newly formed relationship between the wealthy Park family and the destitute Kim clan.
The Good, the Bad and the Ugly|movie|1966|8.8|Adventure,Western|Sergio Leone|Clint Eastwood,Eli Wallach|A bounty hunting scam joins two men in an uneasy alliance against a third in a race to find gold.
Mad Max: Fury Road|movie|2015|8.1|Action,Adventure,Sci-Fi|George Miller|Tom Hardy,Charlize Theron|In a post-apocalyptic wasteland, a woman rebels against a tyrannical ruler.
Breaking Bad|series|2008–2013|9.5|Crime,Drama,Thriller|Vince Gilligan|Bryan Cranston,Aaron Paul|A chemistry teacher diagnosed with cancer turns to manufacturing methamphetamine with a former student.
Better Call Saul|series|2015–2022|9.0|Crime,Drama|Vince Gilligan|Bob Odenkirk,Rhea Seehorn|The trials of criminal lawyer Jimmy McGill before his fateful run-in with Walter White.
Dark|series|2017–2020|8.7|Crime,Drama,Mystery|Baran bo Odar|Louis Hofmann,Karoline Eichhorn|A family saga with a supernatural twist, set in a German town where two children disappear.
Black Mirror|series|2011–|8.7|Drama,Mystery,Sci-Fi||Daniel Lapaine,Hannah John-Kamen|An anthology exploring a twisted, high-tech multiverse where humanity's greatest innovations and darkest instincts collide.
The Office|series|2005–2013|9.0|Comedy||Steve Carell,Rainn Wilson|A mockumentary on a group of typical office workers.
Friends|series|1994–2004|8.9|Comedy,Romance||Jennifer Aniston,Courteney Cox|Follows the personal and professional lives of six friends living in Manhattan.
Ted Lasso|series|2020–|8.8|Comedy,Drama,Sport||Jason Sudeikis,Hannah Waddingham|American college football coach Ted Lasso heads to London to manage a struggling soccer team.
The Expanse|series|2015–2022|8.5|Drama,Mystery,Sci-Fi||Steven Strait,Dominique Tipper|In the 24th century, a disparate band of antiheroes unravel a vast conspiracy that threatens the Solar System.
Stranger Things|series|2016–2025|8.6|Drama,Fantasy,Horror||Millie Bobby Brown,Finn Wolfhard|When a young boy vanishes, a small town uncovers a mystery involving secret experiments and supernatural forces.
Fullmetal Alchemist: Brotherhood|series|2009–2010|9.1|Action,Adventure,Animation||Rie Kugimiya,Junichi Suwabe|Two brothers search for a Philosopher's Stone after an attempt to revive their mother goes wrong.
Planet Earth|series|2006|9.4|Documentary,Family||David Attenborough,Sigourney Weaver|A documentary series on the wildlife found on Earth.
Bluey|series|2018–|9.3|Animation,Comedy,Family||David McCormack,Melanie Zanetti|The slice-of-life adventures of an Australian Blue Heeler puppy as she explores the world with her family.
South Park|series|1997–|8.7|Animation,Comedy|Trey Parker|Trey Parker,Matt Stone|Follows the misadventures of four irreverent grade-schoolers in the quiet, dysfunctional town of South Park, Colorado.
`.trim().split('\n').map((l, i) => {
  const [name, type, releaseInfo, imdbRating, genres, director, cast, description] = l.split('|'), a = (s) => s.split(',').filter(Boolean);
  return { id: `tt${String(9000000 + i)}`, type, name, releaseInfo, imdbRating, genres: a(genres), director: a(director), cast: a(cast), description };
});

function realPool() {
  const dir = path.join(ROOT, 'catalog'), out = new Map();
  const walk = (d) => fs.existsSync(d) && fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
    const f = path.join(d, e.name); if (e.isDirectory()) return walk(f);
    if (f.endsWith('.json')) try { (JSON.parse(fs.readFileSync(f, 'utf8')).metas || []).forEach((m) => out.has(m.id) || out.set(m.id, m)); } catch { /* being written by the updater */ }
  });
  walk(dir); return [...out.values()];
}
const POOL = realPool();
const names = (text, o, pool = FIXTURE) => match(text, pool, o).items.map((x) => x.meta.name);
const has = (text, ...want) => { const got = names(text); want.forEach((w) => assert.ok(got.includes(w), `"${text}" should offer ${w}, got ${got.join(', ')}`)); return got; };
const hasNot = (text, ...bad) => { const got = names(text); assert.ok(got.length, `"${text}" found nothing`); bad.forEach((w) => assert.ok(!got.includes(w), `"${text}" should not offer ${w}`)); return got; };

test('shape, determinism and limits', () => {
  const a = match('cozy movies', FIXTURE), b = match('cozy movies', [...FIXTURE].reverse());
  assert.deepEqual(a, b);
  assert.ok(a.items.length && a.items.every((x) => FIXTURE.includes(x.meta) && typeof x.why === 'string' && x.why));
  assert.equal(match('movies from the 90s', FIXTURE, { limit: 3 }).items.length, 3);
  assert.equal(new Set(match('comedy', [...FIXTURE, ...FIXTURE]).items.map((x) => x.meta.id)).size, match('comedy', FIXTURE).items.length);
});

test('nothing understood means nothing offered', () => {
  for (const t of ['', '   ', 'asdf qwerty zxcv', '???', 'the of and', 'xylograph blorp', null, undefined]) assert.deepEqual([match(t, FIXTURE).items, match(t, FIXTURE).understood], [[], []], String(t));
  assert.deepEqual(match('heist', []).items, []);
});

test('moods', () => {
  has('mind-bending', 'Inception', 'Memento', 'Black Mirror', 'Dark');
  assert.ok(has('something cozy and warm', 'Paddington', 'My Neighbor Totoro').every((n) => !['Saw', 'Se7en', 'The Conjuring', 'Breaking Bad'].includes(n)));
  has('a real tearjerker', "Schindler's List", 'The Notebook', 'Coco');
  hasNot('date night', 'Saw', 'Bluey', 'Saving Private Ryan');
  assert.ok(names('background noise while I cook').slice(0, 3).includes('The Office'));
  has('rainy night mystery', 'Se7en', 'Zodiac');
  assert.equal(match('rainy night mysteries', FIXTURE).name, 'Rainy night mysteries');
});

test('themes and synonyms', () => {
  has('heists', 'Heat', "Ocean's Eleven", 'Inception');
  has('time travel', 'Back to the Future', 'Groundhog Day', 'Dark');
  has('movies set in space', 'Interstellar', 'WALL·E', 'Alien');
  assert.deepEqual(has('courtroom', '12 Angry Men', 'A Few Good Men', 'Better Call Saul').length, 3);
  has('robots', 'WALL·E', 'Ex Machina'); has('coming of age', 'Lady Bird'); has('based on a true story', 'Hidden Figures', 'Zodiac');
  has('survival', 'Cast Away'); has('korean', 'Parasite'); has('dinosaurs', 'Jurassic Park');
  assert.deepEqual(names('anime').sort(), ['Fullmetal Alchemist: Brotherhood', 'My Neighbor Totoro', 'Spirited Away']);
});

test('not', () => {
  hasNot('creepy but not gory', 'Saw', 'Alien'); has('creepy but not gory', 'The Others');
  hasNot('thriller, not scary', 'Saw', 'The Conjuring', 'The Others');
  hasNot('sci-fi, no horror', 'Alien');
  hasNot('comedy but not animated', 'Toy Story', 'Bluey', 'South Park');
  hasNot('no horror or war', 'Saving Private Ryan', 'Alien');
  hasNot('drama without Tom Cruise', 'A Few Good Men', 'Top Gun: Maverick');
  assert.deepEqual(names('sci-fi without subtitles'), names('sci-fi'));
  assert.ok(has('not scary but funny', 'The Office').length);
});

test('years', () => {
  const years = (t) => match(t, FIXTURE).items.map((x) => +x.meta.releaseInfo.slice(0, 4));
  const all = (t, f) => { const y = years(t); assert.ok(y.length && y.every(f), `${t}: ${y}`); };
  all('90s movies', (y) => y >= 1990 && y <= 1999); all("something from the '90s", (y) => y >= 1990 && y <= 1999); all('nineties thrillers', (y) => y >= 1990 && y <= 1999);
  all('before 2000', (y) => y < 2000); all('since 2015', (y) => y >= 2015); all('after 2015', (y) => y > 2015);
  all('between 1990 and 2005', (y) => y >= 1990 && y <= 2005); all('drama 1990-2005', (y) => y >= 1990 && y <= 2005); all('early 2000s', (y) => y >= 2000 && y <= 2004);
  all('80s or 90s comedy', (y) => y >= 1980 && y < 2000); all('from 1995', (y) => y === 1995); all('nothing too old', (y) => y >= 2000); all('not from the 90s', (y) => y < 1990 || y > 1999);
  all('new shows', (y) => y >= 2019);
});

test('ratings, length and type', () => {
  const r = (t) => match(t, FIXTURE).items.map((x) => +x.meta.imdbRating);
  for (const [t, n] of [['above 8', 8], ['rated 8.5 or higher', 8.5], ['drama 8+', 8], ['at least 9', 9], ['imdb 8/10', 8], ['highly rated thrillers', 8]]) assert.ok(r(t).length && r(t).every((x) => x >= n), `${t}: ${r(t)}`);
  assert.deepEqual(names('comedy under 2 hours'), names('comedy')); assert.deepEqual(names('comedy, 90 minutes max'), names('comedy'));
  const ty = (t, o) => [...new Set(match(t, FIXTURE, o).items.map((x) => x.meta.type))];
  assert.deepEqual(ty('crime shows'), ['series']); assert.deepEqual(ty('crime film'), ['movie']); assert.deepEqual(ty('crime', { type: 'series' }), ['series']);
  assert.equal(ty('show me crime').length, 2);
});

test('people', () => {
  assert.deepEqual(names('Christopher Nolan').sort(), ['Inception', 'Interstellar', 'Memento', 'The Dark Knight']);
  assert.deepEqual(names('nolan movies').sort(), names('christoper nolan').sort());
  assert.deepEqual(names('tom hanks war movie'), ['Saving Private Ryan']);
  assert.match(match('with Tom Hanks', FIXTURE).items[0].why, /^With Tom Hanks/);
  assert.equal(match('tom hanks', FIXTURE).name, 'Tom Hanks picks');
  assert.ok(names('directed by miyazaki').includes('Spirited Away'));
});

test('like a title', () => {
  const g = names('movies like Inception'); assert.ok(!g.includes('Inception')); assert.ok(g.slice(0, 5).includes('Interstellar') || g.slice(0, 5).includes('Memento'), g.join());
  assert.ok(names('something like breaking bad').slice(0, 2).includes('Better Call Saul'));
  assert.ok(!names('like The Conjuring but not gory').includes('Saw'));
  assert.deepEqual(names('like incepton'), names('like Inception'));
  assert.equal(match('like the office', FIXTURE).name, 'More like The Office');
  assert.equal(names('Heat')[0], 'Heat');
  assert.deepEqual(names('I would like a heist movie'), names('a heist movie'));
});

test('kids and family stay safe', () => {
  for (const t of ['for kids', 'something for my 6 year old', 'family movie night', 'kid friendly comedy', 'cartoons for toddlers']) { const g = hasNot(t, 'South Park', 'Saw', 'Se7en', 'Stranger Things', 'Alien'); assert.ok(g.some((n) => ['Bluey', 'Paddington', 'Toy Story'].includes(n)), t); }
});

test('found while reading real rows', () => {
  const g = names('less violent crime shows'); assert.ok(g.includes('Better Call Saul') && !g.includes('The Office'), g.join());
  assert.ok(names('feel good movie').includes('Paddington')); assert.deepEqual(match('feel good movie', FIXTURE).understood, ['Feel-good', 'Movies']);
  assert.ok(!names('superheroes but not dc').includes('The Dark Knight'));
  assert.deepEqual(names('movies about xylophones'), []);
  assert.equal(names('cartoon for adults')[0], 'South Park'); assert.ok(names('ghibli').every((n) => ['Spirited Away', 'My Neighbor Totoro'].includes(n)));
});

test('a pool without ratings still gives good rows', () => {
  const bare = FIXTURE.map(({ imdbRating, ...m }) => m);
  for (const t of ['highly rated thrillers', 'above 8', 'the best movies', 'mind-bending']) { const r = match(t, bare); assert.ok(r.items.length >= 4, t); assert.ok(r.items.every((x) => !/rated/.test(x.why))); assert.doesNotMatch(r.name, /rated/i); }
  assert.ok(match('highly rated', bare).understood.some((x) => /No ratings/.test(x)));
  assert.ok(names('mind-bending', {}, bare).slice(0, 3).includes('Inception'));
});

test('typing mistakes', () => {
  for (const [bad, good] of [['heits', 'heist'], ['commedy', 'comedy'], ['thriler', 'thriller'], ['time travle', 'time travel'], ['mind bendng', 'mind bending'], ['documentry', 'documentary'], ['romatic', 'romantic'], ['mistery', 'mystery']]) assert.deepEqual(names(bad), names(good), bad);
});

test('names and text are tidy', () => {
  const prompts = [...IDEAS.map((i) => i.text), 'like Inception but funny', 'highly rated 90s heist thriller', 'romantic comedies before 2000', 'tom hanks or brad pitt', 'not scary', 'chess', 'dark comedy series', 'horror comedy', 'sad anime', 'a '.repeat(300) + 'western'];
  for (const p of prompts) for (const pool of [FIXTURE, POOL]) {
    const r = match(p, pool); if (!pool.length) continue;
    assert.ok(r.name.length <= 64 && r.name[0] === r.name[0].toUpperCase(), r.name);
    for (const s of [r.name, ...r.understood, ...r.items.map((x) => x.why)]) assert.ok(!/[·•—~]|undefined|NaN|  /.test(s.replace('WALL·E', '')), `${p}: ${s}`);
  }
  assert.equal(match('romantic comedies before 2000', FIXTURE).name, 'Romantic comedies before 2000');
});

test('the ideas work on the real pool', { skip: POOL.length < 150 && 'catalog not filled yet' }, () => {
  assert.ok(IDEAS.length >= 10);
  for (const i of IDEAS) { const r = match(i.text, POOL); assert.ok(r.items.length >= 6, `${i.label}: only ${r.items.length}`); }
});
