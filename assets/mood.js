/* Queued mood matcher: turns everyday words into a row, offline and without any key.
 * Pure functions over the static pool: no DOM, no network, no randomness. Loaded as a
 * classic script (window.QueuedMood) and by Node tests (require).
 *
 * How it works: the prompt is read in passes, each pass taking the words it understood:
 * lengths (ignored), "like <Title>", people, years, ratings, type words, then CONCEPTS.
 * People, years, ratings, type and "not ..." are hard limits; concepts are scored. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.QueuedMood = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const IDEAS = [
    { label: 'Rainy night mystery', text: 'a rainy night mystery, clever but not gory' },
    { label: 'Cozy and kind', text: 'something cozy and heartwarming' },
    { label: 'Mind-bending', text: 'mind-bending sci-fi that makes me think' },
    { label: 'Edge of my seat', text: 'edge of my seat thriller, highly rated' },
    { label: 'Date night', text: 'date night, funny and romantic' },
    { label: 'One last job', text: 'heist movies with a clever twist' },
    { label: 'Lost in space', text: 'space adventures since 2000' },
    { label: '90s throwback', text: 'the best movies of the 90s' },
    { label: 'Family movie night', text: 'fun family movie night, nothing scary' },
    { label: 'Good cry', text: 'a tearjerker drama' },
    { label: 'Really happened', text: 'inspiring true stories' },
    { label: 'Easy background show', text: 'easy comedy series for background noise' },
  ];

  // ---- Text helpers ----
  const plain = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/['’‘`]/g, '').replace(/&/g, ' and ');
  const norm = (s) => plain(s).replace(/[^a-z0-9]+/g, ' ').trim();
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const list = (a) => (a.length < 3 ? a.join(' and ') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
  const noThe = (s) => s.replace(/^(the|a|an) (?=.)/, '');
  const words = (s) => s.split(/\s+/).filter(Boolean);

  function stem(w) {
    if (w.length < 4 || /\d/.test(w)) return w;
    let s = w.replace(/ies$/, 'y').replace(/(ss|sh|ch|x|z)es$/, '$1').replace(/([^su])s$/, '$1');
    if (s.length > 5) s = s.replace(/(ing|ed)$/, '').replace(/([^aeiouls])\1$/, '$1');
    return s.length > 3 ? s.replace(/e$/, '') : s;
  }

  // Edit distance where a swapped pair counts once; gives up above max.
  function distance(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let p2 = [], p1 = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const row = [i];
      for (let j = 1; j <= b.length; j++) {
        row[j] = Math.min(p1[j] + 1, row[j - 1] + 1, p1[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], p2[j - 2] + 1);
      }
      p2 = p1; p1 = row;
    }
    return p1[b.length];
  }

  // ---- Lexicon ----
  // k: 'g' genre, 'm' mood, 't' theme. say: the "understood" phrase. adj/pl: for row names. tag: for `why`.
  // w: phrases people type. g: genre weights (negative = pulls away). re: found in the description or title.
  // on: well-known titles that belong even when their blurb does not say so. off: titles that never do.
  const C = [];
  const phr = (s) => s.split('|').map((x) => x.trim()).filter(Boolean);
  const add = (k, id, say, w, o) => C.push({ k, id, say, w: phr(w), g: {}, ...o,
    re: o.re ? new RegExp(`\\b(?:${o.re})`, 'g') : null, on: new Set(phr(o.on || '').map((x) => noThe(norm(x)))), off: new Set(phr(o.off || '').map((x) => noThe(norm(x)))) });
  const genre = (id, name, w, o) => add('g', id, name, w, { adj: name.toLowerCase(), tag: name.toLowerCase(), need: [name], ...o });

  genre('comedy', 'Comedy', 'comedy|comedies|comedic', { pl: 'comedies' });
  genre('drama', 'Drama', 'drama|dramatic', { pl: 'dramas' });
  genre('horror', 'Horror', 'horror|horror movie|scary movie|slasher|monster movie', {});
  genre('thriller', 'Thriller', 'thriller|suspense|suspenseful', { pl: 'thrillers' });
  genre('mystery', 'Mystery', 'mystery|mysteries|mysterious|whodunit|whodunnit|puzzle', { pl: 'mysteries' });
  genre('scifi', 'Sci-Fi', 'sci fi|scifi|science fiction|syfy|futuristic|sf', { adj: 'sci-fi' });
  genre('romance', 'Romance', 'romance|romantic|love story|love stories|love|falling in love|rom', { adj: 'romantic', pl: 'romances' });
  genre('action', 'Action', 'action|action packed|explosions|shootout|fight scenes|fights|car chase|car chases|badass', {});
  genre('adventure', 'Adventure', 'adventure|adventurous|quest|swashbuckling|treasure hunt', { pl: 'adventures' });
  genre('fantasy', 'Fantasy', 'fantasy|fantastical', {});
  genre('crime', 'Crime', 'crime|criminal|true crime', {});
  genre('animation', 'Animation', 'animation|animated|cartoon', { adj: 'animated', tag: 'animation' });
  genre('documentary', 'Documentary', 'documentary|documentaries|docu|docuseries|docs|nature show', { pl: 'documentaries' });
  genre('war', 'War', 'war|wartime|ww2|wwii|ww1|world war|world war two|world war 2|military|soldier|battlefield', { re: 'world war|soldiers?\\b|nazis?\\b|wartime|vietnam war|battalion|platoon', adj: 'war' });
  genre('western', 'Western', 'western|cowboy|wild west|old west', { pl: 'westerns', re: 'cowboys?|gunslinger|bounty hunter.*west|wild west|old west' });
  genre('history', 'History', 'history|historical|period piece|period drama|costume drama', { adj: 'historical', re: '1[0-8]\\d\\ds?\\b|(?:first|second|early|mid)[ -](?:19|18)th|19th.century|18th.century|ancient|medieval|queen elizabeth|roman empire', on: 'Downton Abbey|The Crown|Bridgerton|Pride & Prejudice|Shogun|Peaky Blinders|Gladiator|Braveheart' });
  genre('biography', 'Biography', 'biography|biopic|biographical|life story', { adj: 'biographical', pl: 'biopics' });
  genre('musical', 'Musical', 'musical|broadway|sing along|singalong|singing|songs', { pl: 'musicals', re: 'musical\\b|sings?\\b|singers?\\b|songs?\\b', on: 'La La Land|The Greatest Showman|Grease|Chicago|Les Miserables|West Side Story|Mamma Mia!|The Lion King|Frozen|Moana|Encanto|Coco|Wicked|Hamilton|The Sound of Music|Singin\' in the Rain|Aladdin|Beauty and the Beast|Moulin Rouge!|Mary Poppins' });
  genre('sport', 'Sport', 'sport|sports|football|soccer|basketball|baseball|boxing|boxer|racing|athlete|underdog team', { adj: 'sports', tag: 'sport', re: 'football|soccer|basketball|baseball|box(?:er|ing)\\b|hockey|tennis|athlet|coach\\b|racing|race car|wrestl(?:er|ing (?!with))|championship|olympi', on: 'Ted Lasso|Rocky|Creed|Rush|Ford v Ferrari|Moneyball|Friday Night Lights|Haikyuu!!|Raging Bull|Million Dollar Baby|Warrior|Remember the Titans|Cool Runnings|Ping Pong the Animation|Cobra Kai|The Karate Kid|Challengers|Drive to Survive|The Last Dance|Slam Dunk', off: 'Pulp Fiction|Snatch|Vertigo|Forrest Gump|Fight Club' });
  genre('reality', 'Reality', 'reality|reality tv|competition show|cooking show|baking', { need: ['Reality-TV', 'Game-Show'], adj: 'reality' });
  genre('romcom', 'Romantic comedy', 'romantic comedy|romantic comedies|romcom|rom com', { all: ['Romance', 'Comedy'], need: [], adj: 'romantic comedy', pl: 'romantic comedies' });
  genre('noir', 'Noir', 'noir|film noir|neo noir|hardboiled', { need: ['Film-Noir'], adj: 'noir', tag: 'noir', re: 'noir\\b|private (?:eye|detective|investigator)', on: 'Chinatown|L.A. Confidential|Blade Runner|Blade Runner 2049|Se7en|Sin City|Double Indemnity|The Maltese Falcon|The Big Sleep|Memento|Drive|Nightcrawler|True Detective|Sunset Boulevard|The Third Man|Touch of Evil|Mulholland Drive|Zodiac|Taxi Driver|The Usual Suspects|Brick|Motherless Brooklyn|Perry Mason|Who Framed Roger Rabbit' });
  add('g', 'anime', 'Anime', 'anime|manga|shonen', { adj: 'anime', tag: 'anime', anime: true });

  add('g', 'adulttoon', 'Animation for adults', 'adult animation|adult animated|adult cartoon|animation for adults|animated for adults|cartoon for adults|cartoon for grown ups|animated for grown ups', { adj: 'grown-up animated', tag: 'animation for adults', toon: true });

  // Moods
  const mood = (id, say, w, o) => add('m', id, say, w, o);
  mood('cozy', 'Cozy', 'cozy|cosy|cozier|sleep|lullaby|comfort|comforting|comfy|comfort watch|warm|gentle|wholesome|soothing|relaxing|chill|calm|soft|low stakes|sunday afternoon|lazy sunday|hygge|unwind|wind down|sick day|under a blanket|blanket', { adj: 'cozy', g: { Comedy: .35, Family: .4, Romance: .3, Animation: .2, Fantasy: .1, Horror: -1, Thriller: -.7, War: -1, Crime: -.4, Action: -.4, 'Sci-Fi': -.15, Mystery: -.1 }, re: 'charming|friendship|village|small[ -]town|kind(?:ness|hearted)|bakery|gentle|heartwarming|bookshop|cottage', on: 'Paddington|Paddington 2|My Neighbor Totoro|Kiki\'s Delivery Service|Ted Lasso|Gilmore Girls|Schitt\'s Creek|The Great British Bake Off|Amelie|Little Women|Knives Out|Only Murders in the Building|Parks and Recreation|Notting Hill|You\'ve Got Mail|Pride & Prejudice|Chef|Julie & Julia|Fantastic Mr. Fox|All Creatures Great and Small|Heartstopper|The Good Place|Whisper of the Heart|Anne with an E|The Princess Bride|About Time|Bluey|The Holiday|Friends|New Girl|Howl\'s Moving Castle|Abbott Elementary|The Secret Life of Walter Mitty|Frieren: Beyond Journey\'s End' });
  mood('feelgood', 'Feel-good', 'feel good|feelgood|broke up|breakup|bad day|rough day|long day|stressed|feeling down|feeling low|homesick|feel better|uplifting|heartwarming|cheerful|happy|joyful|optimistic|hopeful|positive|cheer me up|cheer up|lift my mood|pick me up|smile|sweet|wholesome fun|happy ending', { adj: 'feel-good', g: { Comedy: .5, Family: .35, Romance: .25, Music: .3, Musical: .3, Animation: .2, Sport: .3, Adventure: .1, Horror: -1, Thriller: -.8, War: -1, Crime: -.6, Mystery: -.3 }, re: 'friendship|dreams?\\b|joy|unlikely (?:friend|bond)|inspir', on: 'The Intouchables|Forrest Gump|Paddington|Paddington 2|Ted Lasso|School of Rock|Sing Street|Little Miss Sunshine|Amelie|Up|Coco|Soul|The Pursuit of Happyness|It\'s a Wonderful Life|Back to the Future|Ferris Bueller\'s Day Off|The Princess Bride|Green Book|CODA|Chef|About Time|The Secret Life of Walter Mitty|Billy Elliot|Hidden Figures|The Full Monty|Schitt\'s Creek|Parks and Recreation|Mamma Mia!|Singin\' in the Rain|La La Land|Wonder|Good Will Hunting', off: 'Joker|BoJack Horseman|Fleabag|The Wolf of Wall Street|Dr. Strangelove or: How I Learned to Stop Worrying and Love the Bomb|Jojo Rabbit|Life Is Beautiful|Grave of the Fireflies' });
  mood('funny', 'Funny', 'funny|funnier|hilarious|laugh|laughs|laughing|laugh out loud|lol|make me laugh|humor|humour|goofy|silly|witty|light hearted|lighthearted|light|light and easy|fun|quirky|stupid funny|dumb|sitcom|spoof|parody|slapstick|stand up', { adj: 'funny', need: ['Comedy'], off: 'The Truman Show|Parasite|Life Is Beautiful|Forrest Gump' });
  mood('dark comedy', 'Dark comedy', 'dark comedy|dark comedies|dark humor|dark humour|black comedy|satire|satirical', { adj: 'dark', noun: 'comedies', all: ['Comedy'], any: ['Crime', 'Thriller', 'Horror', 'War'], re: 'satir|black comedy|dark(?:ly)? comi', on: 'Parasite|Fargo|In Bruges|Barry|Fleabag|Succession|The White Lotus|Dr. Strangelove or: How I Learned to Stop Worrying and Love the Bomb|The Lobster|American Psycho|Jojo Rabbit|Don\'t Look Up|The Menu|BoJack Horseman|The Banshees of Inisherin|Get Out|Three Billboards Outside Ebbing, Missouri|The Death of Stalin|Triangle of Sadness|Heathers|Snatch|Pulp Fiction|The Big Lebowski|Dead to Me|Burn After Reading|Veep|Beef|The End of the F***ing World|Poor Things|The Favourite|I Care a Lot|After Life|The Boys', off: 'Beverly Hills Cop|Rush Hour|Home Alone' });
  mood('mindbending', 'Mind-bending', 'mind bending|mindbending|mind blowing|mind bender|mindfuck|mind fuck|mind game|mind games|mess with my head|trippy|surreal|weird|strange|thought provoking|makes me think|make me think|think|cerebral|confusing|reality bending|psychological|existential|philosophical', { adj: 'mind-bending', g: { 'Sci-Fi': .32, Mystery: .32, Thriller: .15, Horror: -.15, Family: -.6, Comedy: -.2, Action: -.1, Adventure: -.15, Romance: -.1 }, re: 'realit(?:y|ies)|dreams?\\b|memor(?:y|ies)|simulat|parallel|alternate|identity|subconscious|time loop|paradox|conscious|amnesia|sanity|nothing is (?:as|what)|perception|hallucinat', on: 'Inception|Memento|The Prestige|Shutter Island|Fight Club|The Matrix|Donnie Darko|Eternal Sunshine of the Spotless Mind|Mulholland Drive|Primer|Arrival|Interstellar|Coherence|Predestination|Tenet|Black Mirror|Dark|Severance|Westworld|Paprika|Perfect Blue|Everything Everywhere All at Once|The Truman Show|Being John Malkovich|Annihilation|Ex Machina|Enemy|Synecdoche, New York|Oldboy|Devs|Mr. Robot|Twin Peaks|The OA|Lost|Serial Experiments Lain|Neon Genesis Evangelion|Source Code|Looper|12 Monkeys|Get Out|2001: A Space Odyssey|Solaris|Stalker|The Usual Suspects|The Sixth Sense|Steins;Gate|Undone|Black Swan|Triangle|Russian Doll|Twilight Zone|The Twilight Zone|Blade Runner 2049|Silo|Maniac|Rick and Morty|Vanilla Sky|Dark City|Total Recall|Minority Report', off: 'Spirited Away|Coco|Jurassic Park|Star Wars|Zodiac' });
  mood('clever', 'Clever', 'clever|smart|intelligent|brainy|twist|plot twist|twisty|twists|unpredictable|surprising|clever twist', { adj: 'clever', soft: true, g: { Mystery: .4, Thriller: .2, 'Sci-Fi': .2, Crime: .15, Action: -.15, Family: -.2 }, re: 'conspir|unravel|puzzle|secret|deception|con (?:man|artist)|nothing is|cat[ -]and[ -]mouse', on: 'Inception|Memento|The Prestige|Knives Out|Glass Onion|The Usual Suspects|The Sixth Sense|Shutter Island|Parasite|Gone Girl|Fight Club|Ocean\'s Eleven|The Sting|Oldboy|Sherlock|Dark|Severance|Westworld|Now You See Me|Inside Man|Catch Me If You Can|Arrival|Primer|Get Out|Psycho|Witness for the Prosecution|Death Note|Money Heist|Mr. Robot|The Handmaiden|Lupin|Logan Lucky|Baby Driver|Reservoir Dogs|Snatch|L.A. Confidential|Se7en|Chinatown|The Good Place|Slow Horses|Clue|Vertigo|Rear Window|Poker Face|Only Murders in the Building' });
  mood('creepy', 'Creepy', 'creepy|creepier|scary|scarier|spooky|eerie|unsettling|frightening|terrifying|haunting|chilling|scare me|scare|scares|jump scares|halloween|nightmares|sinister|disturbing|atmospheric|scared', { adj: 'creepy', pl: 'creepy picks', g: { Horror: .7, Mystery: .2, Thriller: .15, Comedy: -.35, Family: -.4, Action: -.15, Animation: -.2, Crime: -.05, Adventure: -.2 }, re: 'haunt|ghosts?\\b|demon|possess(?:ed|ion)|supernatural|paranormal|evil|sinister|terror|terrif|eerie|creepy|curse|occult|witch|cult\\b|asylum', on: 'The Haunting of Hill House|The Silence of the Lambs|Shutter Island|The Others|The Sixth Sense|Coraline|Twin Peaks|Rosemary\'s Baby|Se7en|Stranger Things|Marianne|Zodiac|Prisoners|Black Swan|Midnight Mass|From', off: 'Ghostbusters|Scooby-Doo|Coco|Spirited Away|Harry Potter and the Sorcerer\'s Stone|Beetlejuice', avoid: ['Horror'], noun: '' });
  mood('gory', 'Gory', 'gory|gore|bloody|blood|graphic|splatter|gruesome|brutal|violent|violence|torture', { adj: 'brutal', re: 'blood|gor[ey]\\b|slaughter|massacre|mutilat|dismember|cannibal|zombie|chainsaw|flesh|brutal|savage|tortur|gruesome|murder spree|undead', on: 'Saw|Hostel|The Evil Dead|Evil Dead|Evil Dead II|The Thing|The Walking Dead|The Texas Chain Saw Massacre|Hannibal|The Boys|Invincible|Terrifier|Terrifier 2|Terrifier 3|Aliens|Predator|Shaun of the Dead|Zombieland|Kill Bill: Volume 2|The Silence of the Lambs|Psycho|Kill Bill: Vol. 1|Kill Bill: Vol. 2|Kill Bill: Volume 1|28 Days Later|28 Days Later...|Train to Busan|Dawn of the Dead|Halloween|Scream|Alien|The Fly|The Substance|Midsommar|Game of Thrones|Squid Game|American Psycho|The Raid|The Raid: Redemption|The Raid 2|Django Unchained|Saving Private Ryan|Spartacus|Vikings|Attack on Titan|Bone Tomahawk|Mandy|The Fall of the House of Usher|Se7en|A Nightmare on Elm Street|Hereditary|300|Sin City|Oldboy|Dexter|Friday the 13th|The Cabin in the Woods|Sinners|Nosferatu|X|Pearl|Ready or Not|Berserk|Devilman Crybaby|Chainsaw Man|Logan|Deadpool|John Wick' });
  mood('sad', 'Tearjerker', 'tearjerker|tear jerker|sad|sadder|cry|crying|make me cry|good cry|ugly cry|tears|weepy|heartbreaking|heartbreak|emotional|moving|touching|depressing|devastating|gut wrenching|bittersweet|melancholy|melancholic|poignant|grief|tragic|tragedy', { adj: 'tearjerker', tagAdj: 'moving', g: { Drama: .3, Romance: .15, Family: .05, War: .15, Biography: .05, Comedy: -.35, Horror: -.8, Action: -.4, Thriller: -.3, Mystery: -.2, 'Sci-Fi': -.15, Crime: -.3, Fantasy: -.1 }, re: 'dying|terminal|cancer|grie(?:f|v)|death of|loss\\b|tragic|orphan|widow|illness|holocaust|heartbreak|farewell|loses? (?:his|her|their)|lost love|mourn|dementia|alzheimer|suicid|slavery', reW: .3, on: 'Schindler\'s List|Grave of the Fireflies|The Green Mile|Titanic|The Notebook|Up|Coco|Manchester by the Sea|A Star Is Born|Marley & Me|Hachi: A Dog\'s Tale|Life Is Beautiful|The Fault in Our Stars|Brokeback Mountain|Forrest Gump|Million Dollar Baby|Dead Poets Society|Your Name.|A Silent Voice|A Silent Voice: The Movie|This Is Us|Aftersun|Moonlight|Room|Blue Valentine|The Father|Marriage Story|Eternal Sunshine of the Spotless Mind|Past Lives|Me Before You|About Time|Call Me by Your Name|Atonement|The Boy in the Striped Pajamas|The Pursuit of Happyness|After Life|Normal People|Clannad: After Story|Violet Evergarden|Your Lie in April|Never Let Me Go|A Monster Calls|Bridge to Terabithia|The Elephant Man|Requiem for a Dream|12 Years a Slave|The Pianist|Lion|Philadelphia|Terms of Endearment|P.S. I Love You|The Last of Us|Beaches|The Iron Giant|Hamnet|Society of the Snow|Toy Story 3' });
  mood('tense', 'Edge of your seat', 'edge of my seat|edge of your seat|edge of the seat|on edge|tense|gripping|intense|nail biter|nail biting|nailbiter|nerve wracking|adrenaline|thrilling|exciting|heart pounding|fast paced|pulse pounding|high stakes|not boring|cant look away|riveting', { adj: 'edge-of-your-seat', tagAdj: 'tense', g: { Thriller: .6, Action: .2, Crime: .15, Mystery: .15, Horror: .2, War: .1, 'Sci-Fi': .05, Comedy: -.5, Family: -.7, Romance: -.4, Animation: -.3, Documentary: -.4 }, re: 'race against|hostage|surviv|trapped|kidnap|hunted|deadly|time is running|ticking|manhunt|escape|serial killer|assassin', on: 'Uncut Gems|Whiplash|Sicario|Prisoners|Gravity|Dunkirk|1917|A Quiet Place|Se7en|Heat|No Country for Old Men|24|Breaking Bad|Ozark|Bodyguard|Captain Phillips|Mad Max: Fury Road|Die Hard|Speed|Argo|The Hurt Locker|Money Heist|Squid Game|The Fugitive|Panic Room|Parasite|Green Room|Hijack|Slow Horses|Severance|The Night Agent|The Bear|Chernobyl|Death Note|Nightcrawler|Jaws|Alien|Aliens|The Silence of the Lambs|Homeland|Adolescence|Misery|Zero Dark Thirty|Buried' });
  mood('rainy', 'Rainy night', 'rainy night|rainy day|rainy|rainy evening|stormy night|stormy|rain|storm outside|dark and stormy|late night|moody|foggy|gloomy|autumn night', { adj: 'rainy night', g: { Mystery: .55, Crime: .15, Drama: .1, Thriller: .15, Romance: .1, 'Film-Noir': .5, Action: -.4, Comedy: -.15, Family: -.3, Sport: -.4, Animation: -.2, War: -.3, 'Sci-Fi': -.1, Adventure: -.25, Horror: -.1 }, re: 'detective|murder mystery|mansion|small[ -]town|private (?:eye|investigator)|disappear|fog\\b|rain', on: 'Blade Runner|Se7en|Knives Out|Glass Onion|Zodiac|Clue|Sherlock|Broadchurch|True Detective|The Girl with the Dragon Tattoo|Gone Girl|Shutter Island|Rear Window|Vertigo|Mare of Easttown|Murder on the Orient Express|Only Murders in the Building|Twin Peaks|The Others|Chinatown|In the Mood for Love|Lost in Translation|Gosford Park|Rebecca|The Prestige|The Batman|Prisoners|Dark|Memories of Murder|Mindhunter|Poirot|Agatha Christie\'s Poirot|Death on the Nile|Luther|The Sixth Sense|Wednesday' });
  mood('datenight', 'Date night', 'date night|first date|date|with my girlfriend|with my boyfriend|with my wife|with my husband|with my partner|with my crush|valentine|valentines|valentines day|couple', { adj: 'date night', g: { Romance: .45, Comedy: .2, Music: .1, Musical: .1, Family: -.35, Horror: -.8, War: -.7, Animation: -.4, Crime: -.2, Documentary: -.5, Thriller: -.2, 'Sci-Fi': -.1 }, re: 'fall(?:s|ing)? in love|romance|lovers?\\b|soulmate', on: 'La La Land|Crazy, Stupid, Love.|About Time|Before Sunrise|When Harry Met Sally...|Notting Hill|10 Things I Hate About You|The Princess Bride|Knives Out|Pride & Prejudice|Crazy Rich Asians|Silver Linings Playbook|Midnight in Paris|Mr. & Mrs. Smith|Anyone But You|Ocean\'s Eleven|Bridgerton|Hitch|Palm Springs|Nobody Wants This|The Big Sick|Dirty Dancing|Ghost|Moonstruck|Normal People|Casablanca|In the Mood for Love|Before Sunset|Pride and Prejudice|Titanic|The Notebook', off: 'Forrest Gump|Eternal Sunshine of the Spotless Mind|Blue Valentine|Marriage Story|Brokeback Mountain' });
  mood('background', 'Easy background watching', 'background noise|background|something on in the background|easy watching|easy|easy watch|while i cook|while cooking|while i work|while working|while cleaning|while i clean|dont have to think|dont have to pay attention|turn my brain off|brain off|mindless|switch off|fall asleep|falling asleep|fall asleep to|comfort show|rewatch|rewatchable|simple|half watch', { adj: 'easy background', tagAdj: 'easygoing', g: { Comedy: .55, 'Sci-Fi': -.3, Fantasy: -.3, Action: -.4, Adventure: -.2, 'Reality-TV': .7, 'Game-Show': .6, 'Talk-Show': .5, Horror: -1, Thriller: -.7, Mystery: -.35, Drama: -.3, War: -1, Crime: -.2 }, series: .2, on: 'The Office|Friends|Seinfeld|Brooklyn Nine-Nine|Parks and Recreation|The Simpsons|How I Met Your Mother|Modern Family|The Big Bang Theory|New Girl|Bob\'s Burgers|Frasier|The Great British Bake Off|Community|Superstore|Abbott Elementary|Cheers|That \'70s Show|Futurama|Top Gear|Planet Earth|Schitt\'s Creek|Family Guy', off: 'BoJack Horseman|Fleabag|Barry|Parasite' });
  mood('inspiring', 'Inspiring', 'inspiring|inspirational|motivating|motivational|empowering|triumphant|triumph|against all odds|underdog|underdogs|never give up', { adj: 'inspiring', g: { Biography: .35, Sport: .4, Drama: .1, History: .1, Horror: -1, Crime: -.6, Thriller: -.4, War: -.2, Comedy: -.05 }, re: 'against all odds|overcom|persever|determin|dreams?\\b|struggl|inspir|champion|triumph|underdog|pioneer|first (?:woman|black|african)', on: 'Hidden Figures|The Pursuit of Happyness|Rocky|Rudy|Remember the Titans|Moneyball|The King\'s Speech|A Beautiful Mind|Hacksaw Ridge|The Intouchables|Billy Elliot|Erin Brockovich|Soul Surfer|The Blind Side|October Sky|Good Will Hunting|Dead Poets Society|Creed|Ted Lasso|The Shawshank Redemption|The Theory of Everything|Lion|Gandhi|CODA|Wonder|King Richard|Nyad|Society of the Snow|Apollo 13|Ford v Ferrari|Haikyuu!!', off: 'The Wolf of Wall Street|Raging Bull|The Social Network|Oppenheimer|Goodfellas|Catch Me If You Can|I, Tonya|Schindler\'s List|The Pianist|12 Years a Slave|BlacKkKlansman|Lawrence of Arabia|Amadeus|Bohemian Rhapsody|Foxcatcher' });
  mood('dark', 'Dark', 'dark|darker|gritty|bleak|grim|twisted|edgy|noirish|serious|heavy', { adj: 'dark', g: { Crime: .4, Thriller: .3, Horror: .3, Mystery: .2, War: .3, Drama: .1, Comedy: -.6, Family: -1, Animation: -.2, Romance: -.3, Adventure: -.2 }, re: 'dark|corrupt|murder|serial killer|brutal|violent|underworld|dystopi|obsess', on: 'Joker|Breaking Bad|The Dark Knight|The Batman|Se7en|Requiem for a Dream|Black Mirror|Chernobyl|True Detective|No Country for Old Men|There Will Be Blood|Dark|The Handmaid\'s Tale|Berserk' });
  mood('epic', 'Epic', 'epic|big screen|blockbuster|grand|sweeping|spectacle|spectacular|visually stunning|beautiful|gorgeous|stunning visuals|visuals|large scale', { adj: 'epic', g: { Adventure: .4, Action: .2, Fantasy: .25, 'Sci-Fi': .2, History: .25, War: .25, Drama: .03, Comedy: -.6, Horror: -.6, Family: -.3, Crime: -.4, Romance: -.05 }, re: 'epic|empire|kingdom|galaxy|legend|battle|quest|destiny|throne', on: 'Dune|Dune: Part One|Dune: Part Two|Lawrence of Arabia|Gladiator|Avatar|Mad Max: Fury Road|Interstellar|Blade Runner 2049|2001: A Space Odyssey|Game of Thrones|Titanic|Oppenheimer|Shogun|Foundation|Braveheart|Seven Samurai|1917|Princess Mononoke' });
  mood('nostalgic', 'Nostalgic', 'nostalgic|nostalgia|childhood|throwback|retro', { adj: 'nostalgic', on: 'The Goonies|E.T. the Extra-Terrestrial|Back to the Future|Home Alone|Jurassic Park|Stranger Things|The Breakfast Club|Ghostbusters|Stand by Me|Ferris Bueller\'s Day Off|The Lion King|Toy Story|Jumanji|Matilda|Hook|Mrs. Doubtfire|The Karate Kid|Big|Labyrinth|The NeverEnding Story|The Princess Bride|Friends|The Wonder Years|Grease|Dirty Dancing|Raiders of the Lost Ark|Indiana Jones and the Raiders of the Lost Ark|The Sandlot|The Simpsons|Aladdin|Space Jam|Batman: The Animated Series|Pokemon|Sailor Moon|Dragon Ball Z|Gremlins|Freaks and Geeks|Star Wars|Star Wars: Episode IV - A New Hope|Men in Black|The Mummy|That \'70s Show|Beetlejuice|Who Framed Roger Rabbit' });

  // Themes. Found by description or by the title list; genre alone never makes a theme.
  const theme = (id, say, w, o) => add('t', id, say, w, { adj: say.toLowerCase(), tag: say.toLowerCase(), ...o });
  theme('heist', 'Heists', 'heist|bank robbery|robbery|robbers|rob a bank|robbing|thief|thieves|one last job|con artist|con artists|con man|scam|scammer|caper|stealing', { adj: 'heist', tag: 'heists', re: 'heist|robber|robs?\\b|robbing|thie(?:f|ves)|steals?\\b|stealing|con (?:man|men|artist)|swindl|casinos?\\b.*(?:rob|crew)|grifter', on: 'Inception|Heat|Ocean\'s Eleven|Ocean\'s Eight|The Italian Job|Money Heist|Baby Driver|Reservoir Dogs|Now You See Me|Inside Man|Logan Lucky|The Town|Lupin|Hell or High Water|Point Break|Dog Day Afternoon|The Sting|Snatch|Widows|Kaleidoscope|Catch Me If You Can|Fast Five|Ant-Man|Army of Thieves|The Killing|Jackie Brown|Good Time|Den of Thieves|The Thomas Crown Affair|Leverage|Hustlers|American Hustle|The Brothers Bloom|Matchstick Men|Lock, Stock and Two Smoking Barrels|The Great Train Robbery|Triple Frontier|The Asphalt Jungle|Rififi', off: 'Bicycle Thieves|Aladdin|The Usual Suspects|Princess Mononoke' });
  theme('timetravel', 'Time travel', 'time travel|time travelling|time traveling|time traveler|time traveller|time machine|time loop|time loops|groundhog day|back in time|stuck in time|travel through time', { re: 'time[ -]?(?:travel|loop|machine|warp)|(?:back|travels?|sent) (?:in|through|to the) (?:time|past)|same day (?:over|again)|(?:into|from) the (?:past|future)|relive|timelines?\\b', on: 'Back to the Future|Back to the Future Part II|Back to the Future Part III|Looper|Primer|Groundhog Day|Edge of Tomorrow|Interstellar|12 Monkeys|Dark|Doctor Who|Predestination|About Time|Tenet|The Terminator|Terminator 2: Judgment Day|Outlander|11.22.63|Palm Springs|Source Code|Steins;Gate|Bill & Ted\'s Excellent Adventure|Hot Tub Time Machine|Loki|The Umbrella Academy|Happy Death Day|Russian Doll|Donnie Darko|Avengers: Endgame|Arrival|Midnight in Paris|X-Men: Days of Future Past|The Girl Who Leapt Through Time|Quantum Leap|The Adam Project|See You Yesterday|Travelers|Your Name.|Harry Potter and the Prisoner of Azkaban|Star Trek|Triangle|Timecrimes|Life on Mars|Tokyo Revengers|Erased|Lightyear' });
  theme('space', 'Space', 'space|outer space|in space|astronaut|astronauts|spaceship|spaceships|planet|planets|galaxy|nasa|mars|moon|space opera|space travel|martian', { re: 'outer space|astronaut|spaceship|spacecraft|space (?:station|ship|crew|mission|travel|colony)|starship|interstellar|galax|nasa\\b|lunar|\\bmars\\b|wormhole|cosmos|planets?\\b|orbit|the moon\\b|space\\b', on: 'Interstellar|Gravity|The Martian|Apollo 13|2001: A Space Odyssey|Star Wars|Star Wars: Episode IV - A New Hope|Star Wars: Episode V - The Empire Strikes Back|The Empire Strikes Back|Return of the Jedi|Star Trek|Alien|Aliens|Ad Astra|First Man|Moon|WALL-E|WALL\u00b7E|Guardians of the Galaxy|Guardians of the Galaxy Vol. 2|Guardians of the Galaxy Vol. 3|The Expanse|Firefly|Battlestar Galactica|The Mandalorian|Andor|For All Mankind|Cowboy Bebop|Dune|Dune: Part One|Dune: Part Two|Serenity|Contact|The Right Stuff|Foundation|Sunshine|Solaris|Rogue One: A Star Wars Story|Star Trek: The Next Generation|The Fifth Element|Lightyear|Lost in Space|Futurama|Cosmos: A Spacetime Odyssey|Passengers|Galaxy Quest|Red Dwarf|The Orville|Project Hail Mary|Arcane', off: 'A Quiet Place|Planet of the Apes|Planet Earth|Planet Earth II|Blue Planet II|Our Planet|Under the Skin|Arcane|Panic Room|The Tree of Life|The Terminal' });
  theme('courtroom', 'Courtroom', 'courtroom|court|lawyer|lawyers|trial|legal|legal drama|attorney|judge|jury|law', { adj: 'courtroom', tag: 'courtroom scenes', re: 'lawyer|attorney|courtroom|\\btrial\\b|jur(?:y|or)|court\\b|prosecut|judge\\b|legal|defen[sc]e (?:counsel|attorney)|defends?\\b', on: '12 Angry Men|A Few Good Men|To Kill a Mockingbird|Better Call Saul|The Lincoln Lawyer|Anatomy of a Fall|Philadelphia|The Trial of the Chicago 7|My Cousin Vinny|Legally Blonde|Suits|Primal Fear|Witness for the Prosecution|Kramer vs. Kramer|Erin Brockovich|The Good Wife|Presumed Innocent|Anatomy of a Murder|The Verdict|A Time to Kill|Just Mercy|Daredevil|Boston Legal|Perry Mason|The Night Of|Extraordinary Attorney Woo|Judgment at Nuremberg|Marriage Story|Juror #2|Liar Liar|The People v. O.J. Simpson: American Crime Story', off: 'Challengers' });
  theme('survival', 'Survival', 'survival|survive|surviving|stranded|shipwreck|castaway|wilderness|lost at sea|deserted island|desert island|stuck on an island|plane crash', { re: 'surviv|stranded|shipwreck|marooned|wilderness|deserted island|plane crash|crash[ -]?land|castaway|avalanche', on: 'Cast Away|The Revenant|127 Hours|The Martian|Life of Pi|Gravity|Lost|Society of the Snow|All Is Lost|Into the Wild|The Grey|Everest|Squid Game|Alice in Borderland|Yellowjackets|The Hunger Games|Battle Royale|Train to Busan|A Quiet Place|I Am Legend|The Road|Arctic|The Shallows|Alive|The Last of Us|The Walking Dead|The Poseidon Adventure|The 100|Snowpiercer|Mad Max: Fury Road|Children of Men|Bird Box|Dunkirk|The Impossible|Station Eleven|Silo', off: 'Big Little Lies' });
  theme('robots', 'Robots and AI', 'robot|robots|android|androids|ai|artificial intelligence|cyborg|cyborgs|machines|mecha|sentient machines|killer robots', { adj: 'robot', tag: 'robots', re: 'robot|android|artificial intelligence|cyborg|\\bai\\b|\\ba\\.i\\.|machines?\\b|humanoid|synth|mecha\\b|operating system|replicant', on: 'WALL-E|WALL\u00b7E|Ex Machina|I, Robot|The Terminator|Terminator 2: Judgment Day|Blade Runner|Blade Runner 2049|Westworld|Her|The Iron Giant|A.I. Artificial Intelligence|The Matrix|Big Hero 6|Real Steel|Transformers|Pacific Rim|RoboCop|M3GAN|The Wild Robot|Ghost in the Shell|Chappie|Bicentennial Man|Humans|Neon Genesis Evangelion|Robot Dreams|Metropolis|Futurama|The Creator|Short Circuit|2001: A Space Odyssey|Person of Interest|Pluto|Battlestar Galactica|Mobile Suit Gundam|Love, Death & Robots|Astro Boy|The Mitchells vs. the Machines|Upgrade', off: 'Mr. Robot|Back to the Future|Hot Tub Time Machine|Groundhog Day' });
  theme('comingofage', 'Coming of age', 'coming of age|growing up|teen|teens|teenage|teenager|teenagers|high school|school|adolescence|young adult|college|university', { adj: 'coming-of-age', tag: 'growing up', re: 'teen(?:age)?|high school|coming[ -]of[ -]age|adolescen|grow(?:ing|s) up|schoolboy|schoolgirl|summer camp|freshman|boyhood|12-year-old|13-year-old|14-year-old|15-year-old|16-year-old|17-year-old', on: 'Stand by Me|Lady Bird|The Breakfast Club|Boyhood|The Perks of Being a Wallflower|Moonlight|Juno|Superbad|Dead Poets Society|Eighth Grade|Sing Street|Almost Famous|Ferris Bueller\'s Day Off|Mean Girls|Sex Education|Stranger Things|Freaks and Geeks|Heartstopper|Call Me by Your Name|The Edge of Seventeen|Spirited Away|Rushmore|My So-Called Life|Clueless|Booksmart|Dazed and Confused|Never Have I Ever|Derry Girls|Inside Out|Inside Out 2|Turning Red|The 400 Blows|My Girl|Euphoria|Kiki\'s Delivery Service|The Holdovers|Good Will Hunting|Little Women|The Fabelmans|Boyz n the Hood|City of God|Skins', off: 'Breaking Bad|The Silence of the Lambs|Dexter|Memories of Murder|Taxi Driver|Cobra Kai|Adolescence|Taken|Hereditary|The Exorcist' });
  theme('truestory', 'True stories', 'true story|true stories|based on a true story|based on true events|based on real events|real story|real life|real events|really happened|actually happened|true events|real people|real', { adj: 'true story', noun: 'picks', tag: 'real events', need: ['Biography'], re: 'true (?:story|events|crime)|real[ -]life|based on (?:the )?(?:real|actual|true)|story of (?:how|the real)', on: 'Schindler\'s List|Apollo 13|Spotlight|Catch Me If You Can|Hidden Figures|Argo|Zodiac|The Social Network|Goodfellas|Chernobyl|The Crown|Band of Brothers|Society of the Snow|127 Hours|Oppenheimer|Hotel Rwanda|Narcos|The Big Short|Dopesick|Captain Phillips|Sully|The Imitation Game|The Pianist|12 Years a Slave|All the President\'s Men|Moneyball|Ford v Ferrari|The Conjuring|Unbelievable|Titanic|Memories of Murder|Mindhunter|When They See Us|Dahmer - Monster: The Jeffrey Dahmer Story|Killers of the Flower Moon|I, Tonya|Green Book|Lion|The Dropout|Erin Brockovich|Hacksaw Ridge|Casino|The Intouchables|They Shall Not Grow Old|Blackfish|Senna|Free Solo|Man on Wire' });
  theme('superhero', 'Superheroes', 'superhero|superheroes|super hero|super heroes|comic book|comics|superpowers', { adj: 'superhero', re: 'superhero|super[ -]?(?:powers|human|soldier)|marvel|avengers|batman|gotham|superman|spider-man|x-men|mutants?\\b|vigilante|crime-?fighter|s\\.h\\.i\\.e\\.l\\.d', on: 'The Dark Knight|Batman Begins|The Dark Knight Rises|The Batman|Joker|Iron Man|The Avengers|Avengers: Infinity War|Avengers: Endgame|Black Panther|Logan|Deadpool|Deadpool 2|Deadpool & Wolverine|Wonder Woman|Guardians of the Galaxy|Guardians of the Galaxy Vol. 3|Spider-Man|Spider-Man 2|Spider-Man: No Way Home|Spider-Man: Into the Spider-Verse|Spider-Man: Across the Spider-Verse|The Incredibles|Watchmen|The Boys|Invincible|Daredevil|WandaVision|Loki|Peacemaker|The Penguin|My Hero Academia|One-Punch Man|One Punch Man|Batman: The Animated Series|Unbreakable|Kick-Ass|Thor: Ragnarok|Big Hero 6|Captain America: The Winter Soldier|Jessica Jones|The Umbrella Academy|Superman|Hellboy|X-Men: Days of Future Past|Shazam!|Megamind|Arrow|The Flash', off: 'Taxi Driver' });
  theme('marvel', 'Marvel', 'marvel|mcu|avengers|marvel movies', { nat: true, adj: 'Marvel', tag: 'Marvel heroes', re: 'marvel|avengers|wolverine|x-men|spider-man|peter parker|tony stark|s\\.h\\.i\\.e\\.l\\.d', on: 'Iron Man|The Avengers|Avengers: Infinity War|Avengers: Endgame|Black Panther|Logan|Deadpool|Deadpool 2|Deadpool & Wolverine|Guardians of the Galaxy|Guardians of the Galaxy Vol. 2|Guardians of the Galaxy Vol. 3|Spider-Man|Spider-Man 2|Spider-Man: No Way Home|Spider-Man: Into the Spider-Verse|Spider-Man: Across the Spider-Verse|Spider-Man: Homecoming|Daredevil|Daredevil: Born Again|WandaVision|Loki|Thor: Ragnarok|Captain America: The Winter Soldier|Captain America: Civil War|Jessica Jones|X-Men|X-Men: Days of Future Past|X-Men \'97|Moon Knight|The Punisher|Agatha All Along|Hawkeye|Legion|What If...?|Ant-Man|Doctor Strange|Big Hero 6|Ms. Marvel|She-Hulk: Attorney at Law|The Falcon and the Winter Soldier' });
  theme('dc', 'DC', 'dc|batman|superman|gotham|dc comics', { nat: true, adj: 'DC', tag: 'DC heroes', re: 'batman|gotham|superman|joker\\b|justice league|clark kent|bruce wayne', on: 'The Dark Knight|Batman Begins|The Dark Knight Rises|The Batman|Joker|Wonder Woman|Peacemaker|The Penguin|Batman: The Animated Series|Watchmen|Shazam!|Aquaman|The Suicide Squad|Superman|Arrow|The Flash|Harley Quinn|Creature Commandos|Smallville|Doom Patrol|Justice League|Titans', off: 'Mr. Robot|One Flew Over the Cuckoo\'s Nest' });
  theme('ghibli', 'Studio Ghibli', 'ghibli|studio ghibli', { nat: true, adj: 'Studio Ghibli', tag: 'Studio Ghibli', on: 'Spirited Away|My Neighbor Totoro|Princess Mononoke|Howl\'s Moving Castle|Kiki\'s Delivery Service|Castle in the Sky|Ponyo|The Wind Rises|The Boy and the Heron|Grave of the Fireflies|Nausicaa of the Valley of the Wind|Whisper of the Heart|The Tale of The Princess Kaguya|Porco Rosso|The Cat Returns|When Marnie Was There|Only Yesterday|Pom Poko|The Secret World of Arrietty|Arrietty|From Up on Poppy Hill|My Neighbors the Yamadas' });
  theme('disney', 'Disney and Pixar', 'disney|pixar', { nat: true, one: 'Disney', adj: 'Disney and Pixar', tag: 'Disney and Pixar', on: 'Toy Story|Toy Story 2|Toy Story 3|Toy Story 4|Toy Story 5|Finding Nemo|Finding Dory|Up|WALL-E|WALL\u00b7E|Coco|Soul|Luca|Elio|Inside Out|Inside Out 2|Ratatouille|The Incredibles|Incredibles 2|Monsters, Inc.|Monsters University|Cars|Brave|A Bug\'s Life|Turning Red|Elemental|Onward|Hoppers|The Lion King|Aladdin|Beauty and the Beast|The Little Mermaid|Mulan|Frozen|Frozen II|Moana|Moana 2|Encanto|Tangled|Zootopia|Zootopia 2|Big Hero 6|Wreck-It Ralph|Lilo & Stitch|Snow White and the Seven Dwarfs|Cinderella|Bambi|Pinocchio|Dumbo|Fantasia|Peter Pan|Sleeping Beauty|Alice in Wonderland|Lady and the Tramp|101 Dalmatians|One Hundred and One Dalmatians|The Jungle Book|Robin Hood|The Emperor\'s New Groove|Hercules|Tarzan|Pocahontas|The Hunchback of Notre Dame|The Princess and the Frog|Mary Poppins|Pirates of the Caribbean: The Curse of the Black Pearl|Gravity Falls|Phineas and Ferb|Raya and the Last Dragon|Bao|Atlantis: The Lost Empire' });
  theme('serialkiller', 'Serial killers', 'serial killer|serial killers|murderer|psychopath|killer|murder|murders', { adj: 'serial killer', tag: 'murder', re: 'serial (?:killer|murder)|psychopath|murder(?:er|s|ed)?\\b|killer', on: 'Se7en|Zodiac|The Silence of the Lambs|Mindhunter|Dexter|Memories of Murder|American Psycho|Psycho|Hannibal|You|True Detective|The Girl with the Dragon Tattoo|Death Note|Monster|M|Halloween|Scream|The Fall|Killing Eve|Knives Out|Gone Girl' });
  theme('detective', 'Detectives', 'detective|detectives|investigation|sleuth|solve a crime|solving crimes|police|cop|cops|cop show|police procedural|sherlock|agatha christie|fbi|murder mystery|murder mysteries', { adj: 'detective', tag: 'detectives', re: 'detective|investigat|sleuth|\\bfbi\\b|\\bcops?\\b|inspector|police|private eye|solv(?:e|es|ing)\\b', on: 'Knives Out|Glass Onion|Sherlock|Se7en|Zodiac|True Detective|Broadchurch|Only Murders in the Building|Chinatown|L.A. Confidential|Murder on the Orient Express|Death on the Nile|Mare of Easttown|Brooklyn Nine-Nine|The Wire|Columbo|Poker Face|Prisoners|Luther|Memories of Murder|Mindhunter|Fargo|Blade Runner|Detective Conan|Case Closed|The Killing|Clue|Monk|Elementary|Slow Horses|The Girl with the Dragon Tattoo|Zootopia|Who Framed Roger Rabbit', off: 'The Shawshank Redemption' });
  theme('spies', 'Spies', 'spy|spies|espionage|secret agent|secret agents|james bond|bond|cia|undercover|double agent|cold war', { adj: 'spy', re: 'spy\\b|spies|espionage|secret agent|\\bcia\\b|\\bmi6\\b|\\bmi5\\b|undercover|007|james bond|intelligence (?:agent|officer|agency)|kgb|cold war|covert', on: 'Casino Royale|Skyfall|GoldenEye|Goldfinger|The Bourne Identity|The Bourne Ultimatum|The Bourne Supremacy|Mission: Impossible|Mission: Impossible - Fallout|Tinker Tailor Soldier Spy|The Americans|Homeland|Slow Horses|Killing Eve|Kingsman: The Secret Service|Argo|Bridge of Spies|The Lives of Others|North by Northwest|Alias|Spy|Spy x Family|Spy Family|The Night Manager|Atomic Blonde|Munich|Jack Ryan|24|The Man from U.N.C.L.E.|Inglourious Basterds|The Departed|Infernal Affairs|Notorious|Austin Powers: International Man of Mystery|Chuck|Black Doves|Andor|No Time to Die|Totally Spies!', off: 'The Incredibles' });
  theme('mafia', 'Gangsters', 'mafia|mob|mobster|mobsters|gangster|gangsters|cartel|drug lord|drug dealer|drug dealers|drugs|organized crime|yakuza|crime family|gang', { adj: 'gangster', tag: 'gangsters', re: 'mafia|\\bmob\\b|mobster|gangsters?|cartel|drug (?:lord|king|deal|traffick|trade|empire)|organi[sz]ed crime|crime (?:family|boss|syndicate|lord)|yakuza|methamphetamine|cocaine|gangs?\\b', on: 'The Godfather|The Godfather Part II|The Godfather: Part II|The Godfather Part III|Goodfellas|Casino|Scarface|The Sopranos|The Departed|Breaking Bad|Better Call Saul|Narcos|Peaky Blinders|The Irishman|Once Upon a Time in America|Pulp Fiction|City of God|Gomorrah|Ozark|Boardwalk Empire|Donnie Brasco|Carlito\'s Way|Sicario|Eastern Promises|The Wire|Infernal Affairs|A Bronx Tale|American Gangster|The Untouchables|Snatch|Mean Streets|Miller\'s Crossing|A Prophet|Power|Gangs of New York|Tulsa King|The Penguin|Sonatine|Snowfall|MobLand|Black Mass', off: 'West Side Story|One Piece' });
  theme('zombies', 'Zombies', 'zombie|zombies|undead|outbreak', { adj: 'zombie', re: 'zombies?|undead|infected|walking dead', on: 'The Walking Dead|Train to Busan|28 Days Later|28 Days Later...|28 Years Later|Zombieland|Shaun of the Dead|World War Z|Dawn of the Dead|Night of the Living Dead|The Last of Us|Kingdom|All of Us Are Dead|I Am Legend|iZombie|Black Summer|Army of the Dead|Highschool of the Dead|Santa Clarita Diet|One Cut of the Dead|Cargo|Planet Terror|Ash vs Evil Dead' });
  theme('apocalypse', 'End of the world', 'apocalypse|apocalyptic|post apocalyptic|post apocalypse|end of the world|dystopia|dystopian|disaster|disaster movie|doomsday|pandemic|virus|wasteland', { adj: 'end-of-the-world', re: 'apocalyp|dystopi|end of the world|post-apocalyptic|wasteland|pandemic|extinction|doomsday|civili[sz]ation|virus|humanity|totalitarian|asteroid|plague|nuclear', on: 'Mad Max: Fury Road|Children of Men|The Road|The Matrix|The Last of Us|Snowpiercer|WALL-E|WALL\u00b7E|Silo|Fallout|The Handmaid\'s Tale|The Hunger Games|Station Eleven|The Walking Dead|A Quiet Place|Contagion|Don\'t Look Up|Armageddon|The Day After Tomorrow|Blade Runner|Terminator 2: Judgment Day|Akira|Nausicaa of the Valley of the Wind|Attack on Titan|2012|The Book of Eli|I Am Legend|Planet of the Apes|Dawn of the Planet of the Apes|V for Vendetta|Brazil|Squid Game|Dr. Strangelove or: How I Learned to Stop Worrying and Love the Bomb|The 100|Train to Busan|Leave the World Behind|Melancholia|Take Shelter|Waterworld|1984|Neon Genesis Evangelion|Twister|Twisters|Furiosa: A Mad Max Saga|Paradise|Black Mirror|28 Days Later', off: 'Interstellar|Ancient Apocalypse|Planet Earth|Oppenheimer' });
  theme('aliens', 'Aliens', 'alien|aliens|ufo|ufos|extraterrestrial|alien invasion|first contact|invasion', { adj: 'alien', tag: 'aliens', re: 'aliens?\\b|extraterrestrial|\\bufos?\\b|invaders?|xenomorph|first contact', on: 'Alien|Aliens|Arrival|E.T. the Extra-Terrestrial|District 9|Close Encounters of the Third Kind|Signs|Predator|Independence Day|Men in Black|The Thing|The X-Files|Nope|Contact|A Quiet Place|Edge of Tomorrow|Avatar|War of the Worlds|Annihilation|3 Body Problem|Falling Skies|Resident Alien|Lilo & Stitch|3rd Rock from the Sun|Mars Attacks!|Cloverfield|Under the Skin|The Day the Earth Stood Still|Pluribus|Attack the Block|Invasion of the Body Snatchers|The Iron Giant|Doctor Who|Dan Da Dan|DAN DA DAN|Parasyte: The Maxim|Super 8|Elio', off: 'Alienist' });
  theme('magic', 'Magic', 'magic|magical|wizard|wizards|witch|witches|fairy tale|fairytale|dragon|dragons|sorcery|spells|enchanted|whimsical', { adj: 'magical', re: 'magic|wizard|witch|dragons?\\b|sorcer|enchant|spell\\b|fairy|mythical', on: 'Harry Potter and the Sorcerer\'s Stone|Harry Potter and the Prisoner of Azkaban|Harry Potter and the Deathly Hallows: Part 2|The Lord of the Rings: The Fellowship of the Ring|The Lord of the Rings: The Two Towers|The Lord of the Rings: The Return of the King|Howl\'s Moving Castle|Spirited Away|Kiki\'s Delivery Service|Pan\'s Labyrinth|How to Train Your Dragon|Shrek|Stardust|The Witcher|Encanto|Merlin|Frozen|Game of Thrones|House of the Dragon|The Princess Bride|The Magicians|Wicked|The Wizard of Oz|Matilda|Fantastic Beasts and Where to Find Them|Wednesday|Avatar: The Last Airbender|Practical Magic|Fullmetal Alchemist: Brotherhood|Jujutsu Kaisen|Big Fish|Black Clover|The Prestige|My Neighbor Totoro|The Owl House', off: 'Enter the Dragon|The Girl with the Dragon Tattoo|The Blair Witch Project|The Witch|Red Dragon|Magic Mike|Magnolia|Now You See Me' });
  theme('vampires', 'Vampires', 'vampire|vampires|dracula|werewolf|werewolves', { adj: 'vampire', re: 'vampires?|dracula|werewol|bloodsuck|nosferatu', on: 'What We Do in the Shadows|Interview with the Vampire|Interview with the Vampire: The Vampire Chronicles|Let the Right One In|Twilight|Buffy the Vampire Slayer|True Blood|The Vampire Diaries|Nosferatu|Sinners|Blade|The Lost Boys|Only Lovers Left Alive|Castlevania|Hellsing Ultimate|From Dusk Till Dawn|An American Werewolf in London|Hotel Transylvania' });
  theme('ghosts', 'Ghosts', 'ghost|ghosts|haunted house|haunted|paranormal|supernatural|possession|exorcism|demons|spirits', { adj: 'ghost', noun: 'stories', tag: 'ghosts', re: 'ghost|haunt|poltergeist|paranormal|supernatural|possess(?:ed|ion)|exorcis|demon|spirits?\\b', on: 'The Conjuring|The Sixth Sense|The Others|The Haunting of Hill House|Ghostbusters|The Shining|Poltergeist|Insidious|The Exorcist|Ghosts|Beetlejuice|A Ghost Story|Coco|Spirited Away|Supernatural|Casper|The Haunting of Bly Manor|Paranormal Activity|Ghost|The Orphanage|Stranger Things|Hereditary|Evil|Demon Slayer: Kimetsu no Yaiba|The Ring|The Grudge|Mob Psycho 100', off: 'Scream|Ghost in the Shell|Ghost Dog: The Way of the Samurai|Spirited|Free Solo' });
  theme('food', 'Food', 'food|cooking|chef|chefs|kitchen|restaurant|culinary|foodie', { adj: 'food', re: 'chef|restaurant|kitchen|cooking\\b|culinary|gourmet|cuisine', on: 'Ratatouille|The Bear|Chef|Julie & Julia|The Menu|Chef\'s Table|The Great British Bake Off|Big Night|Burnt|Boiling Point|Food Wars! Shokugeki no Soma|Sweet Magnolias|The Hundred-Foot Journey|Babette\'s Feast|Tampopo|Eat Drink Man Woman|Delicious in Dungeon|Jiro Dreams of Sushi|Hell\'s Kitchen|MasterChef|The Taste of Things|Culinary Class Wars|Bon Appetit, Your Majesty|Bob\'s Burgers', off: 'The Silence of the Lambs|Breaking Bad|SpongeBob SquarePants|Airplane!|Chungking Express|Bad Monkey|Bridesmaids|Goodfellas' });
  theme('music', 'Music', 'music|musician|musicians|band|bands|rock band|rock star|concert|jazz|singer|rock and roll|hip hop|rap', { adj: 'music', re: 'musici|\\bband\\b|singer|jazz|drummer|pianist|guitar|rock (?:star|band|and|\'n)|composer|rapper|\\bdjs?\\b|orchestra|music\\b|k-pop', need: ['Music'], on: 'Whiplash|Almost Famous|Bohemian Rhapsody|School of Rock|A Star Is Born|Sing Street|Rocketman|La La Land|Amadeus|Coco|Walk the Line|This Is Spinal Tap|Daisy Jones & The Six|Treme|8 Mile|Elvis|Once|Inside Llewyn Davis|Soul|The Pianist|Ray|Straight Outta Compton|Tar|A Complete Unknown|Atlanta|Stop Making Sense|KPop Demon Hunters|Your Lie in April|Bocchi the Rock!|Begin Again|Purple Rain', off: 'Band of Brothers|The Sopranos|Time Bandits' });
  theme('politics', 'Politics', 'politics|political|president|white house|election|government|conspiracy|corruption|power struggle|journalism|journalist|journalists|newspaper', { adj: 'political', re: 'politic|president|white house|election|senator|congress|government|conspiracy|corrupt|journalis|reporters?\\b|prime minister|campaign', on: 'House of Cards|The West Wing|All the President\'s Men|Spotlight|Succession|Veep|The Crown|The Post|JFK|Lincoln|Borgen|Scandal|Homeland|Designated Survivor|The Ides of March|The Trial of the Chicago 7|Frost/Nixon|Mr. Smith Goes to Washington|The Diplomat|Z|V for Vendetta|The Manchurian Candidate|The Newsroom|Zodiac|Nightcrawler|State of Play|Game of Thrones|House of Cards|Andor|Vice|Wag the Dog|Paradise' });
  theme('workplace', 'Work life', 'workplace|office|office comedy|coworkers|at work|startup|business|wall street|finance|money|tech|silicon valley|rich people|wealthy|entrepreneurs', { adj: 'workplace', tag: 'work life', re: 'office\\b|employee|co-?workers?|company|corporat|wall street|start-?up|stockbroker|banker|business|compan|entrepreneur|billionaire|wealthy|media mogul', on: 'The Office|Severance|Parks and Recreation|Office Space|Succession|Silicon Valley|The Wolf of Wall Street|The Big Short|The Social Network|Mad Men|Industry|Billions|Margin Call|The Devil Wears Prada|Superstore|Abbott Elementary|Brooklyn Nine-Nine|The IT Crowd|Wall Street|Working Girl|Halt and Catch Fire|The Studio|Aggretsuko|Glengarry Glen Ross|Up in the Air|30 Rock|The White Lotus|Triangle of Sadness|Steve Jobs|The Apartment|9 to 5|The Dropout|Air|BlackBerry|Dopesick', off: 'Star Wars|Gladiator|Inception|The Sopranos|Toy Story|Monsters, Inc.' });
  theme('hospital', 'Medical', 'medical|doctor|doctors|hospital|nurse|nurses|surgeon|medical drama', { adj: 'medical', tag: 'medicine', re: 'hospital|surgeon|surgical|physician|nurses?\\b|medical|doctors? (?:who|at|and)|emergency room', on: 'Grey\'s Anatomy|House|ER|Scrubs|The Good Doctor|The Pitt|The Knick|Patch Adams|This Is Going to Hurt|Awakenings|Hospital Playlist|The Resident|M*A*S*H|MASH|Call the Midwife|Nurse Jackie|New Amsterdam|One Flew Over the Cuckoo\'s Nest|Contagion|Monster', off: 'Doctor Who' });
  theme('familydrama', 'Family ties', 'family drama|about family|about a family|dysfunctional family|family secrets|siblings|brothers|sisters|father and son|mother and daughter|father daughter|parenthood|parenting', { adj: 'family', noun: 'stories', tag: 'family ties', re: 'dysfunctional|famil(?:y|ies)|siblings?|brothers\\b|sisters\\b|father|mother|estranged', reW: .55, on: 'Succession|This Is Us|Little Miss Sunshine|Modern Family|The Royal Tenenbaums|Arrested Development|Everything Everywhere All at Once|Shoplifters|Six Feet Under|The Sopranos|Encanto|Gilmore Girls|Parenthood|Little Women|Minari|Shameless|The Godfather|Knives Out|August: Osage County|Coco|Kramer vs. Kramer|Bloodline|The Bear|Yellowstone', off: 'Band of Brothers' });
  theme('friendship', 'Friendship', 'friendship|friends|best friends|buddy|buddies|buddy movie|buddy cop|bromance|found family|group of friends', { adj: 'friendship', noun: 'stories', re: 'friends?\\b|friendship|buddies|buddy|unlikely (?:pair|duo|bond)|companion|bond (?:with|between|over)', on: 'Friends|Toy Story|The Intouchables|Stand by Me|Superbad|Thelma & Louise|Good Will Hunting|The Shawshank Redemption|Lethal Weapon|New Girl|How I Met Your Mother|E.T. the Extra-Terrestrial|Monsters, Inc.|Stranger Things|Bridesmaids|The World\'s End|One Piece|Frances Ha|Broad City|Booksmart|Butch Cassidy and the Sundance Kid|Rush Hour|The Nice Guys|Guardians of the Galaxy|Insecure|Firefly|Green Book|Paddington|Somebody Somewhere|Freaks and Geeks|Community' });
  theme('women', 'Strong women', 'strong female lead|female lead|strong women|strong woman|women|feminist|girl power|heroine|kick ass women|women led', { adj: 'women-led', tag: 'women in the lead', re: 'heroine|(?:young|teenage|determined|brilliant|fearless) (?:woman|girl)|women\\b|warrior (?:woman|princess)|\\bshe\\b|\\bher\\b|queen', reW: .55, on: 'Alien|Aliens|Kill Bill: Vol. 1|Mad Max: Fury Road|Wonder Woman|Hidden Figures|Little Women|Erin Brockovich|Thelma & Louise|Killing Eve|The Queen\'s Gambit|Mulan|Captain Marvel|Lady Bird|Barbie|Buffy the Vampire Slayer|The Handmaid\'s Tale|Fleabag|Big Little Lies|The Silence of the Lambs|Arrival|Gravity|Legally Blonde|Moana|Brave|Nikita|Sicario|Bridesmaids|The Hunger Games|Everything Everywhere All at Once|Princess Mononoke|Prey|The Marvelous Mrs. Maisel|Jessica Jones|Portrait of a Lady on Fire|Promising Young Woman|Poor Things|Arcane|Frozen|Derry Girls|Hacks|Fargo|The Substance|Furiosa: A Mad Max Saga' });
  theme('animals', 'Animals', 'animals|animal|dog|dogs|cat|cats|pets|puppy|wildlife|nature|horse|horses|penguins|bear|sharks|shark|dinosaur|dinosaurs', { adj: 'animal', noun: 'stories', re: 'animals?\\b|\\bdogs?\\b|\\bcats?\\b|wildlife|natural world|horses?\\b|penguin|panda|wol(?:f|ves)\\b|pupp(?:y|ies)|sharks?\\b|dinosaur|\\blions?\\b|\\bbears?\\b|rabbit|octopus|elephant|\\bpigs?\\b', on: 'Planet Earth|Planet Earth II|Blue Planet II|Our Planet|Hachi: A Dog\'s Tale|Marley & Me|Zootopia|The Lion King|Finding Nemo|Babe|Isle of Dogs|My Octopus Teacher|Bluey|Paddington|Kung Fu Panda|Fantastic Mr. Fox|Ratatouille|101 Dalmatians|Jaws|Jurassic Park|Lassie Come Home|March of the Penguins|The Secret Life of Pets|Flow|Watership Down|Madagascar|Free Willy|War Horse|Bambi|Tiger King|Beastars|Life of Pi', off: 'Dog Day Afternoon|Reservoir Dogs|Peaky Blinders|The Wolf of Wall Street|The Bear|The Deer Hunter|Straw Dogs|Jojo Rabbit|Who Framed Roger Rabbit|Donnie Darko|Teen Wolf|Slumdog Millionaire|Blue Eye Samurai|Animal House|Cat on a Hot Tin Roof' });
  theme('christmas', 'Christmas', 'christmas|xmas|holiday|holidays|santa|festive', { adj: 'Christmas', tag: 'Christmas', re: 'christmas|santa claus|\\bsanta\\b|holiday season|scrooge|\\belf\\b', on: 'Home Alone|Home Alone 2: Lost in New York|Elf|It\'s a Wonderful Life|Love Actually|Die Hard|Klaus|The Holiday|The Polar Express|How the Grinch Stole Christmas|The Nightmare Before Christmas|Miracle on 34th Street|A Christmas Carol|The Muppet Christmas Carol|National Lampoon\'s Christmas Vacation|Arthur Christmas|Gremlins|A Charlie Brown Christmas|Scrooged|Tokyo Godfathers|The Holdovers|The Santa Clause|Bad Santa|White Christmas|Carol', off: 'Friends' });
  theme('martialarts', 'Martial arts', 'martial arts|kung fu|karate|samurai|ninja|ninjas|sword fight|sword fighting|swords|swordsman', { adj: 'martial arts', re: 'martial art|kung[ -]fu|karate|samurai|ninja|swords?(?:man|men|play)?\\b|ronin|shaolin|sh[oō]gun', on: 'Crouching Tiger, Hidden Dragon|Enter the Dragon|The Matrix|Kill Bill: Vol. 1|Kill Bill: Vol. 2|Kung Fu Panda|Ip Man|The Raid|The Raid: Redemption|Seven Samurai|Yojimbo|Shogun|Blue Eye Samurai|Naruto|Naruto: Shippuden|Samurai Champloo|The Karate Kid|Cobra Kai|Hero|The Last Samurai|John Wick|Demon Slayer: Kimetsu no Yaiba|Rurouni Kenshin|Samurai Jack|Shang-Chi and the Legend of the Ten Rings|Harakiri|Warrior|Police Story|Drunken Master|Kung Fu Hustle|Vinland Saga|Ran|13 Assassins|House of Flying Daggers|Dragon Ball Z', off: 'The Lord of the Rings: The Fellowship of the Ring' });
  theme('prison', 'Prison', 'prison|jail|prison break|prison escape|inmate|inmates|convict', { adj: 'prison', re: 'prison|\\bjail|inmate|convict(?:s|ed)?\\b|incarcerat|penitentiary|death row', on: 'The Shawshank Redemption|The Green Mile|Prison Break|Orange Is the New Black|Escape from Alcatraz|A Prophet|Oz|Cool Hand Luke|The Great Escape|Papillon|Midnight Express|The Night Of|Chicken Run|Escape from New York|Hunger|Bronson|Dead Man Walking' });
  theme('roadtrip', 'Road trips', 'road trip|roadtrip|on the road|travel|travelling|traveling|vacation|wanderlust|journey', { adj: 'road trip', tag: 'travel', re: 'road[ -]?trip|cross-country|on the road|vacation|travels?\\b|hitchhik|journey', on: 'Little Miss Sunshine|Thelma & Louise|Into the Wild|Green Book|Rain Man|Nomadland|The Motorcycle Diaries|Dumb and Dumber|Easy Rider|Planes, Trains & Automobiles|Planes, Trains and Automobiles|Paris, Texas|The Straight Story|National Lampoon\'s Vacation|Sideways|Y Tu Mama Tambien|Almost Famous|Eat Pray Love|The Secret Life of Walter Mitty|Before Sunrise|Zombieland|The Darjeeling Limited|A Real Pain|It Happened One Night|The Way|Wild', off: 'Interstellar|Doctor Who|Back to the Future' });
  theme('ocean', 'The sea', 'ocean|sea|underwater|submarine|submarines|pirate|pirates|beach|sailing|sailor|boat|ship|mermaid', { adj: 'seafaring', tag: 'the sea', re: 'ocean|\\bsea\\b|underwater|submarine|pirates?|\\bsail|\\bboat|\\bships?\\b|\\bnaval|\\bnavy|mermaid|island|surf(?:er|ing)', on: 'Pirates of the Caribbean: The Curse of the Black Pearl|Finding Nemo|Titanic|Jaws|Moana|One Piece|Life of Pi|Das Boot|The Hunt for Red October|Master and Commander: The Far Side of the World|Blue Planet II|The Abyss|Captain Phillips|Black Sails|Ponyo|Aquaman|The Life Aquatic with Steve Zissou|Cast Away|My Octopus Teacher|The Lighthouse|Point Break|The Little Mermaid|Our Flag Means Death|Dunkirk|The Perfect Storm|Song of the Sea|Crimson Tide|Avatar: The Way of Water', off: 'Shutter Island|Ocean\'s Eleven|Alien|Star Wars|Guardians of the Galaxy|Jurassic Park' });
  theme('revenge', 'Revenge', 'revenge|vengeance|avenge|payback|vigilante|hitman|hitmen|assassin|assassins', { adj: 'revenge', re: 'reveng|vengeance|aveng(?:e|es|ing)\\b|hit ?man|assassin|retribution|vendetta|vigilante', on: 'John Wick|Kill Bill: Vol. 1|Kill Bill: Vol. 2|Oldboy|Gladiator|The Count of Monte Cristo|Taken|Memento|Leon: The Professional|Leon|Django Unchained|Unforgiven|The Glory|Promising Young Woman|The Revenant|Blue Ruin|The Crow|V for Vendetta|Man on Fire|Barry|Blue Eye Samurai|Lady Snowblood|The Northman|True Grit|Payback|Death Wish|Collateral|The Punisher|Get Carter|Nobody|Vinland Saga|91 Days', off: 'The Avengers|Avengers: Endgame' });
  theme('smalltown', 'Small towns', 'small town|small towns|countryside|village|rural|farm', { adj: 'small town', tag: 'small-town life', re: 'small[ -](?:\\w+ )?town|village|rural|countryside|\\bfarm|quiet town|remote town|town of', on: 'Twin Peaks|Fargo|Stranger Things|Gilmore Girls|Schitt\'s Creek|Mare of Easttown|Broadchurch|Hot Fuzz|Virgin River|Three Billboards Outside Ebbing, Missouri|It\'s a Wonderful Life|Ozark|My Neighbor Totoro|Northern Exposure|The Last Picture Show|All Creatures Great and Small|Dark|Friday Night Lights|Footloose|Hart of Dixie|Clarkson\'s Farm|Local Hero|Virgin River|Doc Martin|Reservation Dogs|Minari|Riverdale|Sweet Magnolias|Everwood' });
  theme('videogames', 'Games', 'video game|video games|videogame|gaming|gamer|gamers|game', { adj: 'gaming', tag: 'games', re: 'video ?games?|gamers?\\b|arcade|chess|virtual reality|\\bgames?\\b', on: 'Ready Player One|The Queen\'s Gambit|Wreck-It Ralph|Tron|WarGames|Jumanji|Jumanji: Welcome to the Jungle|Free Guy|Arcane|The Last of Us|Fallout|Sword Art Online|No Game No Life|Scott Pilgrim vs. the World|Edgerunners|Cyberpunk: Edgerunners|Squid Game|Castlevania|The Super Mario Bros. Movie|Sonic the Hedgehog|Alice in Borderland|Mythic Quest|Searching for Bobby Fischer|Tetris|Shangri-La Frontier|A Minecraft Movie|Pokemon|Yu-Gi-Oh! Duel Monsters|Log Horizon|eXistenZ|Spy Kids 3-D: Game Over', off: 'Game of Thrones|The Imitation Game|Game Night|Molly\'s Game|He Got Game|Funny Games' });
  theme('lgbtq', 'LGBTQ stories', 'lgbt|lgbtq|gay|queer|lesbian|trans|same sex', { nat: true, tag: 'LGBTQ stories', adj: 'LGBTQ', noun: 'stories', re: '\\bgay\\b|lesbian|queer|homosexual|transgender|same-sex|drag queen|closeted', on: 'Moonlight|Brokeback Mountain|Heartstopper|Call Me by Your Name|Carol|Portrait of a Lady on Fire|Pose|Schitt\'s Creek|The L Word|Milk|Love, Simon|The Handmaiden|Blue Is the Warmest Colour|Blue Is the Warmest Color|Queer Eye|It\'s a Sin|Philadelphia|Paris Is Burning|Pride|Fellow Travelers|Our Flag Means Death|Angels in America|Will & Grace|All of Us Strangers|Red, White & Royal Blue|Tangerine|Orange Is the New Black|Boys Don\'t Cry|But I\'m a Cheerleader|Hacks|Killing Eve|Happy Together|Ammonite|Young Royals|The Birdcage|Heated Rivalry|RuPaul\'s Drag Race|Everything Everywhere All at Once' });
  theme('korean', 'Korean', 'korean|korea|k drama|k dramas|kdrama|kdramas', { nat: true, adj: 'Korean', tag: 'Korean', korean: true, re: 'korea|seoul|joseon', on: 'Parasite|Oldboy|Squid Game|Train to Busan|Memories of Murder|The Handmaiden|Crash Landing on You|Kingdom|The Glory|Vincenzo|Extraordinary Attorney Woo|All of Us Are Dead|Decision to Leave|Burning|I Saw the Devil|The Host|Mother|Hospital Playlist|Goblin|Guardian: The Lonely and Great God|When Life Gives You Tangerines|Sweet Home|The Wailing|Itaewon Class|My Mister|Signal|Culinary Class Wars|Past Lives|Hometown Cha-Cha-Cha|Minari|No Other Choice', off: 'M*A*S*H|MASH' });
  theme('japanese', 'Japanese', 'japanese|japan|tokyo', { nat: true, adj: 'Japanese', tag: 'Japan', japanese: true, re: 'japan|tokyo|samurai|kyoto|yakuza|shogun', on: 'Shogun|Lost in Translation|Seven Samurai|Tokyo Story|Shoplifters|Drive My Car|Perfect Days|Rashomon|Tokyo Vice|Godzilla Minus One|Midnight Diner: Tokyo Stories|Alice in Borderland' });
  theme('french', 'French', 'french|france|paris|parisian', { nat: true, adj: 'French', tag: 'France', re: 'french|france|paris\\b|parisian|marseille', on: 'Amelie|The Intouchables|Lupin|La Haine|Portrait of a Lady on Fire|Call My Agent!|Midnight in Paris|Before Sunset|The 400 Blows|Breathless|Ratatouille|Anatomy of a Fall|The Bureau|A Prophet|Emily in Paris|Les Miserables|Moulin Rouge!|Hugo|Leon: The Professional|Cleo from 5 to 7|Amour|Flow|Blue Is the Warmest Colour|Titane', off: 'Paris, Texas' });
  theme('british', 'British', 'british|england|english|london|uk', { nat: true, adj: 'British', tag: 'Britain', re: 'british|england|london|scotland yard|\\buk\\b|yorkshire|britain|birmingham', on: 'Sherlock|Fleabag|Peaky Blinders|Downton Abbey|The Crown|Broadchurch|Doctor Who|Luther|Notting Hill|Hot Fuzz|Shaun of the Dead|Paddington|Paddington 2|Love Actually|Trainspotting|Ted Lasso|The Office|Fawlty Towers|Skins|Slow Horses|The Great British Bake Off|Monty Python and the Holy Grail|Monty Python\'s Life of Brian|Snatch|Bridgerton|Adolescence|Blackadder|The IT Crowd|Peep Show|Bodyguard|Sex Education|Four Weddings and a Funeral|Top Gear|Black Mirror|Happy Valley|Line of Duty|Kingsman: The Secret Service|The King\'s Speech|Clarkson\'s Farm|Rivals|Pride & Prejudice' });
  theme('newyork', 'New York', 'new york|new york city|nyc|manhattan|brooklyn', { nat: true, adj: 'New York', tag: 'New York', re: 'new york|manhattan|brooklyn|\\bnyc\\b|bronx|harlem', on: 'Taxi Driver|Friends|Seinfeld|When Harry Met Sally...|Annie Hall|Sex and the City|Manhattan|Ghostbusters|Do the Right Thing|Only Murders in the Building|Brooklyn Nine-Nine|Breakfast at Tiffany\'s|You\'ve Got Mail|The Devil Wears Prada|How I Met Your Mother|Uncut Gems|Goodfellas|Mad Men|Girls|Broad City|Gossip Girl|Home Alone 2: Lost in New York|The Wolf of Wall Street|New Girl', off: 'New Girl' });

  // Audience
  const ADULT_TOON = new Set(phr('BoJack Horseman|South Park|Rick and Morty|Family Guy|Archer|Arcane|Invincible|Primal|Big Mouth|Final Space|Love, Death & Robots|The Simpsons|Futurama|King of the Hill|Bob\'s Burgers|Blue Eye Samurai|Castlevania|Castlevania: Nocturne|Undone|American Dad!|Robot Chicken|Smiling Friends|Hazbin Hotel|Harley Quinn|Loving Vincent|Persepolis|Waltz with Bashir|Isle of Dogs|Anomalisa|Watership Down|I Lost My Body|Flee|Sausage Party|Team America: World Police|Mary and Max|A Scanner Darkly|Fantastic Planet|Beavis and Butt-Head|Aqua Teen Hunger Force|The Venture Bros.|Creature Commandos|Tuca & Bertie|Common Side Effects|Pantheon|Solar Opposites|Central Park|Grave of the Fireflies|Princess Mononoke|Vox Machina|The Legend of Vox Machina|Memoir of a Snail|The Triplets of Belleville|Star Trek: Lower Decks|What If...?|X-Men \'97').map((x) => noThe(norm(x))));
  add('a', 'kids', 'For kids', 'kids|kid|children|child|toddler|toddlers|little ones|my son|my daughter|preschool|preschooler|nephew|niece|kid friendly|for the kids|grandkids', { adj: 'kids', noun: 'picks', tag: 'made for kids' });
  add('a', 'family', 'For the whole family', 'family|families|family friendly|whole family|family movie|family movie night|family film|family night|with the family|with my family|with my parents|all ages|clean', { adj: 'family', tag: 'family friendly' });

  const FAMILY_OK = new Set(phr('Back to the Future|Back to the Future Part II|Back to the Future Part III|Star Wars: Episode IV - A New Hope|Star Wars: Episode V - The Empire Strikes Back|Star Wars: Episode VI - Return of the Jedi|Pirates of the Caribbean: The Curse of the Black Pearl|Big|Hook|Mrs. Doubtfire|Raiders of the Lost Ark|Night at the Museum|Ghostbusters|The Karate Kid|School of Rock|Groundhog Day|Singin\' in the Rain|The Secret Life of Walter Mitty|The Princess Bride').map((x) => noThe(norm(x))));

  const byId = Object.fromEntries(C.map((c) => [c.id, c]));
  const LEX = new Map(); let LONGEST = 1; // stemmed phrase -> concept
  const VOCAB = new Map();                // stem -> word, for spelling fixes
  C.forEach((c) => c.w.forEach((p) => {
    const ws = words(p); LONGEST = Math.max(LONGEST, ws.length);
    const key = ws.map(stem).join(' ');
    if (!LEX.has(key)) LEX.set(key, c);
    ws.forEach((w) => { if (w.length > 4 && !VOCAB.has(stem(w))) VOCAB.set(stem(w), w); });
  }));

  // Everyday words that must never be "corrected" into a concept or searched as a keyword.
  const COMMON = new Set(words(`a about above actually after again all almost alone already also always am an and any anybody anyone anything are around as ask at atmosphere away awesome awhile back bad bed before being best better between big bit both boring boyfriend brand break bring but by came can cant cannot care catch chance change character characters choose classic come coming completely cool could couple crazy day days deep definitely did different do does doesnt doing dont down each early either else end ending english enjoy enough entire especially even evening ever every everybody everyone everything explore fancy far fast favorite favourite feature featuring feel feeling feels few film films find first five follow for forever four fresh friday from full game gave genre get getting girl give go going gonna good got great group guy guys had half hand happen happening happens hard has hate have having he hear heart help her here hers hey hidden high highly him his home hope hours house how huge i id idea if ill im imdb in interesting into involve involving is isnt it its job just keep kind kinda knew know large last late later latest least leave less let lets like liked likes line little live lives living long longer look looking lot lots love loved lovely low made main make makes making man many matter may maybe me mean men middle might mind minute minutes modern moment monday mood more morning most mostly mother movie movies much must my name near need never new next nice night nights no nobody none not nothing now number of off often oh ok okay old older on once one ones only open or other others our out over own part parts pay people perfect perhaps person pick picks place places play please plot point preferably pretty prefer probably problem put quality question quick quite random rather read reading ready really recent recommend recommendation recommendations rest right round run same saturday save saw say scene scenes season seat second see seen seriously set shall she short should show shows similar since six slow small so some somebody someone something sometime sort sound start star starring stars stay still stop story stories stuff style such suggest suggestion suggestions sunday super sure surprise take talk tell ten than thank thanks that thats the their them then there these they thing things thinking this those though three through thursday till tired title titles to today together tomorrow tonight too top total toward tuesday turn tv two type under until up upon us use used usually very vibe vibes view wait wanna want wanted wants was watch watched watching way we wednesday week weekend weekends weeks well went were what whatever when where whether which while white who whole why wife will with within without woman wont word words work working world worth would wrong yeah year years yes yesterday yet you young your youre actor actress actors director directed cast subtitle subtitles dubbed language minded sitting couch sofa popcorn netflix hulu series episode episodes binge bingeworthy watchlist tier list hour min mins cried plays played playing gives keeps getting found takes becomes must lead leads leading based including include includes totally basically literally honestly super-duper underrated overrated obscure popular famous unknown gem gems tasteful dinner lunch breakfast coffee beer wine pizza snacks girls boys mom dad parents grandma grandpa brother sister friend roommate alone ladies hollywood service services streaming trending setup weekends hangover party flight train plane trip lights stay awake energy`));

  // ---- What each title is ----
  const GENRE_ALIAS = { 'Science Fiction': ['Sci-Fi'], 'Sci-Fi & Fantasy': ['Sci-Fi', 'Fantasy'], 'Action & Adventure': ['Action', 'Adventure'], 'War & Politics': ['War'], Kids: ['Family'], Children: ['Family'], Sports: ['Sport'], Reality: ['Reality-TV'], Historical: ['History'], 'Film Noir': ['Film-Noir'], Anime: ['Anime', 'Animation'], SciFi: ['Sci-Fi'] };
  const JA = /^(?:(?:[kgstnhmrwydzbpjfc]|ky|gy|sh|sch|ch|ts|ny|hy|my|ry|by|py|jy|kk|tt|ss|pp|mm)?[aeiou]h?|n(?![aeiou]))+$/;
  const KO_FAMILY = /^(kim|lee|park|song|choi|jung|jeong|kang|cho|jo|yoon|yun|jang|lim|im|han|oh|seo|shin|kwon|hwang|ahn|bae|ryu|yoo|yu|gong|hyun|bong|ma|jin|son|heo|joo|ju|moon|noh|nam|go|ko|woo|ha|ji|byun|cha)$/;
  const isJa = (n) => { const w = words(norm(n)); return w.length === 2 && w.every((x) => x.length > 2 && JA.test(x)); };
  const isKo = (n) => { const w = words(plain(n)); return w.length === 2 && (KO_FAMILY.test(w[0]) || KO_FAMILY.test(w[1])) && w.some((x) => x.includes('-')); };
  const share = (a, f) => (a.length ? a.filter(f).length / a.length : 0);

  // Anime credited with its English voice cast, or with one-word names.
  const ANIME = new Set(phr('Cowboy Bebop|Death Note|Attack on Titan|Dragon Ball Z|Dragon Ball|Naruto|One Piece|Bleach|Akira|Paprika|Perfect Blue|Ghost in the Shell|Neon Genesis Evangelion|Castlevania|Berserk|Monster|Trigun|Hellsing Ultimate|Pokemon|Sailor Moon|Steins;Gate|Redline|Ninja Scroll|Wolf Children|Weathering with You|Suzume|Belle|Summer Wars|Tokyo Godfathers|Millennium Actress|A Silent Voice: The Movie|Your Name.|Solo Leveling|Chainsaw Man|Jujutsu Kaisen|Spy x Family|Mob Psycho 100|One Punch Man|My Hero Academia|Hunter X Hunter|Demon Slayer: Kimetsu no Yaiba|Fullmetal Alchemist: Brotherhood|Dandadan|Vinland Saga|Code Geass|Haikyuu!!|Samurai Champloo|The Girl Who Leapt Through Time|Cyberpunk: Edgerunners').map((x) => noThe(norm(x))));

  const profiles = new WeakMap();
  function profile(m) {
    let p = profiles.get(m);
    if (p) return p;
    const key = noThe(norm(m.name)), cast = m.cast || [], dir = m.director || [], people = [...dir, ...cast];
    const g = new Set((m.genres || []).flatMap((x) => GENRE_ALIAS[x] || [x]));
    const years = String(m.releaseInfo || '').match(/\d{4}/g) || [];
    // Names come out of the text first: Rob Minkoff is no robbery and Mike Judge no judge.
    let blurb = plain(m.description).replace(/\s+/g, ' ');
    people.forEach((n) => { if (n) blurb = blurb.split(plain(n)).join(' '); });
    const text = ` ${plain(m.name)} . ${blurb} `;
    p = { m, key, g, text, year: +years[0] || 0, rating: +m.imdbRating || 0, people: people.map(norm), dir: dir.map(norm), str: {} };
    p.anime = g.has('Anime') || (!/^(luca|turning red|x men 97)$/.test(key) && g.has('Animation') && (share(people, isJa) >= .4 || dir.some(isJa) || ANIME.has(key) || /\bmanga\b|\banime\b|\bshinobi\b|\bhokage\b/.test(text)));
    p.japanese = p.anime || share(people, isJa) >= .5;
    p.korean = cast.filter(isKo).length >= 2;
    p.words = new Set(words(norm(text)).filter((w) => w.length > 2 && !COMMON.has(w)).map(stem));
    profiles.set(m, p);
    return p;
  }

  // The pool can arrive without ratings (see CONTRACT, "Where the data comes from"). Titles that keep
  // turning up in the lists above are then the best sign of a safe choice. 0 to 1.
  const CANON = new Set(phr('The Shawshank Redemption|The Godfather|The Godfather Part II|The Dark Knight|12 Angry Men|Schindler\'s List|The Lord of the Rings: The Return of the King|The Lord of the Rings: The Fellowship of the Ring|Pulp Fiction|Forrest Gump|Fight Club|Inception|The Matrix|Goodfellas|Se7en|Seven|Interstellar|The Silence of the Lambs|Saving Private Ryan|Spirited Away|Parasite|Back to the Future|Psycho|Casablanca|Alien|Gladiator|The Prestige|WALL-E|WALL\u00b7E|Toy Story|Jaws|Jurassic Park|Raiders of the Lost Ark|Star Wars: Episode IV - A New Hope|Star Wars: Episode V - The Empire Strikes Back|Breaking Bad|Better Call Saul|The Wire|The Sopranos|Chernobyl|Band of Brothers|Game of Thrones|Succession|The Office|Friends|Seinfeld|Severance|True Detective|Stranger Things|Arcane|Fargo|Mad Men|Attack on Titan|Fullmetal Alchemist: Brotherhood|Cowboy Bebop|Death Note|Planet Earth II|The Bear|Die Hard|The Good, the Bad and the Ugly|Mad Max: Fury Road|Heat|Your Name.').map((x) => noThe(norm(x))));
  function known(p) {
    if (p.known === undefined) p.known = Math.min(.5, C.filter((c) => c.on.has(p.key)).length * .125) + (CANON.has(p.key) ? .5 : 0);
    return p.known;
  }

  // How well one title fits one concept, 0 to 1. `ask` = genres the prompt named: those never count against a mood.
  function strength(p, c, ask) {
    const id = c.id + (ask && ask.size && c.k === 'm' ? `|${[...ask]}` : '');
    if (id in p.str) return p.str[id];
    let s = 0;
    const has = (x) => p.g.has(x), hits = c.re ? (p.text.match(c.re) || []).length : 0;
    if (c.anime) s = p.anime ? 1 : 0;
    else if (c.toon) s = p.g.has('Animation') && !p.anime && ADULT_TOON.has(p.key) ? 1 : 0;
    else if (c.k === 'a') {
      const harsh = ['Horror', 'Crime', 'War', 'Thriller'].some(has) || ADULT_TOON.has(p.key);
      // Most anime is not for small children, so only the gentle ones listed above count.
      if (!harsh && !(p.anime && !byId.ghibli.on.has(p.key) && !byId.cozy.on.has(p.key) && !byId.nostalgic.on.has(p.key))) {
        if (has('Family')) s = has('Animation') || c.id === 'family' ? 1 : .8;
        else if (has('Animation') && !p.anime && (has('Adventure') || has('Comedy')) && !has('Drama')) s = .8;
        else if (c.id === 'family' && FAMILY_OK.has(p.key)) s = .6;
      }
    } else if (c.off.has(p.key)) s = 0;
    else if (c.on.has(p.key)) s = 1;
    else if ((c.korean && p.korean) || (c.japanese && p.japanese)) s = 1;
    else if (c.all && c.all.every(has) && (!c.any || c.any.some(has) || hits)) s = 1;
    else if (c.need && c.need.some(has)) s = 1;
    else if (c.k === 'm') {
      s = Math.min(.5, hits * (c.reW || .2));
      for (const x in c.g) if (has(x) && !(c.g[x] < 0 && ask && ask.has(x))) s += c.g[x];
      if (c.series && p.m.type === 'series') s += c.series;
    } else if (hits) s = Math.min(1, (c.reW || (c.k === 'g' ? .6 : .75)) + (hits - 1) * .15);
    return (p.str[id] = Math.max(0, Math.min(c.k === 'm' && !c.on.has(p.key) && !c.need ? .85 : 1, s)));
  }
  const FITS = .5;

  // ---- Reading the prompt ----
  const ART = /^(the|a|an)$/;
  const NEG = new Set(['not', 'no', 'non', 'without', 'never', 'less', 'isnt', 'arent', 'dont', 'doesnt', 'wont', 'avoid', 'except', 'minus', 'nothing', 'hate', 'skip', 'exclude', 'excluding', 'aint', 'zero', 'cant', 'nor']);
  const NEG_LIST = new Set(['no', 'without', 'nothing', 'avoid', 'except', 'minus', 'hate', 'exclude', 'excluding', 'non', 'nor', 'skip', 'zero']);
  const STOPS = new Set([',', 'but', 'just', 'only', 'instead', 'please', 'rather', 'preferably', 'maybe', 'though', 'yet', 'still', 'with', 'more', 'something', 'want', 'i']);
  const DECADES = { twenties: 1920, thirties: 1930, forties: 1940, fifties: 1950, sixties: 1960, seventies: 1970, eighties: 1980, nineties: 1990, noughties: 2000, aughts: 2000 };
  const NAMEISH = new Set(['king', 'stone', 'black', 'white', 'brown', 'green', 'young', 'rock', 'bell', 'grant', 'chase', 'hunter', 'winter', 'waters', 'power', 'wise', 'best', 'long', 'small', 'rivers', 'wood', 'woods', 'field', 'day', 'knight', 'pitt', 'cage', 'hardy', 'fox', 'bean', 'carpenter', 'cruise', 'church', 'bay', 'lane', 'moon', 'sun', 'law', 'dance', 'story', 'holiday', 'price', 'rush', 'page', 'reason', 'pace', 'english', 'french', 'paris', 'london', 'washington', 'lincoln', 'lord', 'wall', 'hill', 'west', 'north', 'wolf', 'swan', 'bond', 'love', 'hope', 'rose', 'house', 'banks', 'fields', 'gold', 'silver', 'cook', 'baker', 'fisher', 'mann', 'friend', 'child', 'driver', 'fire', 'storm', 'frost', 'snow']);

  function readPrompt(raw, P) {
    const maxYear = P.reduce((a, p) => Math.max(a, p.year), 2000);
    const q = { refs: [], notRefs: [], refNames: [], pin: null, people: [], notPeople: [], ranges: [], notRanges: [], min: 0, best: false, types: new Set(), yes: [], no: [], keys: [], exact: [], said: [], era: '', tail: '', or: false };
    let s = plain(raw).slice(0, 600)
      .replace(/\b(mr|mrs|ms|dr|st|vs|jr|vol)\./g, '$1').replace(/(\d)\s*\/\s*(10|5)\b/g, '$1 of $2')
      .replace(/(\d{4})\s*[-–—]\s*(\d{2,4})\b/g, '$1 to $2').replace(/(\d)\s*\+/g, '$1 plus ')
      .replace(/[,;!?()\n"“”]|\.(?!\d)|\s[-–—]+\s/g, ' , ').replace(/(?<!\d)\./g, ' ').replace(/[^a-z0-9., ]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!s) return q;

    // Things that carry no wish, or would read as a negation when they are not one.
    s = ` ${s} `
      .replace(/ (?:with |without |no |not |and |in )*(?:english )?(?:subtitles?|subtitled|subs|dubs?|dubbed|dubbing|ads|adverts|commercials|spoilers)(?= )/g, ' ')
      .replace(/ (?:no idea|not sure|dont know|no clue|why not|dont mind|doesnt matter|dont care|no matter|if possible|no preference|not only|not just)(?= )/g, ' ')
      .replace(/ (?:cant|couldnt|cannot|dont) stop (?=laugh|cry|watch)/g, ' ')
      .replace(/ (?:cant|cannot|couldnt) (?=sleep |fall asleep )/g, ' ')
      .replace(/ (?:its |thats |is )?(?:under|over|about|around|less than|more than|max|at most|shorter than|longer than|only|a)? ?\d+(?:\.\d+)? ?(?:h|hr|hrs|hours?|m|min|mins|minutes?|seasons?|episodes?|eps|parts?)(?: or less| max| long)?(?= )/g, ' ')
      .replace(/ (?:not too|too|not very|not) long(?= )/g, ' ').replace(/ (?:pg 13|pg13|rated r|r rated)(?= )/g, ' ')
      .replace(/ show (?=me |us |my )/g, ' ')
      .replace(/ (\d{1,2}) ?(?:year|yr)s? olds?(?= )/g, (_, n) => (+n <= 12 ? ' kids ' : +n < 18 ? ' family ' : ' '));

    let t = words(s);
    const take = (i, n) => { for (let j = i; j < i + n; j++) t[j] = '~'; };
    const negated = (i) => {
      for (let j = i - 1, steps = 0; j >= 0 && steps < 7; j--, steps++) {
        if (NEG.has(t[j])) return t[j - 1] === 'not' && t[j] === 'without' ? 0 : j + 1;
        if (STOPS.has(t[j]) && !(t[j] === 'with' && NEG.has(t[j - 1]))) return false;
        if (t[j] === 'and' || t[j] === 'or') { let k = j - 1; while (k >= 0 && !STOPS.has(t[k]) && !NEG.has(t[k])) k--; if (t[j] === 'and' && !(k >= 0 && NEG_LIST.has(t[k]))) return false; }
      }
      return false;
    };

    // -- "like <Title>", "<Title> vibes", or a title typed on its own --
    const titles = new Map();
    P.forEach((p) => { if (!titles.has(p.key)) titles.set(p.key, []); titles.get(p.key).push(p); });
    const bases = new Map(); // "Star Wars" for "Star Wars: Episode IV", "Harry Potter" for the lot
    P.forEach((p) => { const b = noThe(norm(String(p.m.name).split(/: | - /)[0])); if (b !== p.key && b.length > 3) { if (!bases.has(b)) bases.set(b, []); bases.get(b).push(p); } });
    const rawHas = (w) => new RegExp(`\\b${cap(w)}\\b`).test(raw);
    const titleAt = (i, loose) => { // longest title starting at token i -> { n, ps }
      const skip = ART.test(t[i] || '') && t[i + 1] ? 1 : 0;
      const span = []; for (let j = i + skip; j < t.length && t[j] !== '~' && span.length < 12; j++) { if (t[j] === ',' && !loose) break; span.push(t[j]); }
      const joined = (n) => span.slice(0, n).filter((x) => x !== ',').join(' ');
      for (let n = span.length; n > 0; n--) { const ps = span[n - 1] !== ',' && titles.get(joined(n)); if (ps) return { n: n + skip, ps, next: t[i + skip + n] }; }
      if (!loose) return null;
      const upto = span.indexOf(',') < 0 ? span.length : span.indexOf(',');
      for (let n = upto; n > 0; n--) { const k = joined(n); const ps = bases.get(k); if (ps) return { n: n + skip, ps, next: t[i + skip + n] }; }
      for (let n = upto; n > 1; n--) { const k = `${joined(n)} `; const ps = P.filter((p) => p.key.startsWith(k)); if (ps.length && k.length > 8) return { n: n + skip, ps, next: t[i + skip + n] }; }
      for (let n = Math.min(upto, 7); n > 0; n--) {
        const k = joined(n); if (k.length < 5 || (n === 1 && (LEX.has(stem(k)) || COMMON.has(k)))) continue;
        const max = k.length > 9 ? 2 : 1; let best = null, bd = max + 1;
        for (const key of titles.keys()) { const d = distance(k, key, max); if (d < bd) { bd = d; best = key; } }
        if (!best) for (const key of bases.keys()) { const d = distance(k, key, max); if (d < bd) { bd = d; best = key; } }
        if (best) return { n: n + skip, ps: titles.get(best) || bases.get(best), next: t[i + skip + n] };
      }
      return null;
    };
    const addRef = (hit, neg) => {
      if (!neg && hit.ps.length > 3) hit.ps = hit.ps.slice().sort((a, b) => known(b) - known(a) || a.year - b.year || (a.key < b.key ? -1 : 1)).slice(0, 3);
      hit.ps.forEach((p) => { const to = neg ? q.notRefs : q.refs; if (!to.includes(p)) to.push(p); });
      const one = hit.ps.length === 1 || hit.ps.every((p) => p.key === hit.ps[0].key);
      const name = one ? hit.ps[0].m.name : String(hit.ps[0].m.name).split(/: | - | and the /)[0];
      if (!neg) q.refNames.push(name);
      q.said.push(neg ? `Not ${name}` : `Similar to ${name}`);
    };
    const whole = t.filter((x) => x !== ','), wholeKey = noThe(whole.join(' '));
    const exact = titles.get(wholeKey) || (LEX.has(whole.map(stem).join(' ')) ? null : bases.get(wholeKey));
    if (exact) { addRef({ ps: exact }); q.pin = new Set(exact); return q; }
    for (let i = 0; i < t.length; i++) {
      const two = `${t[i - 1] || ''} ${t[i]}`, trig = t[i] === 'like' || two === 'similar to' || two === 'fan of' || two === 'fans of' || two === 'vein of' || two === 'style of' || two === 'spirit of' || (/^(vibe|vibes|feel|mood|energy)$/.test(t[i - 1] || '') && /^(as|of)$/.test(t[i])) || /^(liked|loved|enjoyed)$/.test(t[i]) || (t[i] === 'love' && t[i - 1] === 'i');
      if (!trig) continue;
      let j = i + 1;
      while (/^(the|a)$/.test(t[j]) && /^(movie|film|show|series)$/.test(t[j + 1] || '')) j += 2;
      if (/^(movie|film|show|series)$/.test(t[j]) && t[j + 1]) j++;
      for (let guard = 0; guard < 4; guard++) {
        const hit = titleAt(j, true);
        if (!hit) break;
        const w = t[j + hit.n - 1];
        const plainWord = hit.ps[0].key.indexOf(' ') < 0 && (LEX.has(stem(w)) || COMMON.has(w) || w.length < 4);
        if (plainWord && hit.next && !/^(,|and|or|but|with|from|in|vibes?|movies?|shows?|~)$/.test(hit.next)) break;
        if (/^(it|her|us|you|me|up|this|that|him)$/.test(w) && hit.n === 1 && !rawHas(w)) break;
        const neg = guard === 0 ? negated(i) || t[i - 1] === 'nothing' : false;
        addRef(hit, neg);
        const from = guard === 0 ? i : j; const to = j + hit.n; take(from, to - from);
        j = to; while (t[j] === ',') j++;
        if (!/^(and|or|meets|plus)$/.test(t[j] || '') && t[to] !== ',') break;
        if (/^(and|or|meets|plus)$/.test(t[j])) j++;
        if (!t[j]) break;
        const again = titleAt(j, false); if (!again || (LEX.has(again.ps[0].key.split(' ').map(stem).join(' ')) && again.n === 1)) break;
      }
    }
    t.forEach((w, j) => {
      if (!/^(vibes?|esque|energy|style)$/.test(w)) return;
      for (let i = Math.max(0, j - 7); i < j; i++) {
        if (t[i] === '~' || t[i] === ',' || (ART.test(t[i]) && i + 1 === j)) continue;
        const hit = titleAt(i, true), key = hit && hit.ps[0].key;
        if (hit && i + hit.n === j && key.length > 3 && !(hit.n === 1 && LEX.has(stem(t[i])))) { addRef(hit, negated(i)); take(i, hit.n + 1); return; }
      }
    });
    // A clear multi-word title without "like", or any title followed by "vibes".
    for (let i = 0; i < t.length; i++) {
      if (t[i] === '~' || t[i] === ',') continue;
      const hit = titleAt(i, false); if (!hit) continue;
      const key = hit.ps[0].key, inLex = LEX.has(key.split(' ').map(stem).join(' '));
      const vibe = /^(vibes?|esque|style|type|energy|meets)$/.test(hit.next || '');
      if ((vibe && !(inLex && hit.n === 1) && key.length > 3) || (!inLex && key.split(' ').length > 1 && key.length > 8)) { addRef(hit, negated(i)); take(i, hit.n + (vibe ? 1 : 0)); }
    }

    // -- People --
    const names = new Map(), last = new Map(); // norm full name -> {name, n, dir}
    P.forEach((p) => [...(p.m.director || []).map((x) => [x, 1]), ...(p.m.cast || []).map((x) => [x, 0])].forEach(([n, d]) => {
      const k = norm(n); if (k.indexOf(' ') < 0) return;
      const e = names.get(k) || { k, name: n, n: 0 }; e.n += d ? 2 : 1; names.set(k, e);
    }));
    names.forEach((e) => { const l = e.k.split(' ').pop(); if (!last.has(l) || last.get(l).n < e.n) last.set(l, e); });
    const addPerson = (e, i, n) => { const neg = negated(i); (neg ? q.notPeople : q.people).push(e.k); q.said.push(neg ? `Without ${e.name}` : `With ${e.name}`); if (!neg) (q.who = q.who || []).push(e.name); take(i, n); };
    for (let n = 4; n > 1; n--) for (let i = 0; i + n <= t.length; i++) { const e = names.get(t.slice(i, i + n).join(' ')); if (e) addPerson(e, i, n); }
    for (let i = 0; i + 2 <= t.length; i++) {
      const [a, b] = [t[i], t[i + 1]]; const k = `${a} ${b}`;
      if (k.length < 9 || a === ',' || b === ',' || /~|\d/.test(k) || LEX.has(stem(a)) || LEX.has(stem(b)) || COMMON.has(a) || COMMON.has(b)) continue;
      for (const e of names.values()) if (e.k[0] === k[0] && distance(k, e.k, 2) <= 2) { addPerson(e, i, 2); break; }
    }
    for (let i = 0; i < t.length; i++) {
      const w = t[i], cue = /^(by|starring|with|from|director|directed|actor|actress|featuring)$/.test(t[i - 1] || '');
      if (w.length < 4 || /\d/.test(w) || (COMMON.has(w) && !cue)) continue;
      const e = last.get(w), clash = LEX.has(stem(w)) || NAMEISH.has(w) || COMMON.has(w);
      if (e && (clash ? cue && rawHas(w) : e.n >= 2 || cue)) { addPerson(e, i, 1); continue; }
      if (!e && w.length > 6 && !clash && !VOCAB.has(stem(w))) for (const [l, x] of last) if (x.n >= 3 && l[0] === w[0] && l.length > 6 && distance(w, l, 1) <= 1) { addPerson(x, i, 1); break; }
    }

    // -- Years. Worked on the text, because the phrases are long and full of numbers --
    s = ` ${t.join(' ')} `;
    const isNeg = (at) => /(?: not| no| nothing| without| avoid| never)(?: from| too| so| the| that| any| in| made| anything| very| really)* $/.test(`${s.slice(0, at)} `);
    const range = (re, f) => { s = s.replace(re, (...a) => { const at = a[a.length - 2]; const r = f(a, isNeg(at)); if (!r) return a[0]; const [lo, hi, label, kind] = r; const neg = isNeg(at) && kind !== 'done'; (neg ? q.notRanges : q.ranges).push([lo, hi]); q.said.push(neg ? `Not ${label}` : cap(label)); if (!neg) { if (kind === 'tail') q.tail = label; else if (kind !== 'done') q.era = q.era && q.era !== label ? `${q.era} and ${label}` : label; } return ' ~ '; }); };
    const Y = '((?:19|20)\\d\\d)';
    range(new RegExp(` (?:between |from )?${Y} (?:and|to|through|until) ${Y}(?= )`, 'g'), (a) => [Math.min(+a[1], +a[2]), Math.max(+a[1], +a[2]), `from ${a[1]} to ${a[2]}`, 'tail']);
    s = s.replace(/ (twenties|thirties|forties|fifties|sixties|seventies|eighties|nineties|noughties|aughts)(?= )/g, (_, d) => ` ${DECADES[d]}s`);
    const dec = (d) => (d.length === 4 ? +d : +d < 30 ? 2000 + +d : 1900 + +d);
    const dl = (y) => (y >= 2000 ? `${y}s` : `${y % 100}s`);
    s = s.replace(/ set in (?:the )?(?:early |mid |late )?((?:19|20)?\d0)s(?= )/g, (_, d) => { const y = dec(d); q.keys.push({ say: `Set in the ${dl(y)}`, tag: `the ${dl(y)}`, re: new RegExp(`\\b${Math.floor(y / 10)}\\ds?\\b`) }); return ' ~ '; });
    range(/ (?:before|pre|until|older than|earlier than|up to) (?:the )?((?:19|20)?\d0)s(?= )/g, (a) => [0, dec(a[1]) - 1, `before the ${dl(dec(a[1]))}`, 'tail']);
    range(/ (?:since|after|post|newer than|later than) (?:the )?((?:19|20)?\d0)s(?= )/g, (a) => { const y = dec(a[1]) + (/since/.test(a[0]) ? 0 : 10); return [y, 9999, `since ${y}`, 'tail']; });
    range(/ (?:the )?(early|mid|late)? ?(?:the )?((?:19|20)?\d0)s?(?= )/g, (a) => {
      if (!/s$/.test(a[0]) || a[2].length === 3) return null;
      const y = dec(a[2]), e = a[1]; return [y + (e === 'late' ? 5 : e === 'mid' ? 3 : 0), y + (e === 'early' ? 4 : e === 'mid' ? 6 : 9), `${e ? `${e} ` : ''}${dl(y)}`];
    });
    range(new RegExp(` (?:made |released |from )?(?:before|pre|until|older than|earlier than|up to|prior to) ${Y}(?= )`, 'g'), (a) => [0, +a[1] - (/until|up to/.test(a[0]) ? 0 : 1), `before ${+a[1] + (/until|up to/.test(a[0]) ? 1 : 0)}`, 'tail']);
    range(new RegExp(` (?:made |released |from )?(since|after|post|newer than|later than|starting) ${Y}(?: onwards?| on)?(?= )`, 'g'), (a) => { const y = +a[2] + (/^(since|starting)$/.test(a[1]) ? 0 : 1); return [y, 9999, `since ${y}`, 'tail']; });
    range(new RegExp(` (?:from )?${Y} (?:onwards?|or (?:newer|later)|and (?:newer|later|up)|plus)(?= )`, 'g'), (a) => [+a[1], 9999, `since ${a[1]}`, 'tail']);
    range(new RegExp(` (?:(?:made |released )?(?:in|from) )?${Y}(?= )`, 'g'), (a) => [+a[1], +a[1], `from ${a[1]}`, 'tail']);
    range(/ (?:from |in )?(?:the )?(?:last|past) (\d+|few|couple of|two|three|five|ten)? ?(years?|decade)(?= )/g, (a) => { const n = /decade/.test(a[2]) ? 10 : { few: 4, two: 2, 'couple of': 2, three: 3, five: 5, ten: 10 }[a[1]] || +a[1] || 1; return [maxYear - n, 9999, `since ${maxYear - n}`, 'tail']; });
    range(/ modern classics?(?= )/g, () => { q.min = Math.max(q.min, 7.8); return [2000, 9999, 'modern classic']; });
    range(/ (?:brand )?(?:newest|newer|new|recent|recently released|latest|this year|current|just came out|came out recently)(?= (?!york|zealand|orleans|jersey|england|start|life|parents?|family|mexico))/g, (a, neg) => (neg ? [0, maxYear - 4, `before ${maxYear - 3}`, 'done'] : [maxYear - 3, 9999, 'recent']));
    range(/ (?:modern|contemporary)(?= )/g, () => [2010, 9999, 'modern']);
    range(/ (?:(?:old|classic) hollywood(?: classics?| movies| films)?|old|older|old school|oldies|oldie|classic|classics|vintage|golden age|black and white|ancient)(?= (?!west|man|men|lady|friends?|couple|greece|rome|people|enough))/g, (a, neg) => (neg ? [2000, 9999, 'since 2000', 'done'] : /black and white|golden|hollywood/.test(a[0]) ? [0, 1965, 'golden age'] : [0, /classic/.test(a[0]) ? 1994 : 1989, 'classic']));

    // -- Ratings --
    const N = '(\\d(?:\\.\\d)?|10)';
    const atLeast = (n) => { if (n > 0 && n < 10) { q.min = Math.max(q.min, n); return ' ~ '; } return null; };
    [new RegExp(` (?:with )?(?:an? )?(?:imdb )?(?:rating |ratings |score |scores |rated |scored )?(?:of |is |are )?(?:above|over|at least|minimum|min|more than|higher than|better than|greater than) (?:an? )?(?:imdb )?(?:rating |score )?(?:of )?${N}(?: of 10| stars?| on imdb| rating| plus)?(?= )`, 'g'),
      new RegExp(` (?:imdb |rated |rating |score )?${N}(?: of 10| stars?)? (?:plus|or (?:higher|better|above|more)|and (?:up|above|higher|over))(?: on imdb| rating| imdb| rated)?(?= )`, 'g'),
      new RegExp(` (?:rated|imdb|rating of|score of) ${N}(?: of 10)?(?= )`, 'g')]
      .forEach((re) => { s = s.replace(re, (m0, n) => atLeast(+n) || m0); });
    s = s.replace(/ (?:highly rated|high rated|highly rating|high rating|high ratings|highest rated|top rated|best rated|well rated|well reviewed|great reviews|good reviews|critically acclaimed|acclaimed|masterpieces?|award winning|award winners?|oscar winning|oscar winners?|oscars?|must see|must watch|all time greats?)(?= )/g, () => { if (!q.min) q.min = 8; return ' ~ '; });
    if (q.min) q.said.push(`Rated ${q.min} or higher`);
    s = s.replace(/(?<! feel| feels) (?:the )?(?:best|greatest|top \d+|top|great|good|excellent|amazing|surprise me|anything good|quality)(?= (?!guy|friend|gun|time|cry|vs))/g, (m0, at) => { if (!/ (?:not|no|so bad its)$/.test(s.slice(0, at))) q.best = true; return ' ~ '; });

    // -- Spelling, then concepts, longest phrase first --
    t = words(s);
    const fixed = t.map((w) => {
      if (w.length < 5 || /[\d~,]/.test(w) || VOCAB.has(stem(w)) || LEX.has(stem(w)) || COMMON.has(w) || COMMON.has(stem(w))) return w;
      const max = w.length > 7 ? 2 : 1; let best = null, bd = max + 1;
      for (const [k, v] of VOCAB) if (v[0] === w[0]) { if (w.length < 6 && w.length === v.length && [...w].sort().join('') !== [...v].sort().join('')) continue; const d = Math.min(distance(w, v, max), distance(stem(w), k, max) + (k.length < 6 ? 1 : 0)); if (d < bd && d < v.length / 3) { bd = d; best = v; } }
      return best || w;
    });
    const typeWord = (w) => (/^(movies?|films?|flicks?|cinema)$/.test(w) ? 'movie' : /^(shows?|series|tv|miniseries|sitcoms?|binge|bingeable|bingeworthy|seasons?|episodes?)$/.test(w) ? 'series' : '');
    fixed.forEach((w, i) => { const k = typeWord(w); if (k && !/^noir$/.test(fixed[i + 1] || '')) { if (/ (?:not|no)(?: an?| any| tv)* $/.test(` ${fixed.slice(0, i).join(' ')} `)) q.types.add(k === 'movie' ? 'series' : 'movie'); else q.types.add(k); } });
    const found = [], t0 = fixed.slice();
    for (let n = LONGEST; n > 0; n--) for (let i = 0; i + n <= fixed.length; i++) {
      const c = LEX.get(fixed.slice(i, i + n).map(stem).join(' '));
      if (!c || fixed.slice(i, i + n).includes('~')) continue;
      if (n === 1 && c.id === 'romance' && (fixed[i] === 'love' ? /^(i|id|would|we|really|to|they|kids|who|always|just|absolutely)$/.test(fixed[i - 1] || '') : /^love[sd]$/.test(fixed[i]))) continue;
      if (n === 1 && fixed[i] === 'think' && !/^(me|you|us)$/.test(fixed[i - 1] || '')) continue;
      if (n === 1 && fixed[i] === 'real' && /^(for|a)$/.test(fixed[i - 1] || '')) continue;
      if (n === 1 && fixed[i] === 'family' && /^(about|a|her|his)$/.test(fixed[i - 1] || '') && fixed[i - 2] !== 'for' && fixed[i + 1] !== 'of') { found.push({ c: byId.familydrama, i, neg: negated(i) }); t[i] = fixed[i] = '~'; continue; }
      if (n === 1 && c.id === 'videogames' && fixed[i] === 'game' && !/^(a|the|about|deadly)$/.test(fixed[i - 1] || '')) continue;
      found.push({ c, i, neg: negated(i) }); if (n === 1 && fixed[i].length > 2 && (c.k === 't' || c.id === 'sport') && stem(fixed[i]) !== stem(c.w[0]) && !['space', 'spy'].includes(c.id)) q.exact.push(stem(fixed[i])); for (let j = i; j < i + n; j++) { fixed[j] = '~'; t[j] = t[j] === ',' ? ',' : '~'; }
    }
    found.sort((a, b) => a.i - b.i);
    // "less violent crime shows" turns down the violence, not the crime.
    for (let k = 1; k < found.length; k++) {
      const [a, b] = [found[k - 1], found[k]], ws = words(s);
      if (a.neg && b.neg === a.neg && !NEG_LIST.has(ws[b.neg - 1]) && !/ (?:or|and|nor|,) /.test(` ${ws.slice(a.i, b.i).join(' ')} `)) b.neg = 0;
    }
    const seen = new Set();
    found.forEach(({ c, neg }) => {
      if (seen.has(c.id)) return; seen.add(c.id);
      (neg ? q.no : q.yes).push(c);
      const say = { creepy: 'scary', gory: 'gory', sad: 'sad', tense: 'intense', kids: 'made for kids', family: 'made for families', background: 'too light' }[c.id];
      q.said.push(neg ? (say ? `Nothing ${say}` : `No ${c.k === 'm' ? `${c.adj} picks` : /^(Korean|French|British|Japanese|New|LGBTQ|Christmas|Marvel|DC|Studio|Disney)/.test(c.say) ? c.say : c.say.toLowerCase()}`) : c.say);
    });
    // "funny horror" and friends: a mood that only repeats a named genre is noise.
    const ids = new Set(q.yes.map((c) => c.id));
    if (ids.has('kids')) q.yes = q.yes.filter((c) => c.id !== 'family');
    if (ids.has('romcom')) q.yes = q.yes.filter((c) => !['comedy', 'romance', 'funny'].includes(c.id));
    if (ids.has('comedy') || ids.has('dark comedy')) q.yes = q.yes.filter((c) => c.id !== 'funny');
    if (ids.has('horror')) q.yes = q.yes.filter((c) => c.id !== 'creepy');
    if (ids.has('detective') && ids.has('serialkiller') === false && ids.has('mystery')) q.yes = q.yes.filter((c) => c.id !== 'mystery');
    q.said = [...new Set(q.said)].filter((x) => !(x === 'Funny' && !q.yes.includes(byId.funny)) && !(x === 'For the whole family' && ids.has('kids')));
    const plurals = t0.join(' ').match(/\b[a-z]+s and (?:[a-z]+ )?[a-z]+s\b/) && q.yes.length > 1 && q.yes.every((c) => c.k === 'g');
    q.or = !!plurals || fixed.some((w, i) => w === 'or' && !negated(i));

    // -- Leftover words that name a rare subject: "movies about chess", "tornadoes" --
    const nothing = !q.yes.length && !q.refs.length && !q.people.length;
    fixed.forEach((w, i) => {
      if (w.length < 4 || /[\d~,]/.test(w) || COMMON.has(w) || typeWord(w) || q.keys.length > 2 || negated(i)) return;
      if (!nothing && !/ (?:about|involving|featuring|set in|set on|set at)(?: [a-z]+){0,2} $/.test(` ${fixed.slice(0, i).join(' ')} `)) return;
      const k = stem(w), n = P.filter((p) => p.words.has(k)).length;
      if (n && n <= Math.max(3, P.length * .08)) { q.keys.push({ say: cap(w), tag: w, word: k }); }
    });
    q.keys.forEach((k) => q.said.push(k.say));
    q.lost = fixed.some((w) => w.length > 2 && !/[\d~,]/.test(w) && !COMMON.has(w) && !COMMON.has(stem(w)) && !typeWord(w) && !NEG.has(w));
    return q;
  }

  // ---- "Like this title" ----
  function similar(p, r, rarity) {
    if (p === r) return 0;
    let both = 0, all = 0;
    new Set([...p.g, ...r.g]).forEach((g) => { const w = rarity[g] || 1; all += w; if (p.g.has(g) && r.g.has(g)) both += w; });
    let s = all ? .42 * (both / all) : 0;
    if (p.dir.some((d) => r.dir.includes(d))) s += .3;
    s += Math.min(.2, .08 * p.people.filter((x) => r.people.includes(x)).length);
    let shared = 0; C.forEach((c) => { if (c.k !== 'g' && c.k !== 'a') { const a = strength(p, c), b = strength(r, c); if (a >= FITS && b >= FITS) shared += (c.k === 't' ? .15 : .1) * Math.min(a, b); } });
    s += Math.min(.5, shared);
    let w = 0; p.words.forEach((x) => { if (r.words.has(x)) w++; }); s += Math.min(.08, w * .02);
    const base = (k) => k.split(' ').slice(0, 2).join(' ');
    if (r.key.length > 5 && (base(p.key) === base(r.key) && base(p.key).length > 5)) s += .3;
    if (p.anime !== r.anime) s -= .2;
    if (p.g.has('Animation') !== r.g.has('Animation')) s -= .12;
    if (p.g.has('Family') !== r.g.has('Family')) s -= .06;
    if (p.m.type === r.m.type) s += .06;
    return Math.max(0, s);
  }

  // ---- The public call ----
  function match(text, pool, opts) {
    const o = { type: 'any', limit: 20, ...opts }, ids = new Set();
    const P = (pool || []).filter((m) => m && m.id && !ids.has(m.id) && ids.add(m.id)).map(profile);
    const none = { name: 'Mood picks', items: [], understood: [] };
    const q = readPrompt(text, P);
    const rated = P.filter((p) => p.rating).length > P.length * .3;
    if (q.min && !rated) { q.min = 0; q.best = true; q.said = q.said.filter((x) => !/^Rated /.test(x)); q.said.push('No ratings here yet, so well known titles come first'); }
    else if (q.best && !q.min) q.said.push(rated ? 'Best rated first' : 'Well known first');
    const type = o.type === 'movie' || o.type === 'series' ? o.type : q.types.size === 1 && !o.anyType ? [...q.types][0] : 'any';
    if (q.types.size === 1 && type === [...q.types][0]) q.said.push(type === 'movie' ? 'Movies' : 'Series');
    const anything = q.yes.length || q.no.length || q.keys.length || q.refs.length || q.notRefs.length || q.people.length || q.notPeople.length || q.ranges.length || q.notRanges.length || q.min;
    if (!q.said.length || (!anything && q.lost)) return none;

    q.rated = rated;
    const wants = [...q.yes, ...q.keys.map((k) => ({ ...k, k: 'k' }))];
    const ask = new Set(q.yes.filter((c) => c.k === 'g').flatMap((c) => [...(c.need || []), ...(c.all || [])]));
    if (q.yes.some((c) => c.id === 'funny')) ask.add('Comedy');
    const fit = (p, c) => (c.k === 'k' ? (c.re ? c.re.test(p.text) : p.words.has(c.word)) ? 1 : 0 : strength(p, c, ask));
    const rarity = {}; P.forEach((p) => p.g.forEach((g) => { rarity[g] = (rarity[g] || 0) + 1; }));
    for (const g in rarity) rarity[g] = Math.log(1 + P.length / rarity[g]);
    const inAny = (y, rs) => rs.some(([a, b]) => y >= a && y <= b);
    // Two limits that overlap mean both ("since 1990, before 2000"); separate ones mean either ("80s or 90s").
    const ranges = q.ranges.length === 2 && Math.max(q.ranges[0][0], q.ranges[1][0]) <= Math.min(q.ranges[0][1], q.ranges[1][1])
      ? [[Math.max(q.ranges[0][0], q.ranges[1][0]), Math.min(q.ranges[0][1], q.ranges[1][1])]] : q.ranges;

    const rows = [];
    for (const p of P) {
      if (type !== 'any' && p.m.type !== type) continue;
      if (ranges.length && !(p.year && inAny(p.year, ranges))) continue;
      if (q.notRanges.length && inAny(p.year, q.notRanges)) continue;
      if (q.min && !(p.rating >= q.min)) continue;
      if (q.people.length && !q.people.some((x) => p.people.includes(x))) continue;
      if (q.notPeople.some((x) => p.people.includes(x)) || q.notRefs.includes(p)) continue;
      if (q.refs.includes(p) && !q.pin) continue;
      if (q.no.some((c) => strength(p, c) >= FITS || (c.avoid || []).some((g) => p.g.has(g)))) continue;
      const fits = wants.map((c) => fit(p, c)), hit = fits.filter((x) => x >= FITS).length;
      let sim = 0, near = null;
      q.refs.forEach((r) => { const x = similar(p, r, rarity); if (x > sim) { sim = x; near = r; } });
      const pinned = !!(q.pin && q.pin.has(p));
      if (q.refs.length && !pinned && sim < .3) continue;
      if (wants.length && !hit) continue;
      const score = wants.reduce((a, c, i) => a + (fits[i] >= FITS ? fits[i] : fits[i] / 2) * (c.k === 't' || c.k === 'k' ? 3 : 2.4), 0)
        + sim * 8 + (q.exact.some((x) => p.words.has(x)) ? .9 : 0) + q.people.filter((x) => p.people.includes(x)).length * 1.5
        + (p.rating ? (p.rating - 7) * (q.best || q.min ? .9 : .35) : rated ? -.5 : 0) + known(p) * (rated ? .3 : q.best ? 2.5 : 1.2) + (pinned ? 100 : 0);
      rows.push({ p, fits, hit, score, near, pinned });
    }
    // "Movies about chess" when only a series fits: offer the series.
    if (!rows.length && type !== 'any' && type !== o.type && !o.anyType) return match(text, pool, { ...o, anyType: true });

    // Everything asked for first. If that is a short row, let moods go, then genres, but never the
    // subject or the audience; a short honest row beats one padded with things nobody asked for.
    let kept = rows; const solid = wants.map((c, i) => i).filter((i) => !wants[i].soft);
    if (solid.length > 1 && !q.or) {
      const all = (keep) => { const need = solid.filter((i) => keep(wants[i])); return need.length ? rows.filter((r) => need.every((i) => r.fits[i] >= FITS)) : []; };
      const subject = (c) => c.k === 't' || c.k === 'k' || c.k === 'a' || c.anime;
      kept = all(() => true);
      for (const keep of [(c) => c.k !== 'm', subject]) if (kept.length < 4) { const more = all(keep).filter((r) => !kept.includes(r)).sort((x, y) => y.score - x.score); more.forEach((r) => { r.score -= 40; }); kept = kept.concat(more.slice(0, 6 - kept.length)); }
      if (!kept.length) kept = rows.filter((r) => solid.filter((i) => r.fits[i] >= FITS).length >= solid.length / 2 && solid.every((i) => wants[i].k !== 'a' || r.fits[i] >= FITS)).slice().sort((x, y) => y.score - x.score).slice(0, 10);
    } else if (solid.length) kept = rows.filter((r) => solid.some((i) => r.fits[i] >= FITS));
    kept.sort((a, b) => b.score - a.score || b.p.rating - a.p.rating || (a.p.key < b.p.key ? -1 : a.p.key > b.p.key ? 1 : a.p.m.id < b.p.m.id ? -1 : 1));
    kept = kept.slice(0, Math.max(0, o.limit));
    // Name the row after what it holds: a wish that almost nothing met stays out of the title.
    const met = (c) => { const i = wants.indexOf(c); return kept.filter((r) => r.fits[i] >= FITS).length >= kept.length * .3; };
    return { name: rowName({ ...q, yes: q.yes.filter((c) => !kept.length || met(c)) }, type, kept), understood: q.said, items: kept.map((r) => ({ meta: r.p.m, why: why(r, q, wants) })) };
  }

  const SINGULAR = { 'Sci-Fi': 'sci-fi', 'Film-Noir': 'noir', 'Reality-TV': 'reality show', 'Game-Show': 'game show', Family: 'family story', Biography: 'biopic', Animation: 'animation', War: 'war story', History: 'history', Sport: 'sports story', Music: 'music', Action: 'action', Fantasy: 'fantasy', Horror: 'horror', Crime: 'crime story', 'Talk-Show': 'talk show' };
  const gname = (g) => SINGULAR[g] || g.toLowerCase();

  function why({ p, fits, near, pinned }, q, wants) {
    const rated = p.rating ? `, rated ${p.rating.toFixed(1).replace(/\.0$/, '')}` : '';
    if (pinned) return `The title you named${rated}`;
    const on = wants.filter((c, i) => fits[i] >= FITS), bits = [];
    const moods = on.filter((c) => c.k === 'm'), themes = on.filter((c) => c.k === 't' || c.k === 'k'), genres = on.filter((c) => c.k === 'g');
    const shared = near ? C.filter((c) => c.k === 't' && strength(p, c) >= .75 && strength(near, c) >= .75).slice(0, 2) : [];
    if (near) {
      const d = (p.m.director || []).find((x) => near.dir.includes(norm(x)));
      const act = (p.m.cast || []).find((x) => near.people.includes(norm(x)));
      const t = shared.map((c) => c.tag);
      const g = [...p.g].filter((x) => near.g.has(x)).slice(0, 2).map((x) => x.toLowerCase());
      bits.push(d ? `Also from ${d}` : t.length ? `Shares ${list(t)} with ${near.m.name}` : g.length ? `Shares ${list(g)} with ${near.m.name}` : act ? `Also with ${act}` : `Close to ${near.m.name}`);
    }
    if (q.people.length) {
      const who = [...new Set([...(p.m.director || []), ...(p.m.cast || [])])].filter((x) => q.people.includes(norm(x)));
      const all = who.every((x) => p.dir.includes(norm(x)));
      bits.push(`${all ? 'Directed by' : 'With'} ${list(who)}`);
    }
    const nat = themes.filter((c) => c.nat), subj = themes.filter((c) => !c.nat && !shared.includes(c)).slice(0, 2).map((c) => c.tag);
    if (on.some((c) => c.k === 'a')) bits.push(on.find((c) => c.k === 'a').tag);
    const own = [...p.g].filter((x) => x !== 'Short' && !(x === 'Animation' && (p.anime || on.includes(byId.adulttoon)))).sort((x, y) => (x === 'Drama') - (y === 'Drama'));
    const short = (x) => ({ 'Film-Noir': 'noir', 'Reality-TV': 'reality', 'Game-Show': 'game show' }[x] || x.toLowerCase());
    let main = '';
    if (moods.length) {
      const m = moods.find((c) => c.id !== 'funny') || moods[0], funny = ['sad', 'feelgood', 'creepy', 'dark', 'tense', 'inspiring', 'clever', 'mindbending'].includes(m.id) && moods.some((c) => c.id === 'funny');
      const pulls = own.filter((x) => (m.g[x] || 0) > 0).sort((x, y) => m.g[y] - m.g[x])[0];
      let g = genres.length ? genres[0].tag : p.anime ? 'anime' : gname((m.id === 'funny' ? own.find((x) => x !== 'Comedy') : pulls || own[0]) || 'Comedy');
      if (on.includes(byId.truestory) && !genres.length) { g = 'true story'; subj.splice(subj.indexOf('real events'), 1); }
      const lead = m.id === 'dark comedy' ? 'dark comedy' : m.id === 'funny' && g === 'comedy' ? 'comedy' : `${funny ? 'funny and ' : ''}${m.tagAdj || m.adj} ${g}`;
      main = lead + (subj.length ? ` with ${list(subj)}` : '');
    } else {
      const parts = [...subj, ...genres.slice(0, 2).map((c) => c.tag)];
      if (parts.length < 2 && !near && !(parts.length && q.people.length)) { const g = own.find((x) => !parts.includes(short(x)) && !(parts.includes('real events') && x === 'Biography')); if (g) parts.push(parts.length ? short(g) : gname(g)); }
      main = list([...new Set(parts)].slice(0, 3));
    }
    if (near && !moods.length && !subj.length && !genres.length) main = '';
    if (nat.length) main = `${list(nat.map((c) => c.one || c.adj))} ${main || 'pick'}`;
    if (main) bits.push(main);
    if (q.ranges.length && p.year) bits.push(`from ${p.year}`);
    return cap(bits.join(', ')) + rated;
  }

  function rowName(q, type, kept) {
    const kind = type === 'movie' ? 'movies' : type === 'series' ? 'series' : 'picks';
    const clip = (x) => (x.length > 60 ? `${x.slice(0, 57).replace(/\s+\S*$/, '')}...` : x);
    const g = q.yes.filter((c) => c.k === 'g'), m = q.yes.filter((c) => c.k === 'm' && c.id !== 'dark comedy'), t = q.yes.filter((c) => c.k === 't'), a = q.yes.filter((c) => c.k === 'a');
    const dc = q.yes.includes(byId['dark comedy']);
    if (q.refNames.length) return clip(`${m.length ? cap(`${m[0].adj} picks`) : 'More'} like ${list(q.refNames.slice(0, 2))}`);
    const front = []; m.sort((x, y) => (x.id === 'funny' || !!x.soft) - (y.id === 'funny' || !!y.soft));
    const onlyFunny = m.length && m[0].id === 'funny' && !t.length && !g.length && !a.length && !q.who;
    if (q.min || (q.best && q.rated && !m.length && !t.length && g.length < 2)) front.push(q.min ? 'highly rated' : 'best');
    if (q.era) front.push(q.era);
    if (m.length > 1 && m[m.length - 1].id === 'funny' && ['sad', 'creepy', 'dark'].includes(m[0].id)) front.push('funny');
    if (m.length && !onlyFunny) front.push(m[0].adj);
    if (a.length && !m.some((c) => c.adj === a[0].adj)) front.push(a[0].adj);
    if (q.who) front.push(q.who.length > 1 && q.or ? q.who.join(' or ') : list(q.who.slice(0, 2)));
    if (t.length) front.push(q.or && t.length > 1 ? t.slice(0, 2).map((c) => c.adj).join(' or ') : t.slice(0, 2).sort((x, y) => !!y.nat - !!x.nat).map((c) => c.adj).slice(0, t.some((c) => c.nat) ? 2 : 1).join(' '));
    else if (q.keys.length && q.keys[0].word) front.push(q.keys[0].tag);
    let tail = kind;
    if (onlyFunny) tail = type === 'series' ? 'comedy series' : 'comedies';
    else if (dc) { front.push('dark'); tail = type === 'series' ? 'comedy series' : 'comedies'; }
    else if (g.length) {
      const end = g.filter((c) => c.pl).pop() || g.filter((c) => c.id !== 'history').pop() || g[g.length - 1];
      const before = g.filter((c) => c !== end).slice(0, 1);
      if (q.or && before.length) { front.push(end.pl && before[0].pl && type !== 'series' ? `${before[0].pl} and ${end.pl}` : `${before[0].adj} and ${end.adj} ${kind}`); tail = ''; }
      else { front.push(...before.map((c) => c.adj)); if (end.pl) tail = type === 'series' && !/anthology/.test(end.pl) ? `${end.adj} series` : end.pl; else front.push(end.adj); }
    } else if (t.length && t[0].noun && kind === 'picks') tail = t[0].noun;
    else if (m.length && !onlyFunny && !t.length && !a.length && !q.who && type !== 'series') {
      // Name the genre most of the row turned out to be: "Rainy night mysteries".
      const c = C.filter((x) => x.k === 'g' && x.pl && x.need.length && (m[0].g[x.need[0]] > 0 || (m[0].need || []).includes(x.need[0]))).map((x) => [x, kept.filter((r) => r.p.g.has(x.need[0])).length]).sort((x, y) => y[1] - x[1])[0];
      if (c && c[1] >= kept.length * .75 && kept.length > 2) tail = c[0].pl;
    }
    let out = front.concat(tail || []).join(' ').replace(/^(best) picks$/, 'best rated picks').replace(/^(picks|movies|series)$/, 'well known $1').replace(/\b(\w+) \1\b/g, '$1');
    if (q.keys.length && !q.keys[0].word) out += ` set in ${q.keys[0].tag}`;
    if (q.tail) out += ` ${q.tail}`;
    if (q.no.length && !front.length && !q.tail) out = `picks without ${q.no[0].k === 'g' || q.no[0].k === 't' ? q.no[0].say.toLowerCase() : 'the ' + ({ creepy: 'scares', gory: 'gore', sad: 'tears', dark: 'darkness', tense: 'tension' }[q.no[0].id] || `${q.no[0].adj} stuff`)}`;
    return clip(cap(out));
  }

  // What a text asks for, without picking titles. Used by plan.js.
  function read(text, pool) {
    const q = readPrompt(text, (pool || []).map(profile)), brief = (c) => ({ id: c.id, kind: c.k, say: c.say });
    return { yes: q.yes.map(brief), no: q.no.map(brief), people: q.people.length, titles: q.refs.length, words: q.keys.length, ranges: q.ranges, notRanges: q.notRanges, min: q.min, best: q.best, types: [...q.types], understood: q.said };
  }

  return { IDEAS, match, read };
});
