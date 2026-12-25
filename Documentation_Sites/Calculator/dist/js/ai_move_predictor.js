/*
 * Predittore delle mosse dell'AI (singolo e doppio) per EKalc.
 *
 * Replica il punteggio delle mosse di pokeemerald-expansion 1.12 usato dalla ROM
 * (src/battle_ai_main.c / src/battle_ai_util.c) con i flag degli allenatori della hack:
 *   Check Bad Move / Try To Faint / Check Viability (+ Prefer Highest Damage Move) / HP Aware
 * piu, in doppio, AI_DoubleBattle (aggiunto dalla ROM a ogni lotta in doppio) e l'alleato
 * come possibile bersaglio.
 *
 * - Ogni mossa parte da 100 punti; i flag vengono applicati in ordine e una mossa con punteggio
 *   <= 0 non viene piu valutata (come BattleAI_DoAIProcessing).
 * - L'AI vede il danno con il roll "mediano" (93%, il 9° dei 16 roll): result.damage[8].
 * - Vince il punteggio piu alto; a parita sceglie a caso (Random() % numOfBestMoves).
 * - Le poche parti casuali (Protect, cure, cali di statistiche...) vengono simulate con
 *   estrazioni ripetute, cosi le percentuali tengono conto di tutto.
 *
 * I dati delle mosse (EFFECT_*, effetti aggiuntivi, flag) arrivano da js/data/ai_moves.js,
 * generato da bat/generate_ai_moves.py a partire da src/data/moves_info.h.
 *
 * Rework dell'AI della hack (commit f70fbabf31), replicato qui:
 * - gli effetti aggiuntivi garantiti contano solo se la mossa manda KO quasi in fretta quanto la
 *   migliore (IsMoveCloseToBestDamage), salvo boost personali decisivi e Throat Chop utile;
 * - i cali di Velocita servono solo se fanno superare l'avversario (all'AI o all'alleato);
 * - Counter / Mirror Coat solo contro un attacco migliore della categoria giusta, se l'AI regge;
 * - AI_CalcCalculatedRiskScore: crit potenziati, Memento, Revenge, Belly Drum, Counter;
 * - in doppio i cali garantiti di Bulldoze/Icy Wind... attivano Defiant/Competitive dell'alleato
 *   e Volt/Water Absorb e Dry Skin dell'alleato contano solo se e sotto il 70% dei PS;
 * - hazard senza bonus se l'AI manda KO in 2 colpi o meno (commit 27911b2f12).
 *
 * Boss (allenatori Omniscient, che nella ROM hanno anche AI_FLAG_PREDICT_MOVE): a ogni estrazione
 * viene simulata la mossa del giocatore con la stessa AI a ruoli invertiti (buildPlayerSims) e salvata
 * in player.predicted. Cambia: chi si muove prima (priorita della mossa prevista), Sucker Punch,
 * Upper Hand, Protect/Quick Guard/Wide Guard/Crafty Shield, Counter/Mirror Coat, Disable/Encore,
 * Taunt, Magic Coat, Snatch, Imprison, Powder, Electrify, Me First, Fly/Dig..., Feint, Focus Punch.
 * Per gli allenatori normali la ROM usa l'ultima mossa del giocatore, che il calc non conosce (null).
 *
 * Copycat (+1 nella hack): copia l'ultima mossa usata in battaglia (gLastUsedMove), scelta nelle opzioni
 * ("Last move used"); lo slot viene valutato come quella mossa, alla priorita di Copycat.
 */
(function () {
	'use strict';

	var SAMPLES = 2000;
	var NO_DMG = {min: 0, med: 0, max: 0};
	var UNKNOWN_HITS = 1e9;

	// AIScore
	var WEAK_EFFECT = 1, DECENT_EFFECT = 2, GOOD_EFFECT = 3, BEST_EFFECT = 4;
	var BEST_DAMAGE_MOVE = 1, NO_DAMAGE_OR_FAILS = -20;
	var FAST_KILL = 6, SLOW_KILL = 4, LAST_CHANCE = 2;

	// ---------------------------------------------------------------------------------------
	// Tabelle di supporto
	// ---------------------------------------------------------------------------------------
	var HOLD_EFFECTS = {
		'choiceband': 'CHOICE_BAND', 'choicespecs': 'CHOICE_SPECS', 'choicescarf': 'CHOICE_SCARF',
		'focussash': 'FOCUS_SASH', 'lightclay': 'LIGHT_CLAY', 'bigroot': 'BIG_ROOT',
		'heatrock': 'HEAT_ROCK', 'damprock': 'DAMP_ROCK', 'smoothrock': 'SMOOTH_ROCK', 'icyrock': 'ICY_ROCK',
		'lumberry': 'CURE_STATUS', 'chestoberry': 'CURE_SLP', 'pechaberry': 'CURE_PSN', 'rawstberry': 'CURE_BRN',
		'cheriberry': 'CURE_PAR', 'persimberry': 'CURE_CONFUSION', 'aspearberry': 'CURE_FRZ',
		'mentalherb': 'MENTAL_HERB', 'clearamulet': 'CLEAR_AMULET', 'covertcloak': 'COVERT_CLOAK',
		'utilityumbrella': 'UTILITY_UMBRELLA', 'safetygoggles': 'SAFETY_GOGGLES', 'rockyhelmet': 'ROCKY_HELMET',
		'protectivepads': 'PROTECTIVE_PADS', 'powerherb': 'POWER_HERB', 'whiteherb': 'WHITE_HERB',
		'leftovers': 'LEFTOVERS', 'blacksludge': 'BLACK_SLUDGE', 'laggingtail': 'LAGGING_TAIL', 'fullincense': 'LAGGING_TAIL',
		'ironball': 'IRON_BALL', 'scopelens': 'SCOPE_LENS', 'razorclaw': 'SCOPE_LENS', 'terrainextender': 'TERRAIN_EXTENDER',
		'luckypunch': 'LUCKY_PUNCH', 'leek': 'LEEK', 'stick': 'LEEK',
		'shedshell': 'SHED_SHELL', 'abilityshield': 'ABILITY_SHIELD', 'toxicorb': 'TOXIC_ORB', 'flameorb': 'FLAME_ORB',
		'stickybarb': 'STICKY_BARB', 'blunderpolicy': 'BLUNDER_POLICY', 'airballoon': 'AIR_BALLOON',
		'ejectbutton': 'EJECT_BUTTON', 'weaknesspolicy': 'WEAKNESS_POLICY', 'ringtarget': 'RING_TARGET', 'throatspray': 'THROAT_SPRAY', 'metronome': 'METRONOME',
		'liechiberry': 'PINCH', 'ganlonberry': 'PINCH', 'salacberry': 'PINCH', 'petayaberry': 'PINCH',
		'apicotberry': 'PINCH', 'lansatberry': 'PINCH', 'starfberry': 'PINCH', 'custapberry': 'PINCH', 'micleberry': 'PINCH'
	};
	var MOLD_BREAKERS = ['moldbreaker', 'teravolt', 'turboblaze'];
	var STAT_UP_EFFECTS = toSet('ATTACK_UP ATTACK_UP_2 DEFENSE_UP DEFENSE_UP_2 DEFENSE_UP_3 SPEED_UP SPEED_UP_2 SPECIAL_ATTACK_UP SPECIAL_ATTACK_UP_2 SPECIAL_ATTACK_UP_3 SPECIAL_DEFENSE_UP SPECIAL_DEFENSE_UP_2 ACCURACY_UP ACCURACY_UP_2 EVASION_UP EVASION_UP_2 MINIMIZE DEFENSE_CURL CALM_MIND COSMIC_POWER DRAGON_DANCE ACUPRESSURE SHELL_SMASH SHIFT_GEAR ATTACK_ACCURACY_UP ATTACK_SPATK_UP GROWTH COIL QUIVER_DANCE BULK_UP GEOMANCY STOCKPILE VICTORY_DANCE CHARGE');
	var STAT_DOWN_EFFECTS = toSet('ATTACK_DOWN DEFENSE_DOWN SPEED_DOWN SPECIAL_ATTACK_DOWN SPECIAL_DEFENSE_DOWN ACCURACY_DOWN EVASION_DOWN ATTACK_DOWN_2 DEFENSE_DOWN_2 SPEED_DOWN_2 SPECIAL_ATTACK_DOWN_2 SPECIAL_DEFENSE_DOWN_2 ACCURACY_DOWN_2 EVASION_DOWN_2 TICKLE CAPTIVATE NOBLE_ROAR MEMENTO');
	var HP_AWARE_MED_TARGET = toSet('ATTACK_UP ATTACK_UP_USER_ALLY DEFENSE_UP SPEED_UP SPECIAL_ATTACK_UP SPECIAL_DEFENSE_UP ACCURACY_UP EVASION_UP ATTACK_DOWN DEFENSE_DOWN SPEED_DOWN SPECIAL_ATTACK_DOWN SPECIAL_DEFENSE_DOWN ACCURACY_DOWN EVASION_DOWN MIST FOCUS_ENERGY ATTACK_UP_2 DEFENSE_UP_2 SPEED_UP_2 SPECIAL_ATTACK_UP_2 SPECIAL_DEFENSE_UP_2 ACCURACY_UP_2 EVASION_UP_2 ATTACK_DOWN_2 DEFENSE_DOWN_2 SPEED_DOWN_2 SPECIAL_ATTACK_DOWN_2 SPECIAL_DEFENSE_DOWN_2 ACCURACY_DOWN_2 EVASION_DOWN_2 PAIN_SPLIT PERISH_SONG SAFEGUARD TICKLE COSMIC_POWER BULK_UP CALM_MIND DRAGON_DANCE DEFENSE_UP_3 SPECIAL_ATTACK_UP_3');
	var STAT_INDEX = {atk: 'atk', def: 'def', spe: 'spe', spa: 'spa', spd: 'spd', acc: 'acc', eva: 'eva'};

	function toSet(str) {
		var out = {};
		str.split(/\s+/).forEach(function (s) { if (s) out[s] = true; });
		return out;
	}
	function id(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }

	// ---------------------------------------------------------------------------------------
	// RNG (seed fisso: risultati stabili tra un ricalcolo e l'altro)
	// ---------------------------------------------------------------------------------------
	function makeRng(seed) {
		var a = seed >>> 0;
		return {
			u16: function () {
				a = (a + 0x6D2B79F5) >>> 0;
				var t = a;
				t = Math.imul(t ^ (t >>> 15), t | 1);
				t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
				return ((t ^ (t >>> 14)) >>> 0) & 0xFFFF;
			}
		};
	}

	// ---------------------------------------------------------------------------------------
	// Costruzione dello stato a partire dal calcolatore
	// ---------------------------------------------------------------------------------------
	function flatDamage(damage, hits) {
		// Restituisce {min, med, max} per l'intero utilizzo della mossa.
		if (typeof damage === 'number') return {min: damage, med: damage, max: damage};
		if (!damage || !damage.length) return {min: 0, med: 0, max: 0};
		if (Array.isArray(damage[0])) { // Parental Bond: [primo colpo[], secondo colpo[]]
			var a = flatDamage(damage[0], 1), b = flatDamage(damage[1], 1);
			return {min: a.min + b.min, med: a.med + b.med, max: a.max + b.max};
		}
		if (damage.length === 2 && typeof damage[0] === 'number' && damage.length < 16) {
			return {min: damage[0] + damage[1], med: damage[0] + damage[1], max: damage[0] + damage[1]};
		}
		var n = hits > 1 ? hits : 1;
		var mid = damage.length >= 16 ? damage[8] : damage[Math.floor(damage.length / 2)];
		return {min: damage[0] * n, med: mid * n, max: damage[damage.length - 1] * n};
	}
	// Danno di un risultato del calc come lo stima AI_CalcDamage (Formation: 2/4/6 colpi = x1.8/x3/x3.8).
	function resultDamage(res, hits) {
		var dmg = flatDamage(res.damage, hits);
		if (!res.romFormation) return dmg;
		return {min: Math.floor(dmg.min * 9 / 5), med: dmg.med * 3, max: Math.floor(dmg.max * 19 / 5)};
	}

	function weatherId(field) {
		var w = field && field.weather ? String(field.weather) : '';
		switch (w) {
		case 'Sun': return 'SUN';
		case 'Harsh Sunshine': return 'SUN_PRIMAL';
		case 'Rain': return 'RAIN';
		case 'Heavy Rain': return 'RAIN_PRIMAL';
		case 'Sand': return 'SAND';
		case 'Hail': return 'HAIL';
		case 'Snow': return 'SNOW';
		case 'Strong Winds': return 'STRONG_WINDS';
		default: return '';
		}
	}

	// actualItem: per il giocatore visto da un'AI non Omniscient lo strumento e noto (aiData->items)
	// ma il suo effetto no (aiData->holdEffects = HOLD_EFFECT_NONE finche non si rivela).
	function buildBattler(pokemon, results, side, knownMoves, actualItem) {
		var maxHP = pokemon.maxHP();
		var hp = pokemon.curHP();
		var boosts = pokemon.boosts || {};
		var itemId = actualItem !== undefined ? id(actualItem) : id(pokemon.item);
		var b = {
			pokemon: pokemon,
			name: pokemon.name,
			types: (pokemon.types || []).slice(),
			ability: id(pokemon.ability),
			item: itemId,
			hold: HOLD_EFFECTS[id(pokemon.item)] || '',
			hp: hp,
			maxHP: maxHP,
			hpPct: Math.floor(100 * hp / Math.max(1, maxHP)),
			status: pokemon.status || '',
			gender: pokemon.gender || 'N',
			speed: pokemon.stats ? pokemon.stats.spe : 0,
			stages: {
				atk: 6 + (boosts.atk || 0), def: 6 + (boosts.def || 0), spa: 6 + (boosts.spa || 0),
				spd: 6 + (boosts.spd || 0), spe: 6 + (boosts.spe || 0), acc: 6, eva: 6
			},
			baseStats: (pokemon.species && pokemon.species.baseStats) || {},
			side: side,
			moves: [],
			knownMoves: knownMoves !== false
		};
		for (var i = 0; i < 4; i++) {
			b.moves.push(buildMove(i, pokemon.moves ? pokemon.moves[i] : null, results ? results[i] : null));
		}
		return b;
	}

	// Mossa dello slot i (move = quella del set, res = risultato del calc, eventualmente su un'altra mossa).
	function buildMove(i, move, res) {
		var data = window.AI_MOVE_DATA || {};
		var calcMove = (res && res.move) || move;
		var name = calcMove ? calcMove.name : '';
		if (!name || name === '(No Move)') return null;
		var rom = data[id(name)] || (/^Hidden Power/.test(name) ? data.hiddenpower : null) || null;
		// Copycat (+1 nella hack): la UI passa i risultati della mossa copiata; lo slot resta "Copycat"
		// ma viene valutato come la mossa copiata, alla priorita di Copycat (AI_ResolveCalledMove).
		var caller = move && move.name === 'Copycat' && name !== 'Copycat' ? data.copycat : null;
		// La categoria arriva dalla ROM: nella UI del calc le mosse di stato risultano "Physical"
		// (il menu della categoria ha solo Fisico/Speciale). Per le mosse d'attacco vale quella del
		// calc, che segue i cambi dinamici (es. Photon Geyser, Shell Side Arm).
		var calcCategory = calcMove.category === 'Physical' ? 'P' : calcMove.category === 'Special' ? 'X' : 'S';
		var category = rom ? (rom.c === 'S' ? 'S' : (calcCategory === 'S' ? rom.c : calcCategory)) : calcCategory;
		var power = rom ? rom.bp : (calcMove.bp || 0);
		if (category !== 'S' && !power) power = calcMove.bp || 1;
		var dmg = res ? resultDamage(res, calcMove.hits || 1) : {min: 0, med: 0, max: 0};
		if (category === 'S') dmg = {min: 0, med: 0, max: 0};
		// Counter & co. hanno potenza 1 nella ROM: AI_CalcDamage li stima (minimo 1 danno), quindi
		// non prendono "no damage". L'immunita di tipo resta gestita da AI_CheckBadMove.
		else if (rom && ['COUNTER', 'MIRROR_COAT', 'METAL_BURST'].indexOf(rom.e) >= 0 && !dmg.med) dmg = {min: 1, med: 1, max: 1};
		return {
			index: i,
			name: caller ? move.name : name,
			calledName: caller ? name : '',
			caller: caller ? {priority: caller.pri, category: 'S', type: 'Normal', flags: {}} : null,
			id: id(name),
			rom: rom,
			effect: rom ? rom.e : (category === 'S' ? 'UNKNOWN' : 'HIT'),
			category: category,
			type: calcMove.type,
			power: category === 'S' ? 0 : power,
			accuracy: rom ? rom.acc : 100,
			priority: rom ? rom.pri : (calcMove.priority || 0),
			target: rom ? rom.t : 'SELECTED',
			nvs: rom && rom.nvs ? rom.nvs : '',
			ae: rom && rom.ae ? rom.ae : [],
			flags: toSet(rom && rom.f ? rom.f.join(' ') : ''),
			crit: rom ? (rom.crit || 0) : 0,
			hits: calcMove.hits || 1,
			dmg: dmg,
			known: !!rom
		};
	}

	// variant: {player, playerResults, aiResults} = il giocatore cosi come lo vede l'AI
	// (con Omniscient e lui; altrimenti senza strumento e con un'abilita ipotizzata).
	function buildContext(opts, variant, target) {
		var aiPokemon = (variant.aiResults && variant.aiResults[0] && variant.aiResults[0].attacker) || opts.ai;
		var playerPokemon = (variant.playerResults && variant.playerResults[0] && variant.playerResults[0].attacker) || variant.player;
		var ai = buildBattler(aiPokemon, variant.aiResults, 'ai', true);
		var copycat = buildCopycatOptions(ai, aiPokemon, variant.copycatResults, opts.lastMove);
		// Partner in-game (BATTLE_TYPE_INGAME_PARTNER): il partner del giocatore (P3) ha l'AI
		// (BattlerHasAi), quindi l'AI avversaria ne conosce mosse, abilita e strumento.
		// Per l'altro Pokemon del giocatore GetMovesArray restituisce comunque le mosse vere
		// (IsAiBattlerAware del partner), ma i danni simulati (CalcBattlerAiMovesData, con
		// SetBattlerData) contano solo le mosse gia viste.
		var fullyKnown = opts.omniscient || !!target.fullyKnown;
		var knownMoves = fullyKnown || opts.playerMovesKnown || !!opts.inGamePartner;
		var hideDamage = !fullyKnown && !opts.playerMovesKnown && !!opts.inGamePartner;
		// Bersaglio "alleato": l'AI ne conosce mosse, strumento e abilita.
		var player = target.isPartner ?
			buildBattler(variant.player, null, 'ally', true) :
			buildBattler(playerPokemon, variant.playerResults, 'player', knownMoves, fullyKnown ? undefined : target.actualItem);
		if (hideDamage && !target.isPartner) {
			player.damageHidden = true;
			player.moves.forEach(function (m) { if (m) m.dmg = NO_DMG; });
		}
		var field = opts.field || {};
		var aiSide = (opts.aiField && opts.aiField.attackerSide) || {};
		var playerSide = (opts.aiField && opts.aiField.defenderSide) || {};
		return {
			omniscient: fullyKnown,
			// AI_FLAG_OMNISCIENT dell'allenatore (IncreaseBurnScore / IncreaseFrostbiteScore guardano il flag, non
			// quanto l'AI sa del bersaglio: contro il partner in-game noto vale comunque la stima sulle statistiche).
			aiOmniscient: !!opts.omniscient,
			doubles: !!opts.doubles,
			allyAlive: !!opts.allyAlive,
			// Pokemon del giocatore ancora in campo (i bersagli vengono creati solo per quelli vivi).
			playerAlive: opts.doubles ? (opts.targets || []).length : 1,
			// Doppio: alleato dell'AI (battler completo), danno di ogni mossa dell'AI su di lui,
			// mossa che ha gia scelto in questo turno, i due avversari (vedi predict).
			isPartnerTarget: !!target.isPartner,
			ally: null,
			allyHp: opts.allyHp || 0,
			allyDmg: (opts.allyResults || []).map(function (res) {
				return res ? resultDamage(res, (res.move && res.move.hits) || 1) : NO_DMG;
			}),
			partnerMove: null,
			partnerTarget: null,
			foes: [null, null],
			ai: ai,
			player: player,
			copycat: copycat,
			weather: weatherId(field),
			terrain: field.terrain ? String(field.terrain) : '',
			gravity: !!field.isGravity,
			trickRoom: !!field.isTrickRoom,
			magicRoom: !!field.isMagicRoom,
			aiSide: aiSide,
			playerSide: playerSide,
			firstTurn: opts.firstTurn !== false,
			protectUses: opts.protectUses || 0,
			aiPartyLeft: opts.aiPartyLeft ? 1 : 0,
			playerPartyLeft: opts.playerPartyLeft ? 1 : 0,
			typeChart: opts.typeChart || null
		};
	}

	// Copycat (+1 nella hack): lo slot con tutte le mosse che potrebbe copiare (copycatResults: nome -> risultato
	// del calc dell'AI con quella mossa), la mossa senza nulla da copiare e la base ("Last move used").
	function buildCopycatOptions(ai, aiPokemon, copycatResults, lastMove) {
		var idx = -1;
		for (var i = 0; i < 4; i++) {
			if (aiPokemon.moves && aiPokemon.moves[i] && aiPokemon.moves[i].name === 'Copycat') idx = i;
		}
		if (idx < 0) return null;
		var alts = {};
		Object.keys(copycatResults || {}).forEach(function (name) {
			alts[name] = buildMove(idx, aiPokemon.moves[idx], copycatResults[name]);
		});
		return {index: idx, base: lastMove || '', baseMove: ai.moves[idx], none: buildMove(idx, aiPokemon.moves[idx], null), alts: alts,
			caller: ai.moves[idx] && ai.moves[idx].caller ? ai.moves[idx].caller : {priority: ((window.AI_MOVE_DATA || {}).copycat || {}).pri || 1, category: 'S', type: 'Normal', flags: {}}};
	}

	// GetWhichBattlerFasterArgs(a, b, ...) > 0: a si muove strettamente prima di b
	function movesStrictlyFirst(ctx, a, aPrio, b, bPrio) {
		if (aPrio !== bPrio) return aPrio > bPrio;
		if (a.hold === 'LAGGING_TAIL' && b.hold !== 'LAGGING_TAIL') return false;
		if (a.hold !== 'LAGGING_TAIL' && b.hold === 'LAGGING_TAIL') return true;
		if (hasAbility(a, 'stall') && !hasAbility(b, 'stall')) return false;
		if (!hasAbility(a, 'stall') && hasAbility(b, 'stall')) return true;
		return fasterBySpeed(ctx, a, b, false);
	}

	// GetCopycatCalledMove: Copycat copia la mossa dell'ultimo che si muove prima di lui (mossa prevista degli
	// avversari, solo per i Boss; mossa gia scelta dall'alleato), altrimenti l'ultima mossa usata in battaglia.
	function resolveCopycat(ctx) {
		var cc = ctx.copycat;
		if (!cc) return '';
		var ccPrio = movePriority(ctx.ai, {priority: cc.caller.priority, category: 'S', type: 'Normal', flags: {}});
		var cands = [];
		ctx.foes.forEach(function (f) {
			if (f && predictedMove(f.ctx.player)) cands.push({b: f.ctx.player, m: predictedMove(f.ctx.player)});
		});
		if (!ctx.foes[0] && predictedMove(ctx.player) && !ctx.isPartnerTarget) cands.push({b: ctx.player, m: predictedMove(ctx.player)});
		if (ctx.partnerMove && ctx.ally) cands.push({b: ctx.ally, m: ctx.partnerMove});
		var last = null;
		cands.forEach(function (c) {
			c.p = movePriority(c.b, c.m);
			if (!movesStrictlyFirst(ctx, c.b, c.p, ctx.ai, ccPrio)) return;
			if (!last || !movesFirstOrTies(ctx, c.b, c.p, last.b, last.p)) last = c;
		});
		var name = last ? last.m.name : cc.base;
		var rom = name ? (window.AI_MOVE_DATA || {})[id(name)] : null;
		var move = !name || (rom && rom.f && rom.f.indexOf('noCopycat') >= 0) ? null : (cc.alts[name] || (name === cc.base ? cc.baseMove : null));
		ctx.ai.moves[cc.index] = move || cc.none;
		return move ? name : '';
	}

	// ---------------------------------------------------------------------------------------
	// Predicati (equivalenti delle funzioni di battle_ai_util.c)
	// ---------------------------------------------------------------------------------------
	function movesOf(b) {
		if (b.side === 'player' && !b.knownMoves) return [];
		return b.moves.filter(function (m) { return !!m; });
	}
	function isType(b, type) { return b.types.indexOf(type) >= 0; }
	function hasAbility(b, ab) { return b.ability === ab; }
	function moldBreaker(b) { return MOLD_BREAKERS.indexOf(b.ability) >= 0; }
	function hasMoveWithCategory(b, cat) { return movesOf(b).some(function (m) { return m.category === cat; }); }
	function hasDamagingMove(b) { return movesOf(b).some(function (m) { return m.category !== 'S' && m.power > 0; }); }
	function hasMoveWithEffect(b, eff) { return movesOf(b).some(function (m) { return m.effect === eff; }); }
	function hasMoveWithType(b, type) { return movesOf(b).some(function (m) { return m.type === type; }); }
	function hasDamagingMoveOfType(b, type) { return movesOf(b).some(function (m) { return m.type === type && m.category !== 'S'; }); }
	function hasMoveWithFlag(b, flag) { return movesOf(b).some(function (m) { return !!m.flags[flag]; }); }
	function hasNvsMove(b, nvs) { return movesOf(b).some(function (m) { return m.nvs === nvs; }); }
	function hasMoveWithAdditional(b, me) {
		return movesOf(b).some(function (m) { return m.ae.some(function (e) { return e[0] === me; }); });
	}
	function atMaxHp(b) { return b.hpPct === 100; }
	function isGrounded(ctx, b) {
		if (ctx.gravity || b.hold === 'IRON_BALL') return true;
		if (isType(b, 'Flying') || hasAbility(b, 'levitate') || b.hold === 'AIR_BALLOON') return false;
		return true;
	}
	function weatherActive(ctx) {
		if (hasAbility(ctx.ai, 'cloudnine') || hasAbility(ctx.ai, 'airlock') || hasAbility(ctx.player, 'cloudnine') || hasAbility(ctx.player, 'airlock')) return '';
		return ctx.weather;
	}
	// SIDE_STATUS_HAZARDS_ANY: Spikes, Stealth Rock, Toxic Spikes, Sticky Web, Steelsurge
	function hasHazards(side) {
		return !!(side && (side.spikes || side.isSR || side.toxicSpikes || side.isStickyWeb || side.steelsurge));
	}
	function isWeather(ctx, list) {
		var w = weatherActive(ctx);
		return !!w && list.indexOf(w) >= 0;
	}
	var SUN = ['SUN', 'SUN_PRIMAL'], RAIN = ['RAIN', 'RAIN_PRIMAL'], PRIMAL = ['SUN_PRIMAL', 'RAIN_PRIMAL', 'STRONG_WINDS'];
	function terrainAffects(ctx, b, terrain) { return ctx.terrain === terrain && isGrounded(ctx, b); }

	function movePriority(b, m) {
		if (!m) return 0;
		if (m.caller) m = m.caller; // AI_GetMovePriority: la mossa copiata agisce alla priorita di Copycat
		var p = m.priority;
		if (hasAbility(b, 'prankster') && m.category === 'S') p += 1;
		if (hasAbility(b, 'galewings') && m.type === 'Flying' && atMaxHp(b)) p += 1;
		if (hasAbility(b, 'triage') && m.flags.heal) p += 3;
		return p;
	}

	// Mossa prevista del giocatore (GetIncomingMove). Solo i Boss (AI_FLAG_PREDICT_MOVE, dato a ogni
	// allenatore Omniscient) la conoscono: predict() la simula a ogni estrazione e la salva in b.predicted.
	// Per gli altri sarebbe l'ultima mossa usata, che il calc non conosce: null (come al primo turno).
	function predictedMove(b) { return (b && b.predicted) || null; }

	// AI_WhoStrikesFirst: priorita della mossa dell'AI contro quella della mossa prevista del giocatore.
	function aiIsFaster(ctx, m) {
		var ai = ctx.ai, pl = ctx.player;
		var aiPrio = m ? movePriority(ai, m) : 0;
		var plPrio = movePriority(pl, predictedMove(pl));
		if (aiPrio > plPrio) return true;
		if (aiPrio < plPrio) return false;
		if (ai.hold === 'LAGGING_TAIL' && pl.hold !== 'LAGGING_TAIL') return false;
		if (ai.hold !== 'LAGGING_TAIL' && pl.hold === 'LAGGING_TAIL') return true;
		if (hasAbility(ai, 'stall') && !hasAbility(pl, 'stall')) return false;
		if (!hasAbility(ai, 'stall') && hasAbility(pl, 'stall')) return true;
		return fasterBySpeed(ctx, ai, pl, true); // pareggio: l'AI si considera piu veloce
	}
	// Confronto di velocita con Trick Room (che inverte l'ordine); tie: risultato in caso di parita.
	function fasterBySpeed(ctx, a, b, tie) {
		if (a.speed === b.speed) return tie;
		return ctx.trickRoom ? a.speed < b.speed : a.speed > b.speed;
	}
	// GetWhichBattlerFasterOrTies(..., TRUE) == AI_IS_FASTER (solo velocita, pareggio escluso)
	function aiStrictlyFaster(ctx) { return fasterBySpeed(ctx, ctx.ai, ctx.player, false); }
	// GetBattlerSideSpeedAverage: media delle velocita dei Pokemon in campo di un lato.
	function sideSpeedAverage(list) {
		var alive = list.filter(function (b) { return !!b; });
		if (!alive.length) return 0;
		return Math.floor(alive.reduce(function (sum, b) { return sum + b.speed; }, 0) / alive.length);
	}
	function aiSideSpeed(ctx) {
		return sideSpeedAverage([ctx.ai, ctx.doubles && ctx.allyAlive ? ctx.ally : null]);
	}
	function targetSideSpeed(ctx) {
		if (ctx.isPartnerTarget) return aiSideSpeed(ctx);
		var foes = (ctx.foes || []).filter(function (f) { return !!f; });
		return foes.length ? sideSpeedAverage(foes.map(function (f) { return f.ctx.player; })) : ctx.player.speed;
	}

	function canEndureHit(ctx, attacker, target, m) {
		if (!atMaxHp(target) || m.effect === 'MULTI_HIT') return false;
		if ((m.rom && m.rom.strikes > 1) || m.hits > 1) return false;
		if (target.hold === 'FOCUS_SASH') return true;
		if (!moldBreaker(attacker) && hasAbility(target, 'sturdy')) return true;
		return false;
	}
	function hitsToKO(dmg, hp) { return dmg === 0 ? 0 : Math.floor(hp / (dmg + 1)) + 1; }
	function aiHitsToKO(ctx, m) { return m && m.power ? hitsToKO(m.dmg.med, ctx.player.hp) : 0; }
	// Verso l'alleato la ROM usa il danno massimo ("Attacking partner, be careful").
	function canIndexMoveFaintTarget(ctx, m) {
		var dmg = m && (ctx.isPartnerTarget ? m.dmg.max : m.dmg.med);
		return !!m && m.power > 0 && ctx.player.hp <= dmg && !canEndureHit(ctx, ctx.ai, ctx.player, m);
	}
	function canIndexMoveGuaranteeFaintTarget(ctx, m) {
		return !!m && m.power > 0 && ctx.player.hp <= m.dmg.min && !canEndureHit(ctx, ctx.ai, ctx.player, m);
	}
	function canTargetFaintAi(ctx) {
		return movesOf(ctx.player).some(function (m) {
			return m.dmg.med >= ctx.ai.hp && !canEndureHit(ctx, ctx.player, ctx.ai, m);
		});
	}
	function canTargetFaintAiWithMod(ctx, hpMod, dmgMod) {
		var hpCheck = Math.min(ctx.ai.hp + hpMod, ctx.ai.maxHP);
		return movesOf(ctx.player).some(function (m) { return (dmgMod ? m.dmg.med * dmgMod : m.dmg.med) >= hpCheck; });
	}
	// noSacrifice: ignora Explosion/Final Gambit (CanAIFaintTargetWithoutSacrifice, usato da ShouldPivot)
	function canAIFaintTarget(ctx, numHits, noSacrifice) {
		return ctx.ai.moves.some(function (m) {
			if (!m || !m.power) return false;
			if (noSacrifice && (m.effect === 'EXPLOSION' || m.effect === 'FINAL_GAMBIT')) return false;
			var dmg = numHits ? m.dmg.med * numHits : m.dmg.med;
			if (ctx.player.hp <= dmg) {
				if (numHits > 1) return true;
				return !canEndureHit(ctx, ctx.ai, ctx.player, m);
			}
			return false;
		});
	}
	function noOfHitsForTargetToFaintAI(ctx) {
		var least = UNKNOWN_HITS;
		movesOf(ctx.player).forEach(function (m) {
			var h = hitsToKO(m.dmg.med, ctx.ai.hp);
			if (h !== 0 && h < least) least = h;
		});
		return least;
	}
	function bestDmgMove(b) {
		var best = null, bestDmg = 0;
		movesOf(b).forEach(function (m) {
			if (bestDmg < m.dmg.med) { bestDmg = m.dmg.med; best = m; }
		});
		return best;
	}
	function bestDmgFromBattler(b) {
		var best = 0;
		movesOf(b).forEach(function (m) { if (m.dmg.med > best) best = m.dmg.med; });
		return best;
	}

	// Efficacia vista dall'AI (CalcTypeEffectivenessMultiplier): le mosse di stato valgono 1x tranne Thunder Wave.
	function effectiveness(ctx, m) { return m.wideGuarded ? 0 : effectivenessOf(ctx, m, ctx.ai, ctx.player); }
	function effectivenessOf(ctx, m, atk, def) {
		if (!m) return 1;
		if (m.category === 'S' && m.id !== 'thunderwave') return 1;
		var mult = 1;
		var chart = ctx.typeChart;
		// MulByTypeEffectiveness, per ogni tipo del bersaglio
		if (chart && m.type) {
			var t = chart(m.type);
			if (t && t.effectiveness) {
				def.types.forEach(function (dt) {
					var e = t.effectiveness[dt];
					if (typeof e !== 'number') e = 1;
					if (e === 0 && def.hold === 'RING_TARGET') e = 1;
					if (dt === 'Ghost' && (m.type === 'Normal' || m.type === 'Fighting') && (hasAbility(atk, 'scrappy') || hasAbility(atk, 'mindseye'))) e = 1;
					if (m.id === 'freezedry' && dt === 'Water') e = 2;
					if (m.id === 'deterio' && dt === 'Steel') e = 2; // Custom della hack: Deterio superefficace su Acciaio
					if (m.type === 'Poison' && dt === 'Steel' && e === 0 && hasAbility(atk, 'corrosion')) e = 1;
					// Custom della hack: Spirit Body rende immuni alle mosse da contatto (tranne Spettro/Buio o Scrappy)
					if (m.flags.contact && hasAbility(def, 'spiritbody') && m.type !== 'Ghost' && m.type !== 'Dark' && !hasAbility(atk, 'scrappy')) e = 0;
					mult *= e;
				});
			}
		}
		if (m.type === 'Ground' && !isGrounded(ctx, def)) mult = 0;
		if (hasAbility(def, 'wonderguard') && mult <= 1 && m.power) mult = 0;
		return mult;
	}

	function shouldLowerStat(ctx, m, stat) {
		var pl = ctx.player;
		if (pl.stages[stat] === 0) return false;
		if (pl.hold === 'CLEAR_AMULET') return false;
		// switch con fallthrough come nel C
		switch (pl.ability) {
		case 'speedboost':
			if (stat === 'spe') return false;
			/* falls through */
		case 'hypercutter':
			if (stat === 'atk') return false;
			/* falls through */
		case 'bigpecks':
			if (stat === 'def') return false;
			/* falls through */
		case 'illuminate':
		case 'keeneye':
		case 'mindseye':
			if (stat === 'acc') return false;
			/* falls through */
		case 'flowerveil':
			if (isType(pl, 'Grass')) return false;
			break;
		case 'contrary':
		case 'clearbody':
		case 'whitesmoke':
		case 'fullmetalbody':
			return false;
		}
		if (stat === 'spe') {
			// Custom (f70fbabf31): anche un alleato piu lento puo approfittarne
			return !(aiIsFaster(ctx, m) && !ctx.aiPartyLeft && !hasMoveWithEffect(ctx.ai, 'ELECTRO_BALL') &&
				!shouldLowerSpeedForPartner(ctx, 2));
		}
		return true;
	}
	var NO_DROP_ABILITIES = ['contrary', 'clearbody', 'whitesmoke', 'fullmetalbody'];
	function killFirst(ctx, m) { return aiIsFaster(ctx, m) && canAIFaintTarget(ctx, 0); }
	function shouldLowerAttack(ctx, m) {
		var pl = ctx.player;
		if (killFirst(ctx, m)) return false;
		return pl.stages.atk > 4 && hasMoveWithCategory(pl, 'P') && NO_DROP_ABILITIES.indexOf(pl.ability) < 0 && pl.ability !== 'hypercutter' && pl.hold !== 'CLEAR_AMULET';
	}
	function shouldLowerDefense(ctx, m) {
		var pl = ctx.player;
		if (killFirst(ctx, m)) return false;
		return pl.stages.def > 4 && hasMoveWithCategory(ctx.ai, 'P') && NO_DROP_ABILITIES.indexOf(pl.ability) < 0 && pl.ability !== 'bigpecks' && pl.hold !== 'CLEAR_AMULET';
	}
	// --- Velocita e boost (custom della hack, commit f70fbabf31) --------------------------------
	var STAT_STAGE_RATIOS = [[10, 40], [10, 35], [10, 30], [10, 25], [10, 20], [10, 15], [10, 10],
		[15, 10], [20, 10], [25, 10], [30, 10], [35, 10], [40, 10]]; // gStatStageRatios
	// ApplyStageChange: un valore calcolato a oldStage riportato a newStage.
	function applyStageChange(value, oldStage, newStage) {
		var n = STAT_STAGE_RATIOS[newStage], o = STAT_STAGE_RATIOS[oldStage];
		return Math.floor(value * n[0] * o[1] / (n[1] * o[0]));
	}
	// MoveEffectIsGuaranteed (Serene Grace raddoppia la probabilita)
	function isEffectGuaranteed(b, e) {
		var serene = hasAbility(b, 'serenegrace') ? 2 : 1;
		return e[1] === 0 || e[1] * serene >= 100;
	}
	// MoveIsAffectedBySheerForce (approssimato: un effetto aggiuntivo con probabilita)
	function sheerForceRemovesEffects(b, m) {
		return hasAbility(b, 'sheerforce') && m.ae.some(function (e) { return e[1] > 0; });
	}
	var SPEED_CONTROL_EFFECTS = toSet('SPEED_UP SPEED_UP_2 SPEED_DOWN SPEED_DOWN_2 DRAGON_DANCE QUIVER_DANCE SHIFT_GEAR SHELL_SMASH AUTOTOMIZE VICTORY_DANCE TAILWIND TRICK_ROOM STICKY_WEB SPEED_SWAP');
	// HasSpeedControlMove: il bersaglio puo riprendersi la velocita (solo mosse note all'AI)
	function hasSpeedControlMove(b) {
		return movesOf(b).some(function (m) {
			if (SPEED_CONTROL_EFFECTS[m.effect] || m.nvs === 'PARALYSIS') return true;
			return m.ae.some(function (e) {
				if (!isEffectGuaranteed(b, e)) return false;
				if (e[0] === 'SPD_MINUS_1' || e[0] === 'SPD_MINUS_2' || e[0] === 'PARALYSIS') return !e[2];
				if (e[0] === 'SPD_PLUS_1' || e[0] === 'SPD_PLUS_2') return !!e[2];
				return false;
			});
		});
	}
	function canSpeedDropMatter(ctx, def) {
		if (NO_DROP_ABILITIES.indexOf(def.ability) >= 0 || def.hold === 'CLEAR_AMULET') return false;
		return !ctx.trickRoom && !hasSpeedControlMove(def);
	}
	// DoesSpeedDropLetBattlerOutspeed: b e piu lento di def ma lo supera dopo il calo
	function speedDropLetsOutspeed(b, def, stages) {
		var after = applyStageChange(def.speed, def.stages.spe, Math.max(0, def.stages.spe - stages));
		return b.speed < def.speed && b.speed >= after;
	}
	function shouldLowerSpeed(ctx, m, stages) {
		if (!canSpeedDropMatter(ctx, ctx.player) || aiIsFaster(ctx, m)) return false;
		return speedDropLetsOutspeed(ctx.ai, ctx.player, stages);
	}
	// ShouldLowerSpeedForPartner: in doppio il calo puo servire all'alleato
	function shouldLowerSpeedForPartner(ctx, stages) {
		if (!ctx.doubles || !ctx.allyAlive || !ctx.ally || ctx.isPartnerTarget) return false;
		if (!canSpeedDropMatter(ctx, ctx.player)) return false;
		return speedDropLetsOutspeed(ctx.ally, ctx.player, stages);
	}
	// CanTargetFaintAi(bersaglio, alleato dell'AI)
	function canTargetFaintAlly(ctx) {
		return ctx.foeIndex !== null && ctx.foeIndex !== undefined && foeCanFaintAlly(ctx, ctx.foeIndex);
	}
	// HasGuaranteedTargetStatDrop (Bulldoze, Icy Wind, Snarl...)
	function hasGuaranteedTargetStatDrop(b, m) {
		if (sheerForceRemovesEffects(b, m)) return false;
		return m.ae.some(function (e) {
			if (e[2] || !isEffectGuaranteed(b, e)) return false;
			return /^(ATK|DEF|SPD|SP_ATK|SP_DEF|ACC|EVS)_MINUS_[12]$/.test(e[0]) || e[0] === 'DEF_SPDEF_DOWN' || e[0] === 'ATK_DEF_DOWN';
		});
	}
	// IsMoveCloseToBestDamage: gli effetti aggiuntivi contano solo se la mossa manda KO
	// quasi in fretta quanto la migliore.
	// GetBestNoOfHitsToKO: meno colpi per il KO tra le mosse d'attacco dell'AI (0 se nessuna fa danno).
	function bestNoOfHitsToKO(ctx) {
		var best = 0;
		ctx.ai.moves.forEach(function (x) {
			if (!x || !x.power) return;
			var h = aiHitsToKO(ctx, x);
			if (h && (!best || h < best)) best = h;
		});
		return best;
	}
	function isMoveCloseToBestDamage(ctx, m) {
		var hits = aiHitsToKO(ctx, m);
		if (!hits) return false;
		var best = bestNoOfHitsToKO(ctx);
		if (best <= 2) return hits <= best;
		return hits <= best + Math.max(1, Math.floor(best / 4));
	}
	// GetBestDmgOfCategory (cat vuota = qualsiasi categoria)
	function bestDmgOfCategory(moves, cat) {
		var best = 0;
		moves.forEach(function (x) {
			if (!x || !x.power || (cat && x.category !== cat)) return;
			if (x.dmg.med > best) best = x.dmg.med;
		});
		return best;
	}
	// IsSelfBoostSignificant: un boost su un colpo piu debole vale se fa KO prima, supera in
	// velocita o fa reggere un colpo in piu.
	function isSelfBoostSignificant(ctx, m, stat, stages) {
		var ai = ctx.ai, pl = ctx.player;
		var oldStage = ai.stages[stat], newStage = Math.min(12, oldStage + stages);
		if (newStage === oldStage) return false;
		switch (stat) {
		case 'spe':
			if (ctx.trickRoom || hasSpeedControlMove(pl)) return false;
			return ai.speed < pl.speed && applyStageChange(ai.speed, oldStage, newStage) >= pl.speed;
		case 'atk': case 'spa':
			var bestDmg = bestDmgOfCategory(ai.moves, '');
			var boosted = applyStageChange(bestDmgOfCategory(ai.moves, stat === 'atk' ? 'P' : 'X'), oldStage, newStage);
			var moveDmg = m.dmg.med;
			if (!bestDmg || !boosted || moveDmg >= pl.hp) return false;
			return 1 + hitsToKO(boosted, pl.hp - moveDmg) <= hitsToKO(bestDmg, pl.hp);
		case 'def': case 'spd':
			var phys = stat === 'def';
			var incoming = bestDmgOfCategory(movesOf(pl), phys ? 'P' : 'X');
			var other = bestDmgOfCategory(movesOf(pl), phys ? 'X' : 'P');
			if (!incoming) return false;
			var reduced = applyStageChange(incoming, newStage, oldStage);
			return hitsToKO(Math.max(reduced, other), ai.hp) > hitsToKO(Math.max(incoming, other), ai.hp);
		}
		return false;
	}
	// IsEffectWorthWeakerHit
	var BOOST_STAT = {ATK: 'atk', DEF: 'def', SPD: 'spe', SP_ATK: 'spa', SP_DEF: 'spd'};
	function isEffectWorthWeakerHit(ctx, m, e) {
		if (e[0] === 'THROAT_CHOP') {
			var best = bestDmgMove(ctx.player);
			return !!best && !!best.flags.sound;
		}
		if (!e[2] || hasAbility(ctx.ai, 'contrary')) return false;
		var up = /^(ATK|DEF|SPD|SP_ATK|SP_DEF)_PLUS_([12])$/.exec(e[0]);
		return !!up && isSelfBoostSignificant(ctx, m, BOOST_STAT[up[1]], +up[2]);
	}
	// ShouldUseCounterMove: l'attacco migliore noto del bersaglio e della categoria giusta e l'AI lo regge
	function shouldUseCounterMove(ctx, m) {
		var best = bestDmgMove(ctx.player);
		if (!best || best.category !== (m.effect === 'MIRROR_COAT' ? 'X' : 'P')) return false;
		return !canTargetFaintAi(ctx);
	}
	// CalcCritChanceStage come la vede l'AI (Focus Energy, Dragon Cheer e Lucky Chant non sono noti al calc).
	var CRIT_ODDS = [24, 8, 2, 1, 1]; // sGen7CriticalHitOdds (B_CRIT_CHANCE = GEN_LATEST)
	var CRIT_BLOCKED = -1, CRIT_ALWAYS = -2;
	function critStage(ctx, m) {
		var ai = ctx.ai, pl = ctx.player, stage;
		if (m.flags.alwaysCrit || (hasAbility(ai, 'merciless') && (pl.status === 'psn' || pl.status === 'tox'))) {
			stage = CRIT_ALWAYS;
		} else {
			var species = id(ai.name);
			// AI_DecideHoldEffectForTurn: Magic Room e Klutz annullano l'effetto dello strumento
			var hold = (ctx.magicRoom || hasAbility(ai, 'klutz')) ? '' : ai.hold;
			stage = (m.crit || 0) + (hasAbility(ai, 'superluck') ? 1 : 0);
			if (hold === 'SCOPE_LENS') stage += 1;
			else if (hold === 'LUCKY_PUNCH' && species === 'chansey') stage += 2;
			else if (hold === 'LEEK' && (/^farfetchd/.test(species) || species === 'sirfetchd')) stage += 2;
			stage = Math.min(stage, CRIT_ODDS.length - 1);
		}
		// Custom (commit 57284265b5): Leaf Guard blocca i brutti colpi come Battle/Shell/Magma Armor
		if (['battlearmor', 'shellarmor', 'magmaarmor', 'leafguard'].indexOf(pl.ability) >= 0) return CRIT_BLOCKED;
		return stage;
	}
	function shouldLowerSpAtk(ctx, m) {
		var pl = ctx.player;
		if (killFirst(ctx, m)) return false;
		return pl.stages.spa > 4 && hasMoveWithCategory(pl, 'X') && NO_DROP_ABILITIES.indexOf(pl.ability) < 0 && pl.hold !== 'CLEAR_AMULET';
	}
	function shouldLowerSpDef(ctx, m) {
		var pl = ctx.player;
		if (killFirst(ctx, m)) return false;
		return pl.stages.spd > 4 && hasMoveWithCategory(ctx.ai, 'X') && NO_DROP_ABILITIES.indexOf(pl.ability) < 0 && pl.hold !== 'CLEAR_AMULET';
	}
	function shouldLowerAccuracy(ctx, m) {
		var pl = ctx.player;
		if (killFirst(ctx, m)) return false;
		return NO_DROP_ABILITIES.indexOf(pl.ability) < 0 && ['keeneye', 'mindseye', 'illuminate'].indexOf(pl.ability) < 0 && pl.hold !== 'CLEAR_AMULET';
	}
	function shouldLowerEvasion(ctx, m) {
		var pl = ctx.player;
		if (killFirst(ctx, m)) return false;
		return pl.stages.eva > 6 && NO_DROP_ABILITIES.indexOf(pl.ability) < 0 && pl.hold !== 'CLEAR_AMULET';
	}
	function statCanRise(b, stat) {
		if (b.ability === 'contrary') return b.stages[stat] > 0;
		return b.stages[stat] < 12;
	}

	// --- stati non volatili -------------------------------------------------------------------
	function hasStatus(b) { return !!b.status; }
	function safeguardMisty(ctx, b) { return terrainAffects(ctx, b, 'Misty'); }
	function canBePoisoned(ctx, atk, def) {
		if (hasStatus(def) || safeguardMisty(ctx, def)) return false;
		if ((isType(def, 'Poison') || isType(def, 'Steel')) && !hasAbility(atk, 'corrosion')) return false;
		if (['immunity', 'pastelveil', 'comatose', 'purifyingsalt'].indexOf(def.ability) >= 0) return false;
		if (hasAbility(def, 'leafguard') && isWeather(ctx, SUN) && def.hold !== 'UTILITY_UMBRELLA') return false;
		return true;
	}
	function canBeBurned(ctx, def) {
		if (hasStatus(def) || safeguardMisty(ctx, def) || isType(def, 'Fire')) return false;
		// Custom (Smeragis): Aqua Ring blocks burns like Water Veil, even against Mold Breaker
		var defSide = def.side === 'ai' ? ctx.aiSide : ctx.playerSide;
		if (defSide && defSide.isAquaRing) return false;
		if (['waterveil', 'waterbubble', 'thermalexchange', 'comatose', 'purifyingsalt'].indexOf(def.ability) >= 0) return false;
		if (hasAbility(def, 'leafguard') && isWeather(ctx, SUN) && def.hold !== 'UTILITY_UMBRELLA') return false;
		return true;
	}
	function canBeParalyzed(ctx, def) {
		if (hasStatus(def) || safeguardMisty(ctx, def) || isType(def, 'Electric')) return false;
		if (['limber', 'comatose', 'purifyingsalt'].indexOf(def.ability) >= 0) return false;
		if (hasAbility(def, 'leafguard') && isWeather(ctx, SUN) && def.hold !== 'UTILITY_UMBRELLA') return false;
		return true;
	}
	function canBeSlept(ctx, def) {
		if (hasStatus(def) || safeguardMisty(ctx, def) || terrainAffects(ctx, def, 'Electric')) return false;
		if (['insomnia', 'vitalspirit', 'sweetveil', 'comatose', 'purifyingsalt'].indexOf(def.ability) >= 0) return false;
		if (hasAbility(def, 'leafguard') && isWeather(ctx, SUN) && def.hold !== 'UTILITY_UMBRELLA') return false;
		return true;
	}
	function canBeFrozen(ctx, def) {
		if (hasStatus(def) || safeguardMisty(ctx, def) || isType(def, 'Ice')) return false;
		if (['magmaarmor', 'comatose', 'purifyingsalt'].indexOf(def.ability) >= 0) return false;
		if (isWeather(ctx, SUN)) return false;
		return true;
	}
	// Custom (commit c564433c49): GetAllyChosenMove / GetAllyChosenTarget sono la mossa e il bersaglio che
	// l'alleato ha gia scelto in QUESTO turno (gAiBattleData->chosenTarget): sceglie prima P2 (battler 1),
	// quindi P4 vede la scelta di P2 e P2 non vede nulla. ctx.partnerTarget = indice in foes del bersaglio.
	function partnerAimsHere(ctx) {
		return !!ctx.partnerMove && !ctx.isPartnerTarget && ctx.partnerTarget !== null && ctx.partnerTarget === ctx.foeIndex;
	}
	// DoesPartnerHaveSameMoveEffect: stesso effetto sullo stesso bersaglio
	function partnerSameEffect(ctx, m) { return partnerAimsHere(ctx) && ctx.partnerMove.effect === m.effect; }
	// PartnerMoveIsSameAsAttacker: stessa mossa sullo stesso bersaglio
	function partnerSameMove(ctx, m) { return partnerAimsHere(ctx) && ctx.partnerMove.id === m.id; }
	// PartnerHasSameMoveEffectWithoutTarget: stesso effetto, bersaglio qualsiasi
	function partnerSameEffectAnyTarget(ctx, m) { return !!ctx.partnerMove && ctx.partnerMove.effect === m.effect; }
	// PartnerMoveEffectIsStatusSameTarget: l'alleato da gia uno stato a questo bersaglio (anche Yawn / Hoarfrost)
	function partnerStatusesTarget(ctx) {
		var pm = ctx.partnerMove;
		return partnerAimsHere(ctx) && (['POISON', 'TOXIC', 'SLEEP', 'PARALYSIS', 'BURN', 'FREEZE_OR_FROSTBITE'].indexOf(pm.nvs) >= 0
			|| pm.effect === 'YAWN' || pm.effect === 'HOARFROST');
	}
	function aiCanPoison(ctx, m) { return canBePoisoned(ctx, ctx.ai, ctx.player) && effectiveness(ctx, m) !== 0 && !partnerStatusesTarget(ctx); }
	function aiCanParalyze(ctx, m) { return canBeParalyzed(ctx, ctx.player) && effectiveness(ctx, m) !== 0 && !partnerStatusesTarget(ctx); }
	function aiCanBurn(ctx, m) { return canBeBurned(ctx, ctx.player) && effectiveness(ctx, m) !== 0 && !partnerStatusesTarget(ctx); }
	function aiCanSleep(ctx) { return canBeSlept(ctx, ctx.player) && !partnerStatusesTarget(ctx); }
	function aiCanFrostbite(ctx, m) { return canBeFrozen(ctx, ctx.player) && effectiveness(ctx, m) !== 0 && !partnerStatusesTarget(ctx); }
	function aiCanConfuse(ctx, m) {
		var pl = ctx.player;
		if (hasAbility(pl, 'owntempo') && !moldBreaker(ctx.ai)) return false;
		if (terrainAffects(ctx, pl, 'Misty')) return false;
		if (m && partnerSameEffect(ctx, m)) return false;
		return true;
	}

	// --- Follow Me / Helping Hand (Custom, commit c564433c49) ---
	var PARTNER_NOT_THREATENED = 0, PARTNER_SLOW_KO = 1, PARTNER_FAST_KO = 2;
	// IsFoeRedirectProof: Follow Me / Rage Powder non attirano gli attacchi di questo avversario
	function isFoeRedirectProof(foe, m) {
		if (hasAbility(foe, 'stalwart') || hasAbility(foe, 'propellertail')) return true;
		if (m.flags.powder && (isType(foe, 'Grass') || hasAbility(foe, 'overcoat') || foe.hold === 'SAFETY_GOGGLES')) return true;
		return isIncapacitated(foe);
	}
	function isSpreadMove(m) { return !!m && (m.target === 'BOTH' || m.target === 'FOES_AND_ALLY'); }
	// IsMoveBoostedByHelpingHand: alza la potenza, quindi i danni fissi non guadagnano nulla
	var HH_UNBOOSTED = ['LEVEL_DAMAGE', 'PSYWAVE', 'FIXED_DAMAGE_ARG', 'SUPER_FANG', 'GUARDIAN_OF_ALOLA', 'ENDEAVOR',
		'FINAL_GAMBIT', 'OHKO', 'BIDE', 'COUNTER', 'MIRROR_COAT', 'METAL_BURST'];
	function isMoveBoostedByHelpingHand(m) { return !!m && m.category !== 'S' && HH_UNBOOSTED.indexOf(m.effect) < 0; }
	// GetWhichBattlerFasterArgs(a, b, ...) >= 0: a si muove prima o pareggia
	function movesFirstOrTies(ctx, a, aPrio, b, bPrio) {
		if (aPrio !== bPrio) return aPrio > bPrio;
		if (a.hold === 'LAGGING_TAIL' && b.hold !== 'LAGGING_TAIL') return false;
		if (a.hold !== 'LAGGING_TAIL' && b.hold === 'LAGGING_TAIL') return true;
		if (hasAbility(a, 'stall') && !hasAbility(b, 'stall')) return false;
		if (!hasAbility(a, 'stall') && hasAbility(b, 'stall')) return true;
		return fasterBySpeed(ctx, a, b, true);
	}
	// L'attacco gia scelto dall'alleato manda KO l'avversario fi (bersaglio scelto o mossa ad area)
	function partnerChosenMoveKOs(ctx, fi) {
		var pm = ctx.partnerMove, f = ctx.foes[fi];
		if (!pm || pm.category === 'S' || !f) return false;
		if (ctx.partnerTarget !== fi && !isSpreadMove(pm)) return false;
		return (f.allyAtk[pm.index] || NO_DMG).med >= f.ctx.player.hp;
	}
	// GetPartnerKOThreat: l'avversario fi manda KO l'alleato prima (FAST) o dopo (SLOW) che si muova.
	// redirectableOnly: solo gli attacchi a bersaglio singolo che Follow Me puo attirare.
	function partnerKOThreat(ctx, fi, redirectableOnly) {
		var f = ctx.foes[fi], ally = ctx.ally;
		if (!f || !ally || !ctx.allyAlive) return PARTNER_NOT_THREATENED;
		var foe = f.ctx.player, pm = ctx.partnerMove;
		var allyPrio = pm ? movePriority(ally, pm) : 0;
		var threat = PARTNER_NOT_THREATENED;
		var list = movesOf(foe);
		for (var k = 0; k < list.length; k++) {
			var x = list[k];
			if (x.category === 'S') continue;
			if (redirectableOnly && (x.target !== 'SELECTED' || x.effect === 'SNIPE_SHOT' || x.effect === 'SKY_DROP')) continue;
			if ((f.vsAlly[x.index] || NO_DMG).med < ally.hp || canEndureHit(ctx, foe, ally, x)) continue;
			if (movesFirstOrTies(ctx, foe, movePriority(foe, x), ally, allyPrio)) return PARTNER_FAST_KO;
			threat = PARTNER_SLOW_KO;
		}
		// Un KO lento non conta se l'attacco gia scelto dall'alleato manda KO quell'avversario prima
		if (threat === PARTNER_SLOW_KO && partnerChosenMoveKOs(ctx, fi)) return PARTNER_NOT_THREATENED;
		return threat;
	}
	// CanFollowMeStopSlowKO: l'AI ha Follow Me / Rage Powder e salverebbe l'alleato da un KO lento
	function canFollowMeStopSlowKO(ctx) {
		return ctx.ai.moves.some(function (x) {
			if (!x || x.effect !== 'FOLLOW_ME' || x.target !== 'USER') return false;
			return [0, 1].some(function (k) {
				return ctx.foes[k] && !isFoeRedirectProof(ctx.foes[k].ctx.player, x) && partnerKOThreat(ctx, k, true) === PARTNER_SLOW_KO;
			});
		});
	}
	// AI_GetHelpingHandScore: bonus se la spinta trasforma un colpo dell'alleato in un KO su questo avversario
	function helpingHandScore(ctx) {
		var ally = ctx.ally, pm = ctx.partnerMove, fi = ctx.foeIndex;
		if (!ctx.doubles || !ally || !ctx.allyAlive || ctx.isPartnerTarget || fi === null || fi === undefined || !ctx.foes[fi]) return 0;
		// spinta sprecata se un avversario manda KO l'alleato prima che si muova
		if ([0, 1].some(function (k) { return partnerKOThreat(ctx, k, false) === PARTNER_FAST_KO; })) return 0;
		var f = ctx.foes[fi], foe = f.ctx.player, fast = false, slow = false;
		ally.moves.forEach(function (x) {
			if (!isMoveBoostedByHelpingHand(x)) return;
			// se l'alleato ha gia scelto contano solo la sua mossa e il suo bersaglio
			if (pm && (x.index !== pm.index || (!isSpreadMove(x) && ctx.partnerTarget !== fi))) return;
			var dmg = (f.allyAtk[x.index] || NO_DMG).med;
			if (dmg >= foe.hp || Math.floor(dmg * 3 / 2) < foe.hp || canEndureHit(ctx, ally, foe, x)) return;
			if (strikesFirst(ctx, ally, foe, x)) fast = true; else slow = true;
		});
		if (fast) return BEST_EFFECT;
		if (!slow) return 0;
		// a parita con un Follow Me che evita un KO lento all'alleato vince Follow Me
		return canFollowMeStopSlowKO(ctx) ? WEAK_EFFECT : DECENT_EFFECT;
	}
	function aiCanInfatuate(ctx, m) {
		var pl = ctx.player;
		if (effectiveness(ctx, m) === 0 || hasAbility(pl, 'oblivious') || hasAbility(pl, 'aromaveil')) return false;
		if (ctx.ai.gender === pl.gender) return false;
		return true;
	}
	function benefitsFromStatus(b) {
		return ['marvelscale', 'quickfeet', 'magicguard'].indexOf(b.ability) >= 0
			|| (hasAbility(b, 'guts') && hasMoveWithCategory(b, 'P'))
			|| hasMoveWithEffect(b, 'FACADE') || hasMoveWithEffect(b, 'PSYCHO_SHIFT');
	}
	function shouldPoison(ctx) {
		var pl = ctx.player;
		if (canBePoisoned(ctx, ctx.ai, pl) && (benefitsFromStatus(pl) || hasAbility(pl, 'poisonheal')
			|| (hasAbility(pl, 'toxicboost') && hasMoveWithCategory(pl, 'P')))) return false;
		return true;
	}
	function shouldBurn(ctx) {
		var pl = ctx.player;
		if (canBeBurned(ctx, pl) && (benefitsFromStatus(pl) || hasAbility(pl, 'heatproof')
			|| (hasAbility(pl, 'flareboost') && hasMoveWithCategory(pl, 'X')))) return false;
		return true;
	}
	function shouldParalyze(ctx) {
		var pl = ctx.player;
		return !(canBeParalyzed(ctx, pl) && benefitsFromStatus(pl));
	}
	function shouldFrostbite(ctx) { return canBeFrozen(ctx, ctx.player); }
	// Smeragis uses Frostbite instead of Freeze ('frz' = frostbite), which doesn't prevent acting
	function isIncapacitated(b) { return b.status === 'slp' && !hasMoveWithEffect(b, 'SLEEP_TALK'); }
	function secondaryDamage(ctx, b) {
		if (hasAbility(b, 'magicguard')) return 0;
		var dmg = 0;
		// GetPoisonDamage: Poison Heal and Toxic Boost (custom) take no poison damage
		var noPoisonDmg = hasAbility(b, 'poisonheal') || hasAbility(b, 'toxicboost');
		if (b.status === 'psn' && !noPoisonDmg) dmg += Math.floor(b.maxHP / 8);
		if (b.status === 'tox' && !noPoisonDmg) dmg += Math.floor(b.maxHP / 16);
		if (b.status === 'brn' || b.status === 'frz') dmg += Math.floor(b.maxHP / 16);
		var w = weatherActive(ctx);
		if (w === 'SAND' && !isType(b, 'Rock') && !isType(b, 'Ground') && !isType(b, 'Steel')
			&& ['sandveil', 'sandrush', 'sandforce', 'overcoat'].indexOf(b.ability) < 0 && b.hold !== 'SAFETY_GOGGLES') {
			dmg += Math.floor(b.maxHP / 16);
		}
		if (w === 'HAIL' && !isType(b, 'Ice') && ['icebody', 'snowcloak', 'overcoat'].indexOf(b.ability) < 0 && b.hold !== 'SAFETY_GOGGLES') {
			dmg += Math.floor(b.maxHP / 16);
		}
		var side = b.side === 'ai' ? ctx.aiSide : ctx.playerSide;
		if (side && side.isSeeded) dmg += Math.floor(b.maxHP / 8);
		return dmg;
	}
	function willFaintFromSecondary(ctx, b) {
		return secondaryDamage(ctx, b) !== 0 && b.hp <= Math.max(1, Math.floor(b.maxHP / 16));
	}

	// --- abilita che bloccano / assorbono (CanAbilityBlockMove / CanAbilityAbsorbMove) ---------
	function abilityBlocksMove(ctx, m) {
		var pl = ctx.player;
		if (m.partnerBlocked) return true; // Dazzling e simili sul compagno del bersaglio (vedi isPartnerPriorityBlocked)
		if (moldBreaker(ctx.ai)) return false;
		switch (pl.ability) {
		case 'soundproof': return !!m.flags.sound;
		case 'bulletproof': return !!m.flags.ballistic;
		case 'dazzling':
		case 'queenlymajesty':
		case 'armortail': return movePriority(ctx.ai, m) > 0;
		case 'goodasgold': return m.category === 'S' && ['USER', 'OPPONENTS_FIELD', 'ALL_BATTLERS', 'USER_AND_ALLY'].indexOf(m.target) < 0;
		case 'windrider': return !!m.flags.wind;
		}
		return false;
	}
	function abilityAbsorbsMove(ctx, m) {
		var pl = ctx.player;
		if (moldBreaker(ctx.ai)) return false;
		var t = m.type;
		switch (pl.ability) {
		case 'voltabsorb': case 'motordrive': case 'lightningrod': return t === 'Electric';
		case 'waterabsorb': case 'dryskin': case 'stormdrain': return t === 'Water';
		case 'flashfire': case 'wellbakedbody': return t === 'Fire';
		case 'sapsipper': return t === 'Grass';
		case 'eartheater': return t === 'Ground';
		}
		return false;
	}
	function targetsUser(m) { return m.target === 'USER' || m.target === 'ALL_BATTLERS'; }
	// Ai_IsPriorityBlocked / CanAbilityBlockMove (rh-hideout#7698): in doppio Dazzling, Queenly Majesty e
	// Armor Tail del compagno del bersaglio bloccano le mosse con priorita (abilita ipotizzata per il turno).
	function isPartnerPriorityBlocked(ctx, m, partnerAbility) {
		if (!ctx.doubles || ctx.isPartnerTarget || !partnerAbility || targetsUser(m)) return false;
		if (['dazzling', 'queenlymajesty', 'armortail'].indexOf(partnerAbility) < 0) return false;
		return movePriority(ctx.ai, m) > 0 && !ignoresAbilityChecks(ctx.ai, m);
	}

	// ---------------------------------------------------------------------------------------
	// Punteggio
	// ---------------------------------------------------------------------------------------
	function Scorer(ctx, rng, trace) {
		this.ctx = ctx;
		this.rng = rng;
		this.trace = trace;
	}

	Scorer.prototype.rand = function () { return this.rng.u16(); };
	// AI_RandLessThan: (Random() % 0xFF) < val
	Scorer.prototype.randLessThan = function (val) { return (this.rand() % 0xFF) < val; };

	Scorer.prototype.log = function (m, delta, reason) {
		if (this.trace && delta) {
			this.trace[m.index].push((delta > 0 ? '+' : '') + delta + ' ' + reason);
		}
	};

	// AI_CheckBadMove (solo i casi rilevanti in singolo)
	Scorer.prototype.checkBadMove = function (m, score) {
		var ctx = this.ctx, ai = ctx.ai, pl = ctx.player, self = this;
		if (ctx.isPartnerTarget) return score;
		var eff = effectiveness(ctx, m);
		var e = m.effect;
		function adj(v, why) { score += v; self.log(m, v, why); }

		if (m.flags.powder && (isType(pl, 'Grass') || hasAbility(pl, 'overcoat') || pl.hold === 'SAFETY_GOGGLES')) { adj(-10, 'powder move, target immune'); return score; }
		if (m.effect === 'TWO_TURNS_ATTACK' || m.effect === 'SOLAR_BEAM') {
			if (isTwoTurn(ctx, m) && canTargetFaintAi(ctx)) { adj(-10, 'two-turn move while AI can be KOed'); return score; }
		}
		// "Don't setup into expected Focus Punch" (STATUS_MOVE_FOCUS_PUNCH_CHANCE 50%). Se un Boss prevede
		// proprio Focus Punch la ROM salta la penalita (condizione sulla mossa prevista).
		if (m.category === 'S' && m.nvs !== 'SLEEP') {
			var plBest = bestDmgMove(pl), plPred = predictedMove(pl);
			if (plBest && plBest.effect === 'FOCUS_PUNCH' && !(plPred && plPred.effect === 'FOCUS_PUNCH') && this.rand() % 100 < 50) {
				adj(-20, 'target\'s best attack is Focus Punch (50%)'); return score;
			}
		}
		if ((m.type === 'Fire' && m.power) && eff < 2 && pl.status === 'frz') {
			if (ai.moves.some(function (x) { return x && x.type !== 'Fire' && x.power; })) adj(-1, 'would thaw the target');
		}
		if (eff === 0) { adj(-20, m.wideGuarded ? 'blocked by the predicted Wide Guard' : 'no effect (type immunity)'); return score; }
		if (eff < 0.5 && ['FIXED_DAMAGE_ARG', 'LEVEL_DAMAGE', 'PSYWAVE', 'OHKO', 'BIDE', 'SUPER_FANG', 'ENDEAVOR', 'COUNTER', 'MIRROR_COAT', 'METAL_BURST', 'FINAL_GAMBIT'].indexOf(e) < 0) {
			adj(-10, '0.25x effectiveness'); return score;
		}

		var abilityDef = moldBreaker(ai) ? '' : pl.ability;
		if (!targetsUser(m)) {
			if (abilityBlocksMove(ctx, m)) { adj(-20, 'blocked by target ability'); return score; }
			if (abilityAbsorbsMove(ctx, m)) { adj(-20, 'absorbed by target ability'); return score; }
			switch (abilityDef) {
			case 'magicguard':
				if (e === 'LEECH_SEED') adj(-5, 'Magic Guard');
				if (e === 'CURSE' && isType(ai, 'Ghost')) adj(-5, 'Magic Guard');
				if (['POISON', 'TOXIC', 'BURN', 'FREEZE_OR_FROSTBITE'].indexOf(m.nvs) >= 0) adj(-5, 'Magic Guard');
				break;
			case 'wonderguard':
				if (eff < 2) { adj(-20, 'Wonder Guard'); return score; }
				break;
			case 'justified':
				if (m.type === 'Dark' && m.category !== 'S') { adj(-10, 'Justified'); return score; }
				break;
			case 'rattled':
				if (m.category !== 'S' && ['Dark', 'Ghost', 'Bug'].indexOf(m.type) >= 0) { adj(-10, 'Rattled'); return score; }
				break;
			case 'sweetveil':
				if (m.nvs === 'SLEEP') { adj(-10, 'Sweet Veil'); return score; }
				break;
			case 'flowerveil':
				if (isType(pl, 'Grass') && m.nvs) { adj(-10, 'Flower Veil'); return score; }
				break;
			case 'magicbounce':
				if (m.flags.magicCoat) { adj(-20, 'Magic Bounce'); return score; }
				break;
			case 'contrary':
				if (STAT_DOWN_EFFECTS[e]) { adj(-20, 'Contrary'); return score; }
				break;
			case 'comatose':
				if (m.nvs) { adj(-10, 'Comatose'); return score; }
				break;
			case 'leafguard':
				if (isWeather(ctx, SUN) && pl.hold !== 'UTILITY_UMBRELLA' && m.nvs) { adj(-10, 'Leaf Guard'); return score; }
				break;
			}
			if (isType(pl, 'Dark') && hasAbility(ai, 'prankster') && m.category === 'S' && m.target !== 'OPPONENTS_FIELD') { adj(-10, 'Prankster vs Dark type'); return score; }
			if (terrainAffects(ctx, pl, 'Electric') && m.nvs === 'SLEEP') { adj(-20, 'Electric Terrain'); return score; }
			if (terrainAffects(ctx, pl, 'Misty') && (m.nvs || e === 'CONFUSE' || e === 'SWAGGER' || e === 'FLATTER')) { adj(-20, 'Misty Terrain'); return score; }
			if (terrainAffects(ctx, ai, 'Psychic') && movePriority(ai, m) > 0) { adj(-20, 'Psychic Terrain'); return score; }
		}

		if (isWeather(ctx, PRIMAL)) {
			if (['SUNNY_DAY', 'RAIN_DANCE', 'HAIL', 'SNOWSCAPE', 'SANDSTORM'].indexOf(e) >= 0) { adj(-30, 'primal weather'); return score; }
			if (m.category !== 'S') {
				if (isWeather(ctx, ['SUN_PRIMAL']) && m.type === 'Water') { adj(-30, 'harsh sunshine'); return score; }
				if (isWeather(ctx, ['RAIN_PRIMAL']) && m.type === 'Fire') { adj(-30, 'heavy rain'); return score; }
			}
		}

		var phys = hasMoveWithCategory(ai, 'P'), spec = hasMoveWithCategory(ai, 'X');
		switch (e) {
		case 'EXPLOSION':
			// Custom (commit 3bc6906e18): con HP Aware niente -2, decide il tiro sui PS in AI_HPAware
			if ((hasAbility(ai, 'damp') || hasAbility(pl, 'damp')) && !moldBreaker(ai)) adj(-10, 'Damp on field');
			else if (ctx.aiPartyLeft === 0) adj(ctx.playerPartyLeft ? -10 : -1, 'AI\'s last Pokemon');
			break;
		case 'ATTACK_UP': case 'ATTACK_UP_2': case 'ATTACK_UP_USER_ALLY':
			if (!statCanRise(ai, 'atk') || !phys) adj(-10, 'Atk maxed / no physical move');
			break;
		case 'DEFENSE_UP': case 'DEFENSE_UP_2': case 'DEFENSE_UP_3': case 'DEFENSE_CURL':
			if (!statCanRise(ai, 'def')) adj(-10, 'Def maxed');
			break;
		case 'SPECIAL_ATTACK_UP': case 'SPECIAL_ATTACK_UP_2': case 'SPECIAL_ATTACK_UP_3':
			if (!statCanRise(ai, 'spa') || !spec) adj(-10, 'SpA maxed / no special move');
			break;
		case 'SPECIAL_DEFENSE_UP': case 'SPECIAL_DEFENSE_UP_2':
			if (!statCanRise(ai, 'spd')) adj(-10, 'SpD maxed');
			break;
		case 'EVASION_UP': case 'EVASION_UP_2': case 'MINIMIZE':
			if (!statCanRise(ai, 'eva')) adj(-10, 'evasion maxed');
			break;
		case 'COSMIC_POWER':
			if (!statCanRise(ai, 'def')) adj(-10, 'Def maxed'); else if (!statCanRise(ai, 'spd')) adj(-8, 'SpD maxed');
			break;
		case 'BULK_UP':
			if (!statCanRise(ai, 'atk') || !phys) adj(-10, 'Atk maxed / no physical move'); else if (!statCanRise(ai, 'def')) adj(-8, 'Def maxed');
			break;
		case 'CALM_MIND':
			if (!statCanRise(ai, 'spa')) adj(-10, 'SpA maxed'); else if (!statCanRise(ai, 'spd')) adj(-8, 'SpD maxed');
			break;
		case 'DRAGON_DANCE':
			if (!statCanRise(ai, 'atk') || !phys) adj(-10, 'Atk maxed / no physical move'); else if (!statCanRise(ai, 'spe')) adj(-8, 'Spe maxed');
			break;
		case 'QUIVER_DANCE': case 'GEOMANCY':
			if (hasAbility(pl, 'unaware')) adj(-10, 'Unaware');
			if (ai.stages.spa >= 12 || !spec) adj(-10, 'SpA maxed / no special move');
			else if (!statCanRise(ai, 'spe')) adj(-8, 'Spe maxed');
			else if (!statCanRise(ai, 'spd')) adj(-6, 'SpD maxed');
			break;
		case 'SHIFT_GEAR':
			if (!statCanRise(ai, 'atk') || !phys) adj(-10, 'Atk maxed'); else if (!statCanRise(ai, 'spe')) adj(-8, 'Spe maxed');
			break;
		case 'SHELL_SMASH':
			if (hasAbility(ai, 'contrary')) {
				if (!statCanRise(ai, 'def')) adj(-10, 'Contrary'); else if (!statCanRise(ai, 'spd')) adj(-8, 'Contrary');
			} else if (!statCanRise(ai, 'atk') || !phys) adj(-10, 'Atk maxed / no physical move');
			else if (!statCanRise(ai, 'spa') || !spec) adj(-8, 'SpA maxed / no special move');
			else if (!statCanRise(ai, 'spe')) adj(-6, 'Spe maxed');
			break;
		case 'GROWTH': case 'ATTACK_SPATK_UP':
			if ((!statCanRise(ai, 'atk') && !statCanRise(ai, 'spa')) || !hasDamagingMove(ai)) adj(-10, 'stats maxed');
			break;
		case 'COIL':
			if (!statCanRise(ai, 'acc')) adj(-10, 'accuracy maxed');
			else if (!statCanRise(ai, 'atk') || !phys) adj(-8, 'Atk maxed');
			else if (!statCanRise(ai, 'def')) adj(-6, 'Def maxed');
			break;
		case 'ATTACK_DOWN': case 'ATTACK_DOWN_2':
			if (!shouldLowerStat(ctx, m, 'atk')) adj(-10, 'can\'t lower Atk');
			break;
		case 'DEFENSE_DOWN': case 'DEFENSE_DOWN_2':
			if (!shouldLowerStat(ctx, m, 'def')) adj(-10, 'can\'t lower Def');
			break;
		case 'SPEED_DOWN': case 'SPEED_DOWN_2':
			if (!shouldLowerStat(ctx, m, 'spe')) adj(-10, 'lowering Spe is useless');
			break;
		case 'SPECIAL_ATTACK_DOWN': case 'SPECIAL_ATTACK_DOWN_2':
			if (!shouldLowerStat(ctx, m, 'spa')) adj(-10, 'can\'t lower SpA');
			break;
		case 'SPECIAL_DEFENSE_DOWN': case 'SPECIAL_DEFENSE_DOWN_2':
			if (!shouldLowerStat(ctx, m, 'spd')) adj(-10, 'can\'t lower SpD');
			break;
		case 'ACCURACY_DOWN': case 'ACCURACY_DOWN_2':
			if (!shouldLowerStat(ctx, m, 'acc')) adj(-10, 'can\'t lower accuracy');
			break;
		case 'EVASION_DOWN': case 'EVASION_DOWN_2': case 'TICKLE':
			if (!shouldLowerStat(ctx, m, 'atk')) adj(-10, 'can\'t lower Atk');
			else if (!shouldLowerStat(ctx, m, 'def')) adj(-8, 'can\'t lower Def');
			break;
		case 'NOBLE_ROAR':
			if (!shouldLowerStat(ctx, m, 'spa')) adj(-10, 'can\'t lower SpA');
			else if (!shouldLowerStat(ctx, m, 'atk')) adj(-8, 'can\'t lower Atk');
			break;
		case 'CAPTIVATE':
			if (ai.gender === pl.gender) adj(-10, 'same gender');
			break;
		case 'HAZE':
			['atk', 'def', 'spe', 'spa', 'spd', 'acc', 'eva'].forEach(function (s) {
				if (ai.stages[s] > 6) adj(-10, 'would reset own boosts');
				if (pl.stages[s] < 6) adj(-10, 'would reset target drops');
			});
			break;
		case 'FOCUS_PUNCH':
			if (hasAbility(pl, 'wonderguard') && eff < 2) adj(-10, 'Wonder Guard');
			if (hasDamagingMove(pl) && !isIncapacitated(pl)) adj(-10, 'would be hit first');
			if (hasMoveWithEffect(ai, 'SUBSTITUTE') && !ctx.aiSide.isSubstitute) adj(-10, 'has Substitute, not active');
			if (hasNvsMove(ai, 'SLEEP') && pl.status !== 'slp') adj(-10, 'has a sleep move');
			break;
		case 'COUNTER': case 'MIRROR_COAT':
			if (isIncapacitated(pl)) adj(-1, 'target incapacitated');
			// Custom (f70fbabf31): fallisce se l'AI va KO prima; altrimenti serve un attacco
			// migliore noto della categoria giusta (la mossa prevista del giocatore e sconosciuta).
			if (canTargetFaintAi(ctx)) adj(-10, 'AI faints before it can counter');
			else if (!shouldUseCounterMove(ctx, m) && !(predictedMove(pl) && predictedMove(pl).category !== 'S')) adj(-10, 'no matching attack to counter');
			break;
		case 'ROAR':
			if (!ctx.playerPartyLeft) adj(-10, 'player has no other Pokemon');
			else if (hasAbility(pl, 'suctioncups')) adj(-10, 'Suction Cups');
			break;
		case 'LIGHT_SCREEN':
			if (ctx.aiSide.isLightScreen) adj(-10, 'Light Screen already up');
			break;
		case 'REFLECT':
			if (ctx.aiSide.isReflect) adj(-10, 'Reflect already up');
			break;
		case 'AURORA_VEIL':
			if (ctx.aiSide.isAuroraVeil || !isWeather(ctx, ['HAIL', 'SNOW'])) adj(-10, 'needs hail/snow');
			break;
		case 'OHKO':
			// B_SHEER_COLD_IMMUNITY = GEN_6 (commit ce82a298a6): i tipi Ghiaccio non sono immuni a Sheer Cold.
			break;
		case 'FOCUS_ENERGY':
			break;
		case 'LASER_FOCUS':
			// Custom (commit 57284265b5): anche Leaf Guard blocca i brutti colpi. Laser Focus gia attivo non modellato.
			if (['shellarmor', 'battlearmor', 'magmaarmor', 'leafguard'].indexOf(pl.ability) >= 0) adj(-8, 'target blocks critical hits');
			break;
		case 'CONFUSE': case 'SWAGGER': case 'FLATTER':
			if (e === 'CONFUSE' && m.target === 'FOES_AND_ALLY' && partnerSameEffectAnyTarget(ctx, m)) adj(-10, 'ally uses the same effect');
			if (!aiCanConfuse(ctx, m)) adj(-10, 'can\'t confuse');
			break;
		case 'NON_VOLATILE_STATUS':
			// rh-hideout#7452 + Custom (c564433c49): l'alleato usa gia lo stesso effetto (sullo stesso bersaglio)
			if (m.target === 'FOES_AND_ALLY' && partnerSameEffectAnyTarget(ctx, m)) adj(-10, 'ally uses the same effect');
			if (partnerSameEffect(ctx, m)) adj(-10, 'ally uses the same effect on this target');
			break;
		case 'SUBSTITUTE':
			// Custom: un Substitute che fallisce deve stare sotto gli attacchi x0.25
			if (ctx.aiSide.isSubstitute) adj(-20, 'Substitute already up');
			else if (ai.hp <= Math.max(1, Math.floor(ai.maxHP / 4))) adj(-20, 'HP too low, fails');
			else if (hasAbility(pl, 'infiltrator')) adj(-8, 'Infiltrator');
			else if (hasMoveWithFlag(pl, 'ignSub') || hasMoveWithFlag(pl, 'sound')) adj(-8, 'player bypasses Substitute');
			break;
		case 'AQUA_RING':
			if (ctx.aiSide.isAquaRing) adj(-10, 'Aqua Ring already active');
			// Custom (Smeragis): Water Veil already gives Aqua Ring's effects
			else if (hasAbility(ai, 'waterveil') && !hasMoveWithEffect(ai, 'BATON_PASS')) adj(-10, 'Water Veil already heals');
			break;
		case 'LEECH_SEED':
			if (ctx.playerSide.isSeeded || isType(pl, 'Grass')) adj(-10, 'already seeded / Grass type');
			else if (partnerSameEffect(ctx, m)) adj(-10, 'ally already seeds this target');
			else if (hasAbility(pl, 'liquidooze')) adj(-3, 'Liquid Ooze');
			break;
		case 'DISABLE': case 'ENCORE': case 'SPITE': case 'MIMIC':
			// Se l'AI e piu veloce serve l'ultima mossa del giocatore (sconosciuta al calc); se e piu
			// lenta basta la mossa prevista, che solo un Boss conosce.
			if ((e === 'DISABLE' && partnerSameEffectAnyTarget(ctx, m)) || (e === 'ENCORE' && partnerSameEffect(ctx, m))) adj(-10, 'ally already uses it');
			else if ((e === 'DISABLE' || e === 'ENCORE') && pl.hold === 'MENTAL_HERB') adj(-10, 'Mental Herb');
			else if (aiIsFaster(ctx, m)) adj(-10, 'no previous player move');
			else if (!predictedMove(pl)) adj(-10, 'no predicted player move');
			break;
		case 'SEMI_INVULNERABLE':
			if (predictedMove(pl) && !aiIsFaster(ctx, m) && predictedMove(pl).effect === 'SEMI_INVULNERABLE') adj(-10, 'target is predicted to go semi-invulnerable first');
			break;
		case 'COPYCAT': // Custom: con una mossa da copiare lo slot e gia valutato come quella mossa
			adj(-10, 'nothing to copy');
			break;
		case 'ME_FIRST':
			if (!predictedMove(pl)) adj(-10, 'no predicted player move');
			else if (!aiIsFaster(ctx, m)) adj(-10, 'target moves first');
			break;
		case 'UPPER_HAND':
			var uhPred = predictedMove(pl), uhPrio = movePriority(pl, uhPred);
			if (!uhPred || uhPred.category === 'S' || !aiIsFaster(ctx, m) || uhPrio < 1 || uhPrio > 3) adj(-10, 'target not predicted to use a priority attack');
			break;
		case 'SNORE': case 'SLEEP_TALK':
			if (ai.status !== 'slp' && !hasAbility(ai, 'comatose')) adj(-10, 'not asleep');
			break;
		case 'CURSE':
			if (isType(ai, 'Ghost')) { if (partnerSameEffect(ctx, m)) adj(-10, 'ally already curses this target'); else if (ai.hpPct <= 50) adj(-6, 'low HP'); }
			else if (!statCanRise(ai, 'atk') || !phys) adj(-10, 'Atk maxed');
			else if (!statCanRise(ai, 'def')) adj(-8, 'Def maxed');
			break;
		case 'SPIKES':
			if ((ctx.playerSide.spikes || 0) >= 3) adj(-10, 'Spikes maxed');
			break;
		case 'STEALTH_ROCK':
			if (ctx.playerSide.isSR) adj(-10, 'Stealth Rock already up');
			break;
		case 'SANDSTORM':
			if (isWeather(ctx, ['SAND'].concat(PRIMAL))) adj(-8, 'weather already active');
			break;
		case 'SUNNY_DAY':
			if (isWeather(ctx, SUN.concat(PRIMAL))) adj(-8, 'weather already active');
			break;
		case 'RAIN_DANCE':
			if (isWeather(ctx, RAIN.concat(PRIMAL))) adj(-8, 'weather already active');
			break;
		case 'HAIL':
			if (isWeather(ctx, ['HAIL'].concat(PRIMAL))) adj(-8, 'weather already active'); else if (isWeather(ctx, ['SNOW'])) adj(-2, 'snow already active');
			break;
		case 'SNOWSCAPE':
			if (isWeather(ctx, ['SNOW'].concat(PRIMAL))) adj(-8, 'weather already active'); else if (isWeather(ctx, ['HAIL'])) adj(-2, 'hail already active');
			break;
		case 'ATTRACT':
			if (!aiCanInfatuate(ctx, m)) adj(-10, 'can\'t infatuate');
			break;
		case 'PARTING_SHOT': case 'BATON_PASS': case 'CHILLY_RECEPTION':
			if (!ctx.aiPartyLeft) adj(-10, 'no Pokemon to switch to');
			else if (e === 'BATON_PASS' && !Object.keys(ai.stages).some(function (s) { return ai.stages[s] > 6; })) adj(-6, 'no boosts to pass');
			else if (e === 'CHILLY_RECEPTION' && isWeather(ctx, ['SNOW'].concat(PRIMAL))) adj(-8, 'snow already active');
			break;
		case 'BELLY_DRUM': case 'FILLET_AWAY':
			if (hasAbility(pl, 'unaware')) adj(-10, 'Unaware');
			if (hasAbility(ai, 'contrary')) adj(-10, 'Contrary'); else if (ai.hpPct <= 60) adj(-10, 'HP <= 60%');
			break;
		case 'FUTURE_SIGHT':
			adj(GOOD_EFFECT, 'Future Sight');
			break;
		case 'TELEPORT':
			adj(-10, 'Teleport');
			break;
		case 'FIRST_TURN_ONLY':
			if (!ctx.firstTurn) adj(-10, 'not the first turn');
			break;
		case 'FOLLOW_ME':
			// Custom (c564433c49): Follow Me / Rage Powder sono inutili solo se non c'e niente da attirare
			if (m.target === 'USER') {
				var fmPm = ctx.partnerMove, fmMethod = fmPm && fmPm.rom ? fmPm.rom.pm : null;
				if (!ctx.doubles || !ctx.allyAlive) adj(-10, ctx.doubles ? 'no ally on field' : 'useless in singles');
				else if (isFoeRedirectProof(pl, m)) adj(-10, 'target can\'t be redirected');
				else if (fmPm && fmPm.effect === 'FOLLOW_ME') adj(-10, 'ally already redirects');
				else if (fmPm && fmPm.effect === 'PROTECT' && ['WIDE_GUARD', 'QUICK_GUARD', 'CRAFTY_SHIELD'].indexOf(fmMethod) < 0) adj(-10, 'ally is protecting itself');
				break;
			}
			/* falls through */
		case 'HELPING_HAND':
			if (!ctx.doubles || !ctx.allyAlive) adj(-10, ctx.doubles ? 'no ally on field' : 'useless in singles');
			else if (ctx.partnerMove && (ctx.partnerMove.effect === e || ctx.partnerMove.category === 'S')) adj(-10, 'ally uses a status move');
			break;
		case 'TRICK': case 'KNOCK_OFF': case 'CORROSIVE_GAS':
			if (hasAbility(pl, 'stickyhold')) adj(-10, 'Sticky Hold');
			break;
		case 'REST':
			if (!canBeSlept(ctx, ai)) adj(-10, 'can\'t fall asleep');
			/* falls through */
		case 'RESTORE_HP': case 'SOFTBOILED': case 'ROOST':
			if (atMaxHp(ai)) adj(-10, 'full HP'); else if (ai.hpPct >= 90) adj(-9, 'HP >= 90%');
			break;
		case 'MORNING_SUN': case 'SYNTHESIS': case 'MOONLIGHT':
			if (isWeather(ctx, ['RAIN', 'RAIN_PRIMAL', 'SAND', 'HAIL', 'SNOW'])) adj(-3, 'bad weather');
			else if (atMaxHp(ai)) adj(-10, 'full HP'); else if (ai.hpPct >= 90) adj(-9, 'HP >= 90%');
			break;
		case 'RECOIL_IF_MISS':
			if (!hasAbility(ai, 'magicguard') && moveAccuracy(ctx, m) < 75) adj(-6, 'low accuracy');
			break;
		case 'DESTINY_BOND':
			break;
		case 'HEAL_BELL':
			if (!hasStatus(ai)) adj(-10, 'nothing to cure');
			break;
		case 'ENDURE':
			if (ai.hp === 1 || secondaryDamage(ctx, ai)) adj(-10, 'would faint anyway');
			break;
		case 'PROTECT':
			if (['quickguard', 'wideguard', 'craftyshield'].indexOf(m.id) >= 0 && !ctx.doubles) { adj(-10, 'useless in singles'); break; }
			if (m.id === 'matblock' && !ctx.firstTurn) { adj(-10, 'not the first turn'); break; }
			// Custom: Royal Guard always fails right after a successful protect-like move
			if (m.id === 'royalguard' && ctx.protectUses !== 0) { adj(-20, 'Royal Guard can\'t be chained'); break; }
			if (isIncapacitated(pl)) { adj(-10, 'target can\'t act'); break; }
			// Custom (b190a7cf21): B_WIDE_GUARD = GEN_5, so Wide Guard shares Protect's fail chance;
			// Quick Guard and Crafty Shield keep infinite usage
			if (['quickguard', 'craftyshield'].indexOf(m.id) >= 0) break;
			if (secondaryDamage(ctx, ai) >= ai.hp && !['moxie', 'beastboost', 'chillingneigh', 'grimneigh', 'asoneglastrier', 'asonespectrier'].some(function (a) { return hasAbility(pl, a); })) {
				adj(-10, 'would faint after Protect');
			} else if (ctx.protectUses === 1 && this.rand() % 100 < 50) {
				if (ctx.doubles) adj(-10, 'consecutive Protect (50%)');
				else adj(-6, 'consecutive Protect (50%)');
			} else if (ctx.protectUses >= 2) {
				adj(-10, 'consecutive Protect');
			}
			break;
		case 'PSYCH_UP':
			['atk', 'def', 'spe', 'spa', 'spd', 'acc', 'eva'].forEach(function (s) {
				if (ai.stages[s] > 6) adj(-10, 'would lose own boosts');
				if (pl.stages[s] < 6) adj(-10, 'would copy drops');
			});
			break;
		case 'HEALING_WISH': case 'FINAL_GAMBIT':
			if (!ctx.aiPartyLeft || partnerSameEffect(ctx, m)) adj(-10, ctx.aiPartyLeft ? 'ally uses the same effect' : 'last Pokemon');
			break;
		case 'TAUNT':
			if (partnerSameEffect(ctx, m)) adj(-10, 'ally already taunts this target');
			break;
		// Custom (c564433c49): l'alleato ha gia scelto lo stesso effetto / la stessa mossa su questo bersaglio
		case 'MEAN_LOOK':
			if (isType(pl, 'Ghost') || pl.hold === 'SHED_SHELL' || partnerSameEffect(ctx, m)) adj(-10, 'target can escape / ally already traps it');
			break;
		case 'NIGHTMARE':
			if (pl.status !== 'slp' && !hasAbility(pl, 'comatose')) adj(-8, 'target not asleep');
			else if (partnerSameEffect(ctx, m)) adj(-10, 'ally uses the same effect');
			break;
		case 'TORMENT':
			if (partnerSameEffect(ctx, m)) adj(-10, 'ally already torments this target');
			else if (pl.hold === 'MENTAL_HERB') adj(-6, 'Mental Herb');
			break;
		case 'HIT_SWITCH_TARGET':
			if (partnerSameEffect(ctx, m)) adj(-10, 'ally already forces this target out');
			break;
		case 'LOCK_ON':
			if (hasAbility(ai, 'noguard') || hasAbility(pl, 'noguard') || partnerSameEffect(ctx, m)) adj(-10, 'No Guard / ally uses the same effect');
			break;
		case 'MIRACLE_EYE':
			if (pl.stages.eva <= 4 || !isType(pl, 'Dark') || partnerSameEffect(ctx, m)) adj(-9, 'useless');
			break;
		case 'EMBARGO': case 'HEAL_BLOCK': case 'THIRD_TYPE': case 'TELEKINESIS':
			if (partnerSameMove(ctx, m)) adj(-10, 'ally uses the same move on this target');
			break;
		case 'POWDER':
			if (!hasMoveWithType(pl, 'Fire') || partnerSameMove(ctx, m)) adj(-10, 'no Fire move / ally uses it');
			break;
		case 'ELECTRIFY':
			if (!aiIsFaster(ctx, m) || partnerSameMove(ctx, m)) adj(-10, 'AI slower / ally uses it');
			break;
		case 'QUASH':
			if (!ctx.doubles || !aiIsFaster(ctx, m) || partnerSameMove(ctx, m)) adj(-10, 'useless');
			break;
		case 'AFTER_YOU': case 'INSTRUCT':
			// verso un avversario: in doppio sempre -10 (servono sull'alleato)
			adj(-10, 'not on a foe');
			break;
		case 'WISH':
			break;
		case 'YAWN':
			if (!aiCanSleep(ctx)) adj(-10, 'can\'t put to sleep');
			break;
		case 'SKILL_SWAP':
			if (!ai.ability || !pl.ability || pl.hold === 'ABILITY_SHIELD') adj(-10, 'swap impossible');
			break;
		case 'TRICK_ROOM':
			if (ctx.partnerMove && ctx.partnerMove.effect === 'TRICK_ROOM') {
				adj(-10, 'ally already uses Trick Room');
			} else if (ctx.trickRoom) {
				if (aiSideSpeed(ctx) < targetSideSpeed(ctx)) adj(-10, 'keep Trick Room up');
			} else if (aiSideSpeed(ctx) >= targetSideSpeed(ctx)) {
				adj(-10, 'AI already faster');
			}
			break;
		case 'SPEED_SWAP':
			if (ctx.trickRoom && ai.speed <= pl.speed) adj(-10, 'Speed Swap not useful in Trick Room');
			else if (ai.speed >= pl.speed) adj(-10, 'AI already faster');
			break;
		case 'SUCKER_PUNCH':
			// Senza mossa prevista (allenatori normali, primo turno) Sucker Punch viene usato alla cieca.
			if (predictedMove(pl) && (predictedMove(pl).category === 'S' || !aiIsFaster(ctx, m))) adj(-10, 'target predicted to use a status move or to move first');
			break;
		case 'TAILWIND':
			if (ctx.aiSide.isTailwind) adj(-10, 'Tailwind already up');
			else if (ctx.partnerMove && ctx.partnerMove.effect === 'TAILWIND') adj(-10, 'ally already uses Tailwind');
			else if (ctx.trickRoom) adj(-10, 'Tailwind useless in Trick Room');
			break;
		case 'MAGNET_RISE':
			if (ctx.gravity || ai.hold === 'IRON_BALL' || !isGrounded(ctx, ai)) adj(-10, 'not useful');
			break;
		case 'FLAIL':
			if (!aiIsFaster(ctx, m) || ai.hpPct > 50) adj(-4, 'high HP or AI slower');
			break;
		case 'SAFEGUARD':
			break;
		case 'TOXIC_SPIKES':
			if ((ctx.playerSide.toxicSpikes || 0) >= 2) adj(-10, 'Toxic Spikes maxed');
			break;
		case 'STICKY_WEB':
			if (ctx.playerSide.isStickyWeb) adj(-10, 'Sticky Web already up');
			break;
		case 'FORESIGHT':
			if (pl.stages.eva <= 4 || !isType(pl, 'Ghost') || partnerSameEffect(ctx, m)) adj(-9, 'useless');
			break;
		case 'PERISH_SONG':
			if (!ctx.aiPartyLeft && !hasAbility(ai, 'soundproof') && ctx.playerPartyLeft) adj(-10, 'AI\'s last Pokemon');
			if (hasAbility(pl, 'soundproof')) adj(-10, 'Soundproof');
			break;
		case 'STRENGTH_SAP':
			if (hasAbility(pl, 'contrary')) adj(-10, 'Contrary'); else if (!shouldLowerStat(ctx, m, 'atk')) adj(-10, 'can\'t lower Atk');
			break;
		case 'ABSORB':
			if (hasAbility(pl, 'liquidooze')) adj(-6, 'Liquid Ooze');
			break;
		case 'ASSIST':
			if (!ctx.aiPartyLeft) adj(-10, 'no teammates');
			break;
		case 'DO_NOTHING': case 'HOLD_HANDS': case 'CELEBRATE': case 'HAPPY_HOUR':
			adj(-10, 'does nothing');
			break;
		case 'SOAK':
			if ((pl.types.length === 1 && pl.types[0] === 'Water') || partnerSameMove(ctx, m)) adj(-10, 'already pure Water / ally uses it');
			break;
		case 'PAIN_SPLIT':
			break;
		}

		// stati non volatili
		switch (m.nvs) {
		case 'POISON': case 'TOXIC':
			if (!aiCanPoison(ctx, m)) adj(-10, 'can\'t poison');
			if (!shouldPoison(ctx)) adj(-5, 'poison helps the target');
			break;
		case 'SLEEP':
			if (!aiCanSleep(ctx)) adj(-10, 'can\'t put to sleep');
			break;
		case 'PARALYSIS':
			if (!aiCanParalyze(ctx, m)) adj(-10, 'can\'t paralyze');
			if (!shouldParalyze(ctx)) adj(-5, 'paralysis helps the target');
			break;
		case 'BURN':
			if (!aiCanBurn(ctx, m)) adj(-10, 'can\'t burn');
			if (!shouldBurn(ctx)) adj(-5, 'burn helps the target');
			break;
		case 'FREEZE_OR_FROSTBITE':
			if (!aiCanFrostbite(ctx, m)) adj(-15, 'can\'t freeze');
			else if (!shouldFrostbite(ctx)) adj(-5, 'useless');
			break;
		}

		// strumenti Scelta
		if (/^CHOICE_/.test(ai.hold) && !ctx.magicRoom) {
			if (targetsUser(m) && ['DESTINY_BOND', 'WISH', 'HEALING_WISH'].indexOf(e) < 0 && !(e === 'AURORA_VEIL' && isWeather(ctx, ['SNOW', 'HAIL']))) {
				adj(-30, 'Choice item + self-target move');
			} else if (m.category === 'S' && !ctx.aiPartyLeft) {
				adj(-30, 'Choice item + status move');
			}
		}

		if (score < 0) score = 0;
		return score;
	};

	function isTwoTurn(ctx, m) {
		if (m.effect !== 'SOLAR_BEAM' && m.effect !== 'TWO_TURNS_ATTACK') return false;
		if (ctx.ai.hold === 'POWER_HERB') return false;
		if (m.effect === 'SOLAR_BEAM' && isWeather(ctx, SUN)) return false;
		if (m.flags.wind && ctx.aiSide.isTailwind) return false;
		return true;
	}

	// AI_TryToFaint
	Scorer.prototype.tryToFaint = function (m, score) {
		var ctx = this.ctx;
		if (ctx.isPartnerTarget || m.category === 'S') return score;
		if (canIndexMoveFaintTarget(ctx, m) && m.effect !== 'EXPLOSION') {
			if (canIndexMoveGuaranteeFaintTarget(ctx, m)) { score += 1; this.log(m, 1, 'guaranteed KO'); }
			if (aiIsFaster(ctx, m)) { score += FAST_KILL; this.log(m, FAST_KILL, 'KO, AI faster'); }
			else { score += SLOW_KILL; this.log(m, SLOW_KILL, 'KO, AI slower'); }
		} else if (canTargetFaintAi(ctx) && !aiStrictlyFaster(ctx) && movePriority(ctx.ai, m) > 0) {
			score += LAST_CHANCE;
			this.log(m, LAST_CHANCE, 'last chance priority');
		}
		return score;
	};

	// ShouldUseSpreadDamageMove: una mossa che colpisce anche l'alleato (Earthquake, Surf...)
	// viene esclusa dal confronto se lo ferisce troppo (FRIENDLY_FIRE_NORMAL_THRESHOLD = 3),
	// a meno che non mandi KO il bersaglio in un colpo e l'alleato regga almeno 3 colpi.
	var FRIENDLY_FIRE_THRESHOLD = 3;
	function isFriendlyFireRisk(ctx, x, hitsToFaintOpposing) {
		if (!ctx.doubles || !ctx.allyAlive || x.target !== 'FOES_AND_ALLY') return false;
		var partnerHits = hitsToKO((ctx.allyDmg[x.index] || NO_DMG).med, ctx.allyHp);
		return partnerHits !== 0 &&
			!(partnerHits < FRIENDLY_FIRE_THRESHOLD && hitsToFaintOpposing === 1) &&
			partnerHits < FRIENDLY_FIRE_THRESHOLD * 2;
	}

	// AI_CompareDamagingMoves
	Scorer.prototype.compareDamagingMoves = function (m) {
		var ctx = this.ctx, ai = ctx.ai;
		var noOfHits = [], viable = [], twoTurn = [];
		var leastHits = 1000, i;
		for (i = 0; i < 4; i++) {
			var x = ai.moves[i];
			if (x && x.power) {
				noOfHits[i] = aiHitsToKO(ctx, x);
				if (isFriendlyFireRisk(ctx, x, noOfHits[i])) {
					noOfHits[i] = -1;
					if (i === m.index) this.log(m, 0, 'hits ally too hard (friendly fire)');
				} else if (noOfHits[i] < leastHits && noOfHits[i] !== 0) leastHits = noOfHits[i];
				viable[i] = 100;
				twoTurn[i] = isTwoTurn(ctx, x);
			} else {
				noOfHits[i] = -1; viable[i] = 0; twoTurn[i] = false;
			}
		}
		var cur = m.index, multiple = false;
		if (leastHits !== noOfHits[cur]) return 0;
		for (i = 0; i < 4; i++) {
			if (i === cur || noOfHits[cur] !== noOfHits[i]) continue;
			multiple = true;
			if (twoTurn[i] && !twoTurn[cur]) viable[i] -= 3;
			else if (!twoTurn[i] && twoTurn[cur]) viable[cur] -= 3;
			var acc1 = moveAccuracy(ctx, ai.moves[cur]), acc2 = moveAccuracy(ctx, ai.moves[i]);
			if (acc1 > acc2) viable[i] -= 2; else if (acc2 > acc1) viable[cur] -= 2;
			var better = this.whichMoveBetter(ai.moves[cur], ai.moves[i], noOfHits[cur]);
			if (better === 1) viable[i] -= 1; else if (better === -1) viable[cur] -= 1;
		}
		if (!multiple) return BEST_DAMAGE_MOVE;
		var best = 0;
		for (i = 0; i < 4; i++) if (viable[i] > best) best = viable[i];
		return viable[cur] === best ? BEST_DAMAGE_MOVE : 0;
	};

	// Ai_SetMoveAccuracy, con le regole custom della hack (allineate a Cmd_accuracycheck)
	function moveAccuracy(ctx, m) {
		if (!m.accuracy) return 100;
		if (hasAbility(ctx.ai, 'noguard') || hasAbility(ctx.player, 'noguard')) return 100;
		if (m.flags.wind && ctx.aiSide.isTailwind) return 100;
		if (m.flags.sound && m.id !== 'sing' && m.id !== 'grasswhistle') return 100;
		if ((m.id === 'lovelykiss' || m.id === 'sweetkiss') && hasAbility(ctx.ai, 'cutecharm')) return 100;
		// Meteo (AccuracyCalcHelper): Thunder/Hurricane... con la pioggia (non contro Utility Umbrella), Blizzard/Sheer Cold con grandine/neve; Mega Sol ignora il meteo
		if (!hasAbility(ctx.ai, 'megasol')) {
			if (m.flags.rainHit && isWeather(ctx, RAIN) && ctx.player.hold !== 'UTILITY_UMBRELLA') return 100;
			if (m.flags.snowHit && isWeather(ctx, ['HAIL', 'SNOW'])) return 100;
		}
		var acc = m.accuracy;
		// GetTotalAccuracy: Thunder e Hurricane al 50% col sole (non contro Utility Umbrella) o con Mega Sol
		if (m.flags.sun50 && ((isWeather(ctx, SUN) && ctx.player.hold !== 'UTILITY_UMBRELLA') || hasAbility(ctx.ai, 'megasol'))) acc = 50;
		if (hasAbility(ctx.ai, 'compoundeyes')) acc = Math.floor(acc * 1.3);
		if (hasAbility(ctx.ai, 'baddreams') && m.nvs === 'SLEEP') acc = Math.floor(acc * 120 / 100); // custom: mosse che addormentano +20%
		return Math.min(100, acc);
	}

	Scorer.prototype.whichMoveBetter = function (m1, m2, hits) {
		var ctx = this.ctx, ai = ctx.ai, pl = ctx.player;
		if (ai.hold !== 'PROTECTIVE_PADS' && !hasAbility(ai, 'longreach')
			&& (pl.hold === 'ROCKY_HELMET' || hasAbility(pl, 'ironbarbs') || hasAbility(pl, 'roughskin'))) {
			var c1 = !!m1.flags.contact, c2 = !!m2.flags.contact;
			if (c1 && !c2) return -1;
			if (c2 && !c1) return 1;
		}
		var e1 = this.effectInMinus(m1, hits), e2 = this.effectInMinus(m2, hits);
		if (e2 && !e1) return 1;
		if (e1 && !e2) return -1;
		e1 = this.effectInPlus(m1, hits); e2 = this.effectInPlus(m2, hits);
		if (e2 && !e1) return -1;
		if (e1 && !e2) return 1;
		return 0;
	};

	// AI_IsMoveEffectInPlus
	var STAT_OF = {ATK: 'atk', DEF: 'def', SPD: 'spe', SP_ATK: 'spa', SP_DEF: 'spd', EVS: 'eva', ACC: 'acc'};
	Scorer.prototype.effectInPlus = function (m, hits) {
		var ctx = this.ctx, ai = ctx.ai, pl = ctx.player;
		if (sheerForceRemovesEffects(ai, m)) return false;
		switch (m.effect) {
		case 'HIT_ESCAPE':
			if (ctx.aiPartyLeft && this.shouldPivot(m) !== 'DONT') return true;
			break;
		case 'FELL_STINGER':
			if (statCanRise(ai, 'atk') && hits === 1) return true;
			break;
		case 'PURSUIT':
			if (hits === 1) return true;
			break;
		}
		var aiContrary = hasAbility(ai, 'contrary');
		// IsAdditionalEffectBlocked
		var blocked = pl.hold === 'COVERT_CLOAK' || (hasAbility(pl, 'shielddust') && !moldBreaker(ai));
		for (var i = 0; i < m.ae.length; i++) {
			var me = m.ae[i][0], self = !!m.ae[i][2];
			var plus = /^(ATK|DEF|SPD|SP_ATK|SP_DEF|EVS|ACC)_PLUS_[12]$/.exec(me);
			var minus = /^(ATK|DEF|SPD|SP_ATK|SP_DEF|EVS|ACC)_MINUS_[12]$/.exec(me);
			if (self) {
				if (plus && statCanRise(ai, STAT_OF[plus[1]])) return true;
				if (me === 'ALL_STATS_UP' && ['atk', 'def', 'spe', 'spa', 'spd', 'acc', 'eva'].some(function (s) { return statCanRise(ai, s); })) return true;
				// Contrary: i cali su se stessi diventano aumenti
				if (aiContrary) {
					if (minus && statCanRise(ai, STAT_OF[minus[1]])) return true;
					if (me === 'ATK_DEF_DOWN' && (statCanRise(ai, 'atk') || statCanRise(ai, 'def'))) return true;
					if (me === 'DEF_SPDEF_DOWN' && (statCanRise(ai, 'def') || statCanRise(ai, 'spd'))) return true;
				}
			} else {
				if (blocked) continue;
				switch (me) {
				case 'POISON': case 'TOXIC': if (aiCanPoison(ctx, m)) return true; break;
				case 'BURN': if (aiCanBurn(ctx, m)) return true; break;
				case 'FREEZE_OR_FROSTBITE': if (canBeFrozen(ctx, ctx.player)) return true; break;
				case 'PARALYSIS': if (aiCanParalyze(ctx, m)) return true; break;
				case 'CONFUSION': if (aiCanConfuse(ctx)) return true; break;
				case 'FLINCH': if (shouldTryToFlinch(ctx, m)) return true; break;
				default:
					if (minus && shouldLowerStat(ctx, m, STAT_OF[minus[1]]) && hits > 1) return true;
				}
			}
		}
		return false;
	};

	// AI_IsMoveEffectInMinus: un aumento con "self" e un vantaggio, non un difetto (solo con Contrary)
	Scorer.prototype.effectInMinus = function (m, hits) {
		var ctx = this.ctx, ai = ctx.ai, pl = ctx.player;
		switch (m.effect) {
		case 'MAX_HP_50_RECOIL': case 'CHLOROBLAST': case 'MIND_BLOWN': case 'EXPLOSION': case 'FINAL_GAMBIT':
			return true;
		case 'RECOIL': case 'RECOIL_IF_MISS':
			return !hasAbility(ai, 'rockhead') && !hasAbility(ai, 'magicguard');
		}
		var plContrary = hasAbility(pl, 'contrary') && !moldBreaker(ai);
		for (var i = 0; i < m.ae.length; i++) {
			var me = m.ae[i][0], self = !!m.ae[i][2];
			if (/_MINUS_[12]$/.test(me) || me === 'V_CREATE' || me === 'ATK_DEF_DOWN' || me === 'DEF_SPDEF_DOWN') {
				if ((self && !hasAbility(ai, 'contrary')) || (hits > 1 && !self && plContrary)) return true;
			} else if (me === 'RECHARGE') {
				return self;
			} else if (/_PLUS_[12]$/.test(me) || me === 'ALL_STATS_UP') {
				if ((self && hasAbility(ai, 'contrary')) || (hits > 1 && !self && !plContrary)) return true;
			}
		}
		return false;
	};

	function shouldTryToFlinch(ctx, m) {
		var pl = ctx.player;
		if ((!moldBreaker(ctx.ai) && (hasAbility(pl, 'shielddust') || hasAbility(pl, 'innerfocus')))
			|| pl.hold === 'COVERT_CLOAK' || !aiIsFaster(ctx, m)) return 0;
		if (hasAbility(ctx.ai, 'serenegrace') || pl.status === 'par' || (aiIsFaster(ctx, m) && canTargetFaintAi(ctx))) return 2;
		return 0;
	}

	// ShouldPivot (l'AI non prevede cambi del giocatore). In doppio la ROM restituisce sempre DONT_PIVOT.
	Scorer.prototype.shouldPivot = function (m) {
		var ctx = this.ctx, ai = ctx.ai, pl = ctx.player;
		var hasStatBoost = ['atk', 'spa', 'spe'].some(function (s) { return ai.stages[s] > 6; }) || pl.stages.eva >= 9;
		if (ctx.doubles) return 'DONT';
		if (!ctx.aiPartyLeft) return 'CAN_TRY';
		// Custom della hack: se la mossa pivot manda KO la si usa, salvo perdere un boost utile
		// quando anche una mossa non pivot (ne Explosion/Final Gambit) manda KO (OtherNonPivotMoveCanFaintTarget).
		if (canIndexMoveFaintTarget(ctx, m) && !(hasStatBoost && ai.moves.some(function (x) {
			return x && x !== m && SWITCH_OUT_EFFECTS.indexOf(x.effect) < 0 && x.effect !== 'EXPLOSION' && x.effect !== 'FINAL_GAMBIT' && canIndexMoveFaintTarget(ctx, x);
		}))) return 'CAN_TRY';
		var breaker = atMaxHp(pl) &&(pl.hold === 'FOCUS_SASH' || hasAbility(pl, 'sturdy') || hasAbility(pl, 'multiscale') || hasAbility(pl, 'shadowshield'));
		if (aiIsFaster(ctx, m)) {
			if (!canAIFaintTarget(ctx, 0, true)) {
				if (canAIFaintTarget(ctx, 2, true)) {
					if (canTargetFaintAi(ctx)) return 'SHOULD';
					if (m.category !== 'S' && breaker) return 'SHOULD';
				} else if (!hasStatBoost) {
					if (m.category !== 'S' && breaker) return 'SHOULD';
				}
			}
		} else {
			if (canTargetFaintAi(ctx)) return m.effect === 'TELEPORT' ? 'DONT' : 'CAN_TRY';
			if (canTargetFaintAiWithMod(ctx, 0, 2)) {
				if (canAIFaintTarget(ctx, 0, true)) {
					if (!willFaintFromSecondary(ctx, ai)) return 'CAN_TRY';
				} else {
					return 'SHOULD';
				}
			} else if (canAIFaintTarget(ctx, 0, true)) {
				if (!willFaintFromSecondary(ctx, ai) && !hasStatBoost) return 'CAN_TRY';
			} else if (canAIFaintTarget(ctx, 2, true)) {
				if (m.category === 'S' && pl.hold === 'FOCUS_SASH' && atMaxHp(pl)) return 'DONT';
				return 'CAN_TRY';
			} else if (!hasStatBoost) {
				return 'CAN_TRY';
			}
		}
		return 'DONT';
	};
	var SWITCH_OUT_EFFECTS = ['TELEPORT', 'HIT_ESCAPE', 'PARTING_SHOT', 'BATON_PASS', 'CHILLY_RECEPTION', 'SHED_TAIL'];

	// IncreaseStatUpScore(Internal). GetStatBeingChanged: l'enum StatChange viene convertito
	// nella statistica vera prima di leggere statStages (fix della ROM, commit 3bc6906e18).
	var STAT_BEING_CHANGED = {atk: 'atk', def: 'def', spe: 'spe', spa: 'spa', spd: 'spd',
		atk_2: 'atk', def_2: 'def', spe_2: 'spe', spa_2: 'spa', spd_2: 'spd', acc: 'acc', eva: 'eva'};

	Scorer.prototype.statUpScore = function (stat, considerContrary) {
		var ctx = this.ctx, ai = ctx.ai, pl = ctx.player;
		var hits = noOfHitsForTargetToFaintAI(ctx);
		var faster = aiIsFaster(ctx, null);
		var setUp = (hits >= 2 && faster) || (hits >= 3 && !faster) || hits === UNKNOWN_HITS;
		if (!(stat in STAT_BEING_CHANGED)) return 0; // STAT_HP: cambio non valido
		var stage = ai.stages[STAT_BEING_CHANGED[stat]];
		if (considerContrary && hasAbility(ai, 'contrary')) return 0;
		if (hasAbility(pl, 'unaware')) return 0;
		if (stage >= 10) return 0;
		if (ai.hpPct < 70 && hits === UNKNOWN_HITS) return 0;
		if (secondaryDamage(ctx, ai) >= ai.hp) return 0;
		if (hasAbility(pl, 'opportunist')) return 0;
		if (hasMoveWithEffect(pl, 'ENCORE')) return 0;
		if (stage >= 7 && (hasMoveWithEffect(pl, 'HAZE') || hasMoveWithAdditional(pl, 'CLEAR_SMOG') || hasMoveWithAdditional(pl, 'HAZE'))) return 0;
		var physPl = hasMoveWithCategory(pl, 'P'), specPl = hasMoveWithCategory(pl, 'X');
		switch (stat) {
		case 'atk': return hasMoveWithCategory(ai, 'P') && setUp ? DECENT_EFFECT : 0;
		case 'def': return (physPl || !specPl) ? WEAK_EFFECT : 0;
		case 'spe': return ((hits >= 3 && !faster) || hits === UNKNOWN_HITS) ? DECENT_EFFECT : 0;
		case 'spa': return hasMoveWithCategory(ai, 'X') && setUp ? DECENT_EFFECT : 0;
		case 'spd': return (specPl || !physPl) ? WEAK_EFFECT : 0;
		case 'atk_2': return hasMoveWithCategory(ai, 'P') && setUp ? GOOD_EFFECT : 0;
		case 'def_2': return (physPl || !specPl) ? DECENT_EFFECT : 0;
		case 'spe_2': return ((hits >= 3 && !faster) || hits === UNKNOWN_HITS) ? GOOD_EFFECT : 0;
		case 'spa_2': return hasMoveWithCategory(ai, 'X') && setUp ? GOOD_EFFECT : 0;
		case 'spd_2': return (specPl || !physPl) ? DECENT_EFFECT : 0;
		case 'acc': return ai.stages.acc <= 3 ? DECENT_EFFECT : 0;
		case 'eva': return (hits > 3 || hits === UNKNOWN_HITS) ? GOOD_EFFECT : DECENT_EFFECT;
		}
		return 0;
	};

	// ShouldRecover
	Scorer.prototype.shouldRecover = function (m, healPercent) {
		var ctx = this.ctx;
		if (!aiIsFaster(ctx, m)) return false;
		var heal = Math.floor(healPercent * m.dmg.med / 100); // come nel C: percentuale del "danno" della mossa (0 per le cure)
		if (canTargetFaintAi(ctx) && !canTargetFaintAiWithMod(ctx, heal, 0)) return true;
		if (!canTargetFaintAi(ctx) && ctx.ai.hpPct < 60 && (this.rand() % 3)) return true;
		return false;
	};

	// AI_CalcMoveEffectScore (casi principali)
	Scorer.prototype.moveEffectScore = function (m) {
		var ctx = this.ctx, ai = ctx.ai, pl = ctx.player, self = this;
		var score = 0;
		var eff = effectiveness(ctx, m);
		function adj(v, why) { score += v; self.log(m, v, why); }
		var tryFaint = canAIFaintTarget(ctx, 0);

		switch (m.nvs) {
		case 'POISON': case 'TOXIC': this.poisonScore(m, adj, tryFaint); break;
		case 'SLEEP': this.sleepScore(m, adj, tryFaint); break;
		case 'PARALYSIS': this.paralyzeScore(m, adj, tryFaint); break;
		case 'BURN': this.burnScore(m, adj, tryFaint); break;
		case 'FREEZE_OR_FROSTBITE': this.frostbiteScore(m, adj, tryFaint); break;
		}

		var hpAtk = ai.hpPct, hpDef = pl.hpPct;
		switch (m.effect) {
		case 'YAWN': this.sleepScore(m, adj, tryFaint); break;
		case 'ABSORB':
			if (ai.hold === 'BIG_ROOT' && eff >= 1) adj(DECENT_EFFECT, 'Big Root');
			break;
		case 'DREAM_EATER': case 'STRENGTH_SAP':
			if (ai.hold === 'BIG_ROOT') adj(DECENT_EFFECT, 'Big Root');
			break;
		case 'AQUA_RING':
			if (ai.hold === 'BIG_ROOT') adj(DECENT_EFFECT, 'Big Root');
			if (ctx.aiSide.isAquaRing) break;
			// Custom (Smeragis): Aqua Ring cures and blocks burns like Water Veil
			if (ai.status === 'brn') adj(hasMoveWithCategory(ai, 'P') ? GOOD_EFFECT : DECENT_EFFECT, 'cures burn');
			else if ((hasNvsMove(pl, 'BURN') || hasMoveWithAdditional(pl, 'BURN')) && canBeBurned(ctx, ai)) adj(WEAK_EFFECT, 'blocks known burn move');
			break;
		case 'ATTACK_UP': case 'ATTACK_UP_USER_ALLY': adj(this.statUpScore('atk', true), 'Atk boost'); break;
		case 'ATTACK_UP_2': adj(this.statUpScore('atk_2', true), 'Atk +2'); break;
		case 'DEFENSE_UP': case 'DEFENSE_UP_3': adj(this.statUpScore('def', true), 'Def boost'); break;
		case 'DEFENSE_UP_2': adj(this.statUpScore('def_2', true), 'Def +2'); break;
		case 'SPEED_UP': adj(this.statUpScore('spe', true), 'Spe boost'); break;
		case 'SPEED_UP_2': adj(this.statUpScore('spe_2', true), 'Spe +2'); break;
		case 'SPECIAL_ATTACK_UP': adj(this.statUpScore('spa', true), 'SpA boost'); break;
		case 'SPECIAL_ATTACK_UP_2': case 'SPECIAL_ATTACK_UP_3': adj(this.statUpScore('spa_2', true), 'SpA +2'); break;
		case 'SPECIAL_DEFENSE_UP': adj(this.statUpScore('spd', true), 'SpD boost'); break;
		case 'SPECIAL_DEFENSE_UP_2': adj(this.statUpScore('spd_2', true), 'SpD +2'); break;
		case 'ACCURACY_UP': case 'ACCURACY_UP_2': adj(this.statUpScore('acc', true), 'accuracy boost'); break;
		case 'EVASION_UP': case 'EVASION_UP_2': adj(this.statUpScore('eva', true), 'evasion boost'); break;
		case 'ATTACK_DOWN': case 'ATTACK_DOWN_2':
			if (!shouldLowerAttack(ctx, m)) adj(-2, 'Atk drop not useful');
			if (pl.stages.atk < 6) adj(-1, 'Atk already lowered'); else if (hpAtk <= 90) adj(-1, 'AI HP <= 90%');
			if (pl.stages.atk > 3 && !this.randLessThan(50)) adj(-2, 'random (80%)');
			else if (hpDef < 70) adj(-2, 'target HP < 70%');
			break;
		case 'DEFENSE_DOWN': case 'DEFENSE_DOWN_2':
			if (!shouldLowerDefense(ctx, m)) adj(-2, 'Def drop not useful');
			if ((hpAtk < 70 && !this.randLessThan(50)) || (pl.stages.def <= 3 && !this.randLessThan(50))) adj(-2, 'random');
			if (hpDef <= 70) adj(-2, 'target HP <= 70%');
			break;
		case 'SPEED_DOWN': case 'SPEED_DOWN_2':
			// Custom (f70fbabf31): solo se il calo fa superare il bersaglio all'AI o all'alleato
			// e chi ne approfitta sopravvive al turno speso
			var spdStages = m.effect === 'SPEED_DOWN_2' ? 2 : 1;
			if ((shouldLowerSpeed(ctx, m, spdStages) && !canTargetFaintAi(ctx)) ||
				(shouldLowerSpeedForPartner(ctx, spdStages) && !canTargetFaintAlly(ctx))) adj(DECENT_EFFECT, 'Spe drop lets AI/ally outspeed');
			else adj(-3, 'Spe drop not useful');
			break;
		case 'SPECIAL_ATTACK_DOWN': case 'SPECIAL_ATTACK_DOWN_2':
			if (!shouldLowerSpAtk(ctx, m)) adj(-2, 'SpA drop not useful');
			if (pl.stages.spa < 6) adj(-1, 'SpA already lowered'); else if (hpAtk <= 90) adj(-1, 'AI HP <= 90%');
			if (pl.stages.spa > 3 && !this.randLessThan(50)) adj(-2, 'random (80%)');
			else if (hpDef < 70) adj(-2, 'target HP < 70%');
			break;
		case 'SPECIAL_DEFENSE_DOWN': case 'SPECIAL_DEFENSE_DOWN_2':
			if (!shouldLowerSpDef(ctx, m)) adj(-2, 'SpD drop not useful');
			if ((hpAtk < 70 && !this.randLessThan(50)) || (pl.stages.spd <= 3 && !this.randLessThan(50))) adj(-2, 'random');
			if (hpDef <= 70) adj(-2, 'target HP <= 70%');
			break;
		case 'ACCURACY_DOWN': case 'ACCURACY_DOWN_2':
			if (shouldLowerAccuracy(ctx, m)) adj(-2, 'accuracy drop');
			if ((hpAtk < 70 || hpDef < 70) && this.randLessThan(100)) adj(-1, 'random');
			if (pl.stages.acc <= 4 && !this.randLessThan(80)) adj(-2, 'random');
			if ((pl.status === 'psn' || pl.status === 'tox') && !this.randLessThan(70)) adj(DECENT_EFFECT, 'target poisoned (random)');
			if (ctx.playerSide.isSeeded && !this.randLessThan(70)) adj(DECENT_EFFECT, 'target seeded (random)');
			if (hpAtk > 70 || pl.stages.acc < 6) break;
			if (hpAtk < 40 || hpDef < 40 || !this.randLessThan(70)) adj(-2, 'low HP / random');
			break;
		case 'EVASION_DOWN': case 'EVASION_DOWN_2':
			if (!shouldLowerEvasion(ctx, m)) adj(-2, 'evasion drop not useful');
			if ((hpAtk < 70 || pl.stages.eva <= 3) && !this.randLessThan(50)) adj(-2, 'random');
			if (hpDef <= 70) adj(-2, 'target HP <= 70%');
			if (ai.stages.acc < 6) adj(WEAK_EFFECT, 'AI accuracy lowered');
			if (pl.stages.eva < 7 || hasAbility(ai, 'noguard')) adj(-2, 'evasion not raised');
			break;
		case 'ATTACK_ACCURACY_UP':
			adj(this.statUpScore('atk', true), 'Atk boost'); adj(this.statUpScore('acc', true), 'accuracy boost'); break;
		case 'GROWTH': case 'ATTACK_SPATK_UP':
			adj(this.statUpScore('atk', true), 'Atk boost'); adj(this.statUpScore('spa', true), 'SpA boost'); break;
		case 'HAZE':
			adj(Math.min(countPositive(pl), 4), 'clears target boosts'); break;
		case 'ROAR':
			if ((m.flags.sound && hasAbility(pl, 'soundproof')) || hasAbility(pl, 'suctioncups')) break;
			adj(Math.min(countPositive(pl), 4), 'removes target boosts'); break;
		case 'MULTI_HIT': case 'TRIPLE_KICK': case 'POPULATION_BOMB':
			if (m.flags.contact && !hasAbility(ai, 'longreach') && ai.hold !== 'PROTECTIVE_PADS' && !hasAbility(ai, 'magicguard') && pl.hold === 'ROCKY_HELMET') adj(-2, 'Rocky Helmet');
			break;
		case 'RESTORE_HP': case 'SOFTBOILED': case 'ROOST': case 'MORNING_SUN': case 'SYNTHESIS': case 'MOONLIGHT':
			if (this.shouldRecover(m, 50)) adj(GOOD_EFFECT, 'should heal');
			break;
		case 'SHORE_UP':
			if (this.shouldRecover(m, isWeather(ctx, ['SAND']) ? 67 : 50)) adj(DECENT_EFFECT, 'should heal');
			break;
		case 'LIGHT_SCREEN': case 'REFLECT': case 'AURORA_VEIL':
			if (this.shouldSetScreen(m.effect)) {
				adj(BEST_EFFECT, 'screen useful');
				if (ai.hold === 'LIGHT_CLAY') adj(DECENT_EFFECT, 'Light Clay');
			}
			break;
		case 'REST':
			if (!canBeSlept(ctx, ai)) break;
			if (this.shouldRecover(m, 100)) {
				if (ai.hold === 'CURE_SLP' || ai.hold === 'CURE_STATUS' || hasMoveWithEffect(ai, 'SLEEP_TALK') || hasMoveWithEffect(ai, 'SNORE')
					|| hasAbility(ai, 'shedskin') || hasAbility(ai, 'earlybird') || (isWeather(ctx, RAIN) && hasAbility(ai, 'hydration'))) adj(GOOD_EFFECT, 'Rest synergy');
			}
			break;
		case 'FOLLOW_ME':
			// Custom (c564433c49): protegge un alleato che questo avversario puo mandare KO, qualunque cosa faccia l'alleato
			if (ctx.doubles && m.target === 'USER' && !ctx.isPartnerTarget && !isFoeRedirectProof(pl, m)) {
				var fmThreat = partnerKOThreat(ctx, ctx.foeIndex, true);
				if (fmThreat === PARTNER_FAST_KO) adj(GOOD_EFFECT, 'Follow Me: this foe KOs the ally before it moves');
				else if (fmThreat === PARTNER_SLOW_KO) adj(DECENT_EFFECT, 'Follow Me: this foe KOs the ally after it moves');
			}
			break;
		case 'HELPING_HAND':
			// Custom (c564433c49): AI_GetHelpingHandScore
			var hhScore = helpingHandScore(ctx);
			if (hhScore) adj(hhScore, hhScore === BEST_EFFECT ? 'Helping Hand: boosted ally hit KOs first' : 'Helping Hand: boosted ally hit KOs (slower)');
			break;
		case 'FOCUS_ENERGY': case 'LASER_FOCUS':
			if (hasAbility(ai, 'superluck') || hasAbility(ai, 'sniper') || ai.hold === 'SCOPE_LENS' || ai.moves.some(function (x) { return x && x.crit; })) adj(GOOD_EFFECT, 'crit synergy');
			break;
		case 'CONFUSE':
			this.confusionScore(m, adj, tryFaint); break;
		case 'SUBSTITUTE':
			adj(this.substituteScore(), 'Substitute'); break;
		case 'LEECH_SEED':
			if (isType(pl, 'Grass') || ctx.playerSide.isSeeded || hasMoveWithEffect(pl, 'RAPID_SPIN') || hasAbility(pl, 'liquidooze') || hasAbility(pl, 'magicguard')) break;
			adj(GOOD_EFFECT, 'Leech Seed');
			if (!hasDamagingMove(pl) || ai.hold === 'BIG_ROOT') adj(DECENT_EFFECT, 'passive target / Big Root');
			break;
		case 'HIT_ESCAPE': case 'PARTING_SHOT': case 'CHILLY_RECEPTION':
			if (ctx.doubles) break; // la ROM valuta il pivot solo in singolo
			var piv = this.shouldPivot(m);
			if (piv === 'DONT') adj(-10, 'shouldn\'t pivot');
			else if (piv === 'SHOULD') adj(BEST_EFFECT, 'should pivot');
			break;
		case 'ENCORE':
			break; // nessuna mossa precedente nota
		case 'SLEEP_TALK': case 'SNORE':
			if (ai.status === 'slp') adj(BEST_EFFECT, 'asleep');
			break;
		case 'DESTINY_BOND':
			if (aiIsFaster(ctx, m) && canTargetFaintAi(ctx)) adj(GOOD_EFFECT, 'AI about to faint');
			break;
		case 'WISH': case 'HEAL_BELL':
			if (m.effect === 'HEAL_BELL' ? hasStatus(ai) : ai.hpPct < 65) adj(DECENT_EFFECT, 'heals the team');
			break;
		case 'CURSE':
			if (isType(ai, 'Ghost')) adj(WEAK_EFFECT, 'Curse');
			else { adj(this.statUpScore('atk', true), 'Atk boost'); adj(this.statUpScore('def', true), 'Def boost'); }
			break;
		case 'PROTECT':
			var prPred = predictedMove(pl);
			if (m.id === 'quickguard') {
				if (prPred && movePriority(pl, prPred) > 0) this.protectChecks(m, adj);
			} else if (m.id === 'wideguard') {
				if (prPred && (prPred.target === 'FOES_AND_ALLY' || prPred.target === 'BOTH')) this.protectChecks(m, adj);
				else if (ctx.doubles && ctx.partnerMove && ctx.partnerMove.target === 'FOES_AND_ALLY' && !hasAbility(ai, 'telepathy')) this.protectChecks(m, adj);
			} else if (m.id === 'craftyshield') {
				if (prPred && prPred.category === 'S' && prPred.target !== 'USER') this.protectChecks(m, adj);
			} else if (m.id !== 'matblock') {
				this.protectChecks(m, adj);
			}
			break;
		case 'ENDURE':
			if (canTargetFaintAi(ctx)) {
				if (ai.hp > ai.maxHP / 4 && ai.hold === 'PINCH') adj(GOOD_EFFECT, 'pinch berry');
				else if (ai.hp > 1 && (hasMoveWithEffect(ai, 'FLAIL') || hasMoveWithEffect(ai, 'ENDEAVOR'))) adj(GOOD_EFFECT, 'Flail/Endeavor');
			}
			break;
		case 'SPIKES': case 'STEALTH_ROCK': case 'STICKY_WEB': case 'TOXIC_SPIKES':
			// Custom (27911b2f12): niente bonus se l'AI manda KO in 2 colpi o meno (GetBestNoOfHitsToKO)
			var hzBest = bestNoOfHitsToKO(ctx);
			if (this.shouldSetHazards() && (hzBest === 0 || hzBest > 2)) adj(ctx.firstTurn ? BEST_EFFECT : DECENT_EFFECT, ctx.firstTurn ? 'hazard on first turn' : 'hazard');
			break;
		case 'FORESIGHT':
			if (hasAbility(ai, 'scrappy') || hasAbility(ai, 'mindseye')) break;
			if (pl.stages.eva > 6 || (isType(pl, 'Ghost') && (hasMoveWithType(ai, 'Normal') || hasMoveWithType(ai, 'Fighting')))) adj(DECENT_EFFECT, 'Foresight useful');
			break;
		case 'SANDSTORM':
			if (this.shouldSetWeather('SAND')) {
				adj(DECENT_EFFECT, 'sandstorm useful');
				if (ai.hold === 'SMOOTH_ROCK') adj(WEAK_EFFECT, 'Smooth Rock');
				if (hasMoveWithEffect(pl, 'MORNING_SUN') || hasMoveWithEffect(pl, 'SYNTHESIS') || hasMoveWithEffect(pl, 'MOONLIGHT')) adj(WEAK_EFFECT, 'weakens target healing');
			}
			break;
		case 'HAIL': case 'SNOWSCAPE':
			if (this.shouldSetWeather(m.effect === 'HAIL' ? 'HAIL' : 'SNOW')) {
				if (hasMoveWithEffect(ai, 'AURORA_VEIL') && !hasMoveWithEffect(pl, 'BRICK_BREAK') && !ctx.aiSide.isReflect && !ctx.aiSide.isLightScreen && !ctx.aiSide.isAuroraVeil) adj(GOOD_EFFECT, 'sets up Aurora Veil');
				adj(DECENT_EFFECT, 'weather useful');
				if (ai.hold === 'ICY_ROCK') adj(WEAK_EFFECT, 'Icy Rock');
				if (hasMoveWithEffect(pl, 'MORNING_SUN') || hasMoveWithEffect(pl, 'SYNTHESIS') || hasMoveWithEffect(pl, 'MOONLIGHT')) adj(WEAK_EFFECT, 'weakens target healing');
			}
			break;
		case 'RAIN_DANCE':
			if (this.shouldSetWeather('RAIN')) {
				adj(DECENT_EFFECT, 'rain useful');
				if (ai.hold === 'DAMP_ROCK') adj(WEAK_EFFECT, 'Damp Rock');
				if (hasMoveWithEffect(pl, 'MORNING_SUN') || hasMoveWithEffect(pl, 'SYNTHESIS') || hasMoveWithEffect(pl, 'SOLAR_BEAM') || hasMoveWithEffect(pl, 'MOONLIGHT')) adj(WEAK_EFFECT, 'counters the target');
				if (hasMoveWithType(pl, 'Fire')) adj(WEAK_EFFECT, 'weakens target Fire moves');
			}
			break;
		case 'SUNNY_DAY':
			if (this.shouldSetWeather('SUN')) {
				adj(DECENT_EFFECT, 'sun useful');
				if (ai.hold === 'HEAT_ROCK') adj(WEAK_EFFECT, 'Heat Rock');
				if (hasMoveWithType(pl, 'Water')) adj(WEAK_EFFECT, 'weakens target Water moves');
				if (movesOf(pl).some(function (x) { return x.id === 'thunder' || x.id === 'hurricane'; })) adj(WEAK_EFFECT, 'lowers target accuracy');
			}
			break;
		case 'FELL_STINGER':
			if (ai.stages.atk < 12 && !hasAbility(ai, 'contrary') && canIndexMoveFaintTarget(ctx, m)) adj(BEST_EFFECT, 'Fell Stinger KO');
			break;
		case 'BELLY_DRUM':
			if (!canTargetFaintAi(ctx) && ai.stages.atk < 10 && hasMoveWithCategory(ai, 'P') && !hasAbility(ai, 'contrary')) adj(BEST_EFFECT, 'safe Belly Drum');
			break;
		case 'DEFENSE_CURL':
			if (hasMoveWithEffect(ai, 'ROLLOUT')) adj(DECENT_EFFECT, 'Rollout synergy');
			adj(this.statUpScore('def', true), 'Def boost');
			break;
		case 'FIRST_TURN_ONLY':
			if (this.shouldFakeOut(m) && m.ae.some(function (x) { return x[0] === 'FLINCH' && x[1] === 100; })) adj(GOOD_EFFECT, 'Fake Out');
			else if (ctx.firstTurn && bestDmgMove(ai) === m) adj(BEST_EFFECT, 'first turn, strongest move');
			break;
		case 'STOCKPILE':
			if (hasAbility(ai, 'contrary')) break;
			if (hasMoveWithEffect(ai, 'SWALLOW') || hasMoveWithEffect(ai, 'SPIT_UP')) adj(DECENT_EFFECT, 'Stockpile synergy');
			adj(this.statUpScore('def', true), 'Def boost'); adj(this.statUpScore('spd', true), 'SpD boost');
			break;
		case 'SWAGGER': case 'FLATTER':
			if (hasMoveWithEffect(ai, 'FOUL_PLAY') || hasMoveWithEffect(ai, 'PSYCH_UP')) adj(DECENT_EFFECT, 'synergy');
			if (hasAbility(pl, 'contrary')) adj(GOOD_EFFECT, 'Contrary');
			this.confusionScore(m, adj, tryFaint);
			break;
		case 'ATTRACT':
			if (!aiIsFaster(ctx, m) && willFaintFromSecondary(ctx, pl)) break;
			if (hasStatus(pl)) adj(GOOD_EFFECT, 'target has status'); else adj(DECENT_EFFECT, 'Attract');
			break;
		case 'SAFEGUARD':
			if (!terrainAffects(ctx, ai, 'Misty')) adj(DECENT_EFFECT, 'Safeguard');
			break;
		case 'CHARGE':
			if (hasDamagingMoveOfType(ai, 'Electric')) adj(DECENT_EFFECT, 'charges Electric moves');
			adj(this.statUpScore('spd', true), 'SpD boost');
			break;
		case 'TAUNT':
			if (predictedMove(pl) && predictedMove(pl).category === 'S') adj(GOOD_EFFECT, 'status move predicted');
			else if (hasMoveWithCategory(pl, 'S')) adj(DECENT_EFFECT, 'target has status moves');
			break;
		// Effetti che dipendono dalla mossa prevista del giocatore: contano solo per i Boss.
		case 'MAGIC_COAT':
			var mcPred = predictedMove(pl);
			if (mcPred && mcPred.category === 'S' && ['SELECTED', 'OPPONENTS_FIELD', 'BOTH'].indexOf(mcPred.target) >= 0) adj(GOOD_EFFECT, 'bounces the predicted status move');
			break;
		case 'SNATCH':
			if (predictedMove(pl) && predictedMove(pl).flags.snatch) adj(GOOD_EFFECT, 'steals the predicted move');
			break;
		case 'IMPRISON':
			var imPred = predictedMove(pl);
			if (imPred && ai.moves.some(function (x) { return x && x.id === imPred.id; })) adj(DECENT_EFFECT, 'locks the predicted move');
			else if (!ctx.firstTurn) adj(WEAK_EFFECT, 'Imprison');
			break;
		case 'POWDER':
			if (predictedMove(pl) && predictedMove(pl).category !== 'S' && predictedMove(pl).type === 'Fire') adj(DECENT_EFFECT, 'Fire move predicted');
			break;
		case 'ELECTRIFY':
			if (predictedMove(pl) && (hasAbility(ai, 'voltabsorb') || hasAbility(ai, 'motordrive') || hasAbility(ai, 'lightningrod'))) adj(DECENT_EFFECT, 'absorbs the electrified move');
			break;
		case 'SEMI_INVULNERABLE':
			var siPred = predictedMove(pl);
			if (siPred && !ctx.doubles) {
				if (aiIsFaster(ctx, m) && (siPred.effect === 'EXPLOSION' || siPred.effect === 'PROTECT')) adj(GOOD_EFFECT, 'dodges the predicted Explosion/Protect');
				else if (siPred.effect === 'SEMI_INVULNERABLE') adj(GOOD_EFFECT, 'target predicted to go semi-invulnerable');
			}
			break;
		case 'COUNTER': case 'MIRROR_COAT':
			var ctPred = predictedMove(pl);
			if (ctPred && !isIncapacitated(pl) && ctPred.category === (m.effect === 'MIRROR_COAT' ? 'X' : 'P') && hitsToKO(ctPred.dmg.med, ai.hp) >= 2) {
				adj(GOOD_EFFECT, 'predicted attack can be countered');
			}
			break;
		case 'TRICK': case 'BESTOW':
			this.trickScore(m, adj); break;
		case 'INGRAIN':
			adj(WEAK_EFFECT, 'Ingrain'); if (ai.hold === 'BIG_ROOT') adj(GOOD_EFFECT, 'Big Root'); break;
		case 'REFRESH':
			if (hasStatus(ai)) adj(DECENT_EFFECT, 'cures status'); break;
		case 'BRICK_BREAK': case 'RAGING_BULL':
			if (ctx.playerSide.isReflect) adj(DECENT_EFFECT, 'breaks Reflect');
			if (ctx.playerSide.isLightScreen) adj(DECENT_EFFECT, 'breaks Light Screen');
			if (ctx.playerSide.isAuroraVeil) adj(DECENT_EFFECT, 'breaks Aurora Veil');
			break;
		case 'COSMIC_POWER':
			adj(this.statUpScore('def', true), 'Def boost'); adj(this.statUpScore('spd', true), 'SpD boost'); break;
		case 'BULK_UP':
			adj(this.statUpScore('atk', true), 'Atk boost'); adj(this.statUpScore('def', true), 'Def boost'); break;
		case 'CALM_MIND':
			adj(this.statUpScore('spa', true), 'SpA boost'); adj(this.statUpScore('spd', true), 'SpD boost'); break;
		case 'GEOMANCY':
			if (ai.hold === 'POWER_HERB') adj(GOOD_EFFECT, 'Power Herb');
			/* falls through */
		case 'QUIVER_DANCE':
			adj(this.statUpScore('spe', true), 'Spe boost'); adj(this.statUpScore('spa', true), 'SpA boost'); adj(this.statUpScore('spd', true), 'SpD boost'); break;
		case 'VICTORY_DANCE':
			adj(this.statUpScore('spe', true), 'Spe boost'); adj(this.statUpScore('atk', true), 'Atk boost'); adj(this.statUpScore('def', true), 'Def boost'); break;
		case 'SHELL_SMASH':
			if (ai.hold === 'WHITE_HERB') adj(WEAK_EFFECT, 'White Herb');
			adj(this.statUpScore('spe', true), 'Spe boost'); adj(this.statUpScore('spa', true), 'SpA boost'); adj(this.statUpScore('atk', true), 'Atk boost'); break;
		case 'DRAGON_DANCE': case 'SHIFT_GEAR':
			adj(this.statUpScore('spe', true), 'Spe boost'); adj(this.statUpScore('atk', true), 'Atk boost'); break;
		case 'ELECTRIC_TERRAIN': case 'MISTY_TERRAIN':
		case 'GRASSY_TERRAIN': case 'PSYCHIC_TERRAIN':
			adj(GOOD_EFFECT, 'terrain');
			if (ai.hold === 'TERRAIN_EXTENDER') adj(GOOD_EFFECT, 'Terrain Extender');
			break;
		case 'TRICK_ROOM':
			if (!ctx.trickRoom && aiSideSpeed(ctx) < targetSideSpeed(ctx)) adj(GOOD_EFFECT, 'AI slower');
			else if (ctx.trickRoom && aiSideSpeed(ctx) >= targetSideSpeed(ctx)) adj(GOOD_EFFECT, 'AI faster: end Trick Room');
			break;
		case 'MAGIC_ROOM':
			adj(WEAK_EFFECT, 'Magic Room');
			if (!ai.item && pl.item) adj(WEAK_EFFECT, 'target has an item');
			break;
		case 'TAILWIND':
			adj(this.tailwindScore(m), 'Tailwind');
			break;
		case 'ENDEAVOR':
			if (!aiIsFaster(ctx, m) && !canTargetFaintAi(ctx)) adj(DECENT_EFFECT, 'Endeavor');
			break;
		case 'RAPID_SPIN':
			if ((hasHazards(ctx.aiSide) && ctx.aiPartyLeft) || ctx.aiSide.isSeeded) adj(GOOD_EFFECT, 'removes hazards/Leech Seed');
			break;
		case 'KNOCK_OFF':
			if (pl.item && !hasAbility(pl, 'stickyhold') && pl.hold !== 'LAGGING_TAIL' && pl.hold !== 'STICKY_BARB') adj(DECENT_EFFECT, 'removes item');
			break;
		case 'SMACK_DOWN':
			if (!isGrounded(ctx, pl) && hasDamagingMoveOfType(ai, 'Ground') && !canTargetFaintAi(ctx)) adj(DECENT_EFFECT, 'grounds the target');
			break;
		case 'SOAK':
			if (hasMoveWithType(ai, 'Electric') || hasMoveWithType(ai, 'Grass')) adj(DECENT_EFFECT, 'creates weaknesses');
			break;
		case 'HEAL_BLOCK':
			if (movesOf(pl).some(function (x) { return x.flags.heal; }) || pl.hold === 'LEFTOVERS' || (pl.hold === 'BLACK_SLUDGE' && isType(pl, 'Poison'))) adj(DECENT_EFFECT, 'blocks healing');
			break;
		case 'TOXIC_THREAD':
			this.poisonScore(m, adj, tryFaint); adj(this.statUpScore('spe', true), 'Spe boost');
			break;
		case 'PERISH_SONG':
			break;
		}

		// effetti aggiuntivi garantiti
		var effects = sheerForceRemovesEffects(ai, m) ? [] : m.ae;
		// Custom (f70fbabf31): prima il danno; su un colpo piu debole contano solo boost decisivi / Throat Chop
		var closeToBest = !m.power || isMoveCloseToBestDamage(ctx, m);
		for (var i = 0; i < effects.length; i++) {
			var me = effects[i][0], isSelf = !!effects[i][2];
			if (!isEffectGuaranteed(ai, effects[i])) continue;
			if (!closeToBest && !isEffectWorthWeakerHit(ctx, m, effects[i])) continue;
			if (isSelf) {
				var up = /^(ATK|DEF|SPD|SP_ATK|SP_DEF)_PLUS_([12])$/.exec(me);
				var down = /^(ATK|DEF|SPD|SP_ATK|SP_DEF)_MINUS_([12])$/.exec(me);
				var map = {ATK: 'atk', DEF: 'def', SPD: 'spe', SP_ATK: 'spa', SP_DEF: 'spd'};
				if (!hasAbility(ai, 'contrary')) {
					// "_PLUS_2" -> STAT_CHANGE_*_2 (fix della ROM, commit 3bc6906e18)
					if (up) adj(this.statUpScore(map[up[1]] + (up[2] === '2' ? '_2' : ''), true), 'guaranteed stat boost');
					else if (/^ACC_PLUS/.test(me)) adj(this.statUpScore('acc', true), 'accuracy boost');
					else if (/^EVS_PLUS/.test(me)) adj(this.statUpScore('eva', true), 'evasion boost');
				} else {
					// IncreaseStatUpScoreContrary: "_MINUS_2" -> STAT_CHANGE_*_2 (fix della ROM, commit 3bc6906e18)
					if (down) adj(this.statUpScore(map[down[1]] + (down[2] === '2' ? '_2' : ''), false), 'Contrary');
					else if (me === 'DEF_SPDEF_DOWN') { adj(this.statUpScore('def', false), 'Contrary'); adj(this.statUpScore('spd', false), 'Contrary'); }
					else if (me === 'ATK_DEF_DOWN') { adj(this.statUpScore('atk', false), 'Contrary'); adj(this.statUpScore('def', false), 'Contrary'); }
					else if (me === 'V_CREATE') { adj(this.statUpScore('def', false), 'Contrary'); adj(this.statUpScore('spe', false), 'Contrary'); adj(this.statUpScore('spd', false), 'Contrary'); }
				}
			} else {
				switch (me) {
				case 'FLINCH':
					adj(shouldTryToFlinch(ctx, m), 'flinch');
					break;
				case 'SPD_MINUS_1': case 'SPD_MINUS_2':
					var aeStages = me === 'SPD_MINUS_2' ? 2 : 1;
					if (!shouldLowerSpeed(ctx, m, aeStages) && !shouldLowerSpeedForPartner(ctx, aeStages)) break;
					/* falls through */
				case 'ATK_MINUS_1': case 'DEF_MINUS_1': case 'SP_ATK_MINUS_1': case 'SP_DEF_MINUS_1': case 'ACC_MINUS_1': case 'EVS_MINUS_1':
				case 'ATK_MINUS_2': case 'DEF_MINUS_2': case 'SP_ATK_MINUS_2': case 'SP_DEF_MINUS_2': case 'ACC_MINUS_2': case 'EVS_MINUS_2':
					if (!hasAbility(pl, 'contrary')) adj(DECENT_EFFECT, 'lowers a target stat');
					break;
				case 'POISON':
					this.poisonScore(m, adj, tryFaint); break;
				case 'CLEAR_SMOG':
					adj(Math.min(countPositive(pl), 4), 'clears boosts'); break;
				case 'BUG_BITE':
					if (!hasAbility(pl, 'stickyhold') && /berry$/.test(pl.item)) adj(DECENT_EFFECT, 'eats the berry'); break;
				case 'INCINERATE':
					if (!hasAbility(pl, 'stickyhold') && (/berry$/.test(pl.item) || /gem$/.test(pl.item))) adj(DECENT_EFFECT, 'burns the berry'); break;
				case 'STEALTH_ROCK': case 'SPIKES':
					adj(ctx.firstTurn ? BEST_EFFECT : DECENT_EFFECT, 'sets hazard'); break; // nel C manca il controllo (if con ';')
				case 'FEINT':
					if (predictedMove(pl) && predictedMove(pl).effect === 'PROTECT') adj(GOOD_EFFECT, 'breaks the predicted Protect');
					break;
				case 'THROAT_CHOP':
					var best = bestDmgMove(pl);
					if (best && best.flags.sound) adj(aiIsFaster(ctx, m) ? GOOD_EFFECT : DECENT_EFFECT, 'blocks sound moves');
					break;
				case 'WRAP':
					break; // ShouldTrap: senza flag Stall serve che il bersaglio muoia per danni residui
				case 'SALT_CURE':
					if (isType(pl, 'Water') || isType(pl, 'Steel')) adj(DECENT_EFFECT, 'Salt Cure super effective');
					break;
				}
			}
		}

		// AI_CalcHoldEffectMoveScore
		if (ai.hold === 'BLUNDER_POLICY') {
			if (moveAccuracy(ctx, m) <= 75) adj(GOOD_EFFECT, 'Blunder Policy'); else adj(-DECENT_EFFECT, 'Blunder Policy');
		}
		return score;
	};

	function countPositive(b) {
		var n = 0;
		['atk', 'def', 'spe', 'spa', 'spd', 'acc', 'eva'].forEach(function (s) { if (b.stages[s] > 6) n++; });
		return n;
	}

	Scorer.prototype.poisonScore = function (m, adj, tryFaint) {
		var ctx = this.ctx, pl = ctx.player, ai = ctx.ai;
		if (tryFaint || pl.hold === 'CURE_PSN' || pl.hold === 'CURE_STATUS') return;
		if (aiCanPoison(ctx, m) && pl.hpPct > 20) {
			if (!hasDamagingMove(pl)) adj(DECENT_EFFECT, 'target has no attacks');
			if (hasMoveWithEffect(ai, 'VENOSHOCK') || hasMoveWithEffect(ai, 'VENOM_DRENCH') || hasAbility(ai, 'merciless')) adj(DECENT_EFFECT, 'poison synergy');
			else adj(WEAK_EFFECT, 'poisons');
		}
	};
	Scorer.prototype.burnScore = function (m, adj, tryFaint) {
		var ctx = this.ctx, pl = ctx.player;
		if (tryFaint || pl.hold === 'CURE_BRN' || pl.hold === 'CURE_STATUS') return;
		if (!aiCanBurn(ctx, m)) return;
		var physical = hasMoveWithCategory(pl, 'P') || (!ctx.aiOmniscient && (pl.baseStats.atk || 0) >= (pl.baseStats.spa || 0) + 10);
		if (physical) {
			var best = bestDmgMove(pl);
			if (best && best.category === 'P') adj(DECENT_EFFECT, 'burns a physical attacker');
			else adj(WEAK_EFFECT, 'burns');
		}
		if (hasMoveWithEffect(ctx.ai, 'HEX')) adj(WEAK_EFFECT, 'Hex synergy');
	};
	Scorer.prototype.paralyzeScore = function (m, adj, tryFaint) {
		var ctx = this.ctx, pl = ctx.player, ai = ctx.ai;
		if (tryFaint || pl.hold === 'CURE_PAR' || pl.hold === 'CURE_STATUS') return;
		if (!aiCanParalyze(ctx, m)) return;
		var atkSpeed = ai.speed, defSpeed = pl.speed;
		var flinchMove = ai.moves.some(function (x) { return x && x.effect !== 'FIRST_TURN_ONLY' && x.ae.some(function (e) { return e[0] === 'FLINCH'; }); });
		if ((defSpeed >= atkSpeed && Math.floor(defSpeed / 2) < atkSpeed) || hasMoveWithEffect(ai, 'HEX') || flinchMove) adj(GOOD_EFFECT, 'paralysis makes AI faster');
		else adj(DECENT_EFFECT, 'paralyzes');
	};
	Scorer.prototype.sleepScore = function (m, adj, tryFaint) {
		var ctx = this.ctx, pl = ctx.player, ai = ctx.ai;
		var best = bestDmgMove(ai);
		if ((tryFaint && !(best && best.effect === 'FOCUS_PUNCH')) || pl.hold === 'CURE_SLP' || pl.hold === 'CURE_STATUS') return;
		if (!aiCanSleep(ctx)) return;
		adj(DECENT_EFFECT, 'puts to sleep');
		if ((hasMoveWithEffect(ai, 'DREAM_EATER') || hasMoveWithEffect(ai, 'NIGHTMARE')) && !(hasMoveWithEffect(pl, 'SNORE') || hasMoveWithEffect(pl, 'SLEEP_TALK'))) adj(WEAK_EFFECT, 'Dream Eater synergy');
		if (hasMoveWithEffect(ai, 'HEX')) adj(WEAK_EFFECT, 'Hex synergy');
	};
	Scorer.prototype.frostbiteScore = function (m, adj, tryFaint) {
		var ctx = this.ctx, pl = ctx.player;
		if (tryFaint) return;
		if (!aiCanFrostbite(ctx, m)) return;
		var special = hasMoveWithCategory(pl, 'X') || (!ctx.aiOmniscient && (pl.baseStats.spa || 0) >= (pl.baseStats.atk || 0) + 10);
		if (special) {
			var best = bestDmgMove(pl);
			adj(best && best.category === 'X' ? DECENT_EFFECT : WEAK_EFFECT, 'freezes');
		}
	};
	Scorer.prototype.confusionScore = function (m, adj, tryFaint) {
		var ctx = this.ctx, pl = ctx.player, ai = ctx.ai;
		if (tryFaint || pl.hold === 'CURE_CONFUSION' || pl.hold === 'CURE_STATUS') return;
		if (!aiCanConfuse(ctx, m)) return;
		var flinchMove = ai.moves.some(function (x) { return x && x.effect !== 'FIRST_TURN_ONLY' && x.ae.some(function (e) { return e[0] === 'FLINCH'; }); });
		if (pl.status === 'par' || (hasAbility(ai, 'serenegrace') && flinchMove)) adj(GOOD_EFFECT, 'confuses (synergy)');
		else adj(DECENT_EFFECT, 'confuses');
	};
	Scorer.prototype.protectChecks = function (m, adj) {
		var ctx = this.ctx, ai = ctx.ai, pl = ctx.player;
		var uses = ctx.protectUses;
		var pred = predictedMove(pl);
		// Custom (HasProtectStallGain): in singolo Protect senza nulla da guadagnare -15; Wish, mosse bloccate, Fly/Dig, Dynamax, Curse, Perish, Yawn non modellati
		if (!ctx.doubles) {
			var stallGain = pl.status === 'tox' || ctx.playerSide.isSeeded
				|| (ai.hold === 'FLAME_ORB' && canBeBurned(ctx, ai))
				|| (ai.hold === 'TOXIC_ORB' && canBePoisoned(ctx, ai, ai))
				|| (hasAbility(ai, 'speedboost') && ai.stages.spe < 12)
				|| hasAbility(ai, 'moody');
			if (!stallGain) { adj(-15, 'Protect: nothing to gain by stalling'); return; }
		}
		if (uses === 0) {
			if (pred && pred.category !== 'S') adj(DECENT_EFFECT, 'Protect: attack predicted');
			else if (this.rand() % 256 < 100) adj(WEAK_EFFECT, 'Protect (random 39%)');
		} else {
			adj(-(ctx.doubles ? 2 : 1) * Math.min(uses, 3), 'recent Protect');
		}
		if (ai.status === 'psn' || ai.status === 'tox' || ai.status === 'brn' || ai.status === 'frz' || ctx.aiSide.isSeeded) adj(-1, 'takes residual damage');
		if (pl.status === 'tox' || ctx.playerSide.isSeeded) adj(DECENT_EFFECT, 'target takes residual damage');
	};
	Scorer.prototype.shouldSetScreen = function (effect) {
		var ctx = this.ctx, pl = ctx.player, side = ctx.aiSide;
		if (hasMoveWithEffect(pl, 'BRICK_BREAK') || hasMoveWithEffect(pl, 'RAGING_BULL')) return false;
		switch (effect) {
		case 'AURORA_VEIL': return isWeather(ctx, ['HAIL', 'SNOW']) && !(side.isReflect || side.isLightScreen || side.isAuroraVeil);
		case 'REFLECT': return hasMoveWithCategory(pl, 'P') && !side.isReflect;
		case 'LIGHT_SCREEN': return hasMoveWithCategory(pl, 'X') && !side.isLightScreen;
		}
		return false;
	};
	Scorer.prototype.shouldSetHazards = function () {
		var ctx = this.ctx, pl = ctx.player;
		if (hasAbility(pl, 'magicbounce') || !ctx.playerPartyLeft) return false;
		if (['RAPID_SPIN', 'TIDY_UP', 'DEFOG', 'MAGIC_COAT', 'WINDSOM_OF_CHANGE'].some(function (e) { return hasMoveWithEffect(pl, e); }) || hasMoveWithAdditional(pl, 'DEFOG')) return false;
		return true;
	};
	// ShouldSetSandstorm/Rain/Sun/Hail/Snow per il battler b (di default l'AI stessa).
	Scorer.prototype.shouldSetWeather = function (w, b) {
		var ctx = this.ctx, ai = b || ctx.ai, ab = ai.ability, hold = ai.hold;
		switch (w) {
		case 'SAND':
			if (isWeather(ctx, ['SAND'].concat(PRIMAL))) return false;
			return ['sandveil', 'sandrush', 'sandforce', 'overcoat', 'magicguard'].indexOf(ab) >= 0 || hold === 'SAFETY_GOGGLES'
				|| isType(ai, 'Rock') || isType(ai, 'Ground') || isType(ai, 'Steel') || hasMoveWithEffect(ai, 'SHORE_UP') || hasMoveWithEffect(ai, 'WEATHER_BALL');
		case 'HAIL':
			if (isWeather(ctx, ['HAIL', 'SNOW'].concat(PRIMAL))) return false;
			return ['snowcloak', 'icebody', 'forecast', 'slushrush', 'magicguard', 'overcoat'].indexOf(ab) >= 0 || hold === 'SAFETY_GOGGLES'
				|| isType(ai, 'Ice') || movesOf(ai).some(function (x) { return x.id === 'blizzard'; }) || hasMoveWithEffect(ai, 'AURORA_VEIL') || hasMoveWithEffect(ai, 'WEATHER_BALL');
		case 'SNOW':
			if (isWeather(ctx, ['HAIL', 'SNOW'].concat(PRIMAL))) return false;
			return ['snowcloak', 'icebody', 'forecast', 'slushrush'].indexOf(ab) >= 0
				|| isType(ai, 'Ice') || movesOf(ai).some(function (x) { return x.id === 'blizzard'; }) || hasMoveWithEffect(ai, 'AURORA_VEIL') || hasMoveWithEffect(ai, 'WEATHER_BALL');
		case 'RAIN':
			if (isWeather(ctx, RAIN.concat(PRIMAL))) return false;
			return hold !== 'UTILITY_UMBRELLA' && (['swiftswim', 'forecast', 'hydration', 'raindish', 'dryskin'].indexOf(ab) >= 0
				|| movesOf(ai).some(function (x) { return x.id === 'thunder' || x.id === 'hurricane'; }) || hasMoveWithEffect(ai, 'WEATHER_BALL') || hasMoveWithType(ai, 'Water'));
		case 'SUN':
			if (isWeather(ctx, SUN.concat(PRIMAL))) return false;
			return hold !== 'UTILITY_UMBRELLA' && (['chlorophyll', 'flowergift', 'forecast', 'leafguard', 'solarpower', 'harvest'].indexOf(ab) >= 0
				|| ['SOLAR_BEAM', 'MORNING_SUN', 'SYNTHESIS', 'MOONLIGHT', 'WEATHER_BALL', 'GROWTH'].some(function (e) { return hasMoveWithEffect(ai, e); })
				|| hasMoveWithType(ai, 'Fire'));
		}
		return false;
	};
	Scorer.prototype.shouldFakeOut = function (m) {
		var ctx = this.ctx, ai = ctx.ai, pl = ctx.player;
		if (!ctx.firstTurn || hasAbility(ai, 'gorillatactics') || ai.hold === 'CHOICE_BAND' || pl.hold === 'COVERT_CLOAK'
			|| (!moldBreaker(ai) && (hasAbility(pl, 'shielddust') || hasAbility(pl, 'innerfocus')))) return false;
		return true;
	};
	Scorer.prototype.substituteScore = function () {
		var ctx = this.ctx, ai = ctx.ai, pl = ctx.player, inc = 0;
		if (movesOf(pl).length && bestDmgFromBattler(pl) < Math.floor(ai.maxHP / 4)) inc += GOOD_EFFECT;
		if (pl.status === 'slp') inc += GOOD_EFFECT;
		else if (['brn', 'psn', 'tox', 'frz'].indexOf(pl.status) >= 0) inc += DECENT_EFFECT;
		if (hasNvsMove(pl, 'SLEEP') || hasNvsMove(pl, 'TOXIC') || hasNvsMove(pl, 'PARALYSIS') || hasNvsMove(pl, 'BURN')
			|| hasMoveWithEffect(pl, 'CONFUSE') || hasMoveWithEffect(pl, 'LEECH_SEED')) inc += GOOD_EFFECT;
		if (ai.hpPct > 70) inc += WEAK_EFFECT;
		return inc;
	};
	Scorer.prototype.trickScore = function (m, adj) {
		var ctx = this.ctx, ai = ctx.ai, pl = ctx.player;
		switch (ai.hold) {
		case 'CHOICE_SCARF': adj(DECENT_EFFECT, 'passes Choice item'); break;
		case 'CHOICE_BAND': if (!hasMoveWithCategory(pl, 'P')) adj(DECENT_EFFECT, 'passes Choice Band'); break;
		case 'CHOICE_SPECS': if (!hasMoveWithCategory(pl, 'X')) adj(DECENT_EFFECT, 'passes Choice Specs'); break;
		case 'TOXIC_ORB': if (shouldPoison(ctx)) adj(DECENT_EFFECT, 'passes Toxic Orb'); break;
		case 'FLAME_ORB': if (shouldBurn(ctx)) adj(DECENT_EFFECT, 'passes Flame Orb'); break;
		case 'BLACK_SLUDGE': if (!isType(pl, 'Poison') && !hasAbility(pl, 'magicguard')) adj(DECENT_EFFECT, 'passes Black Sludge'); break;
		case 'LAGGING_TAIL': case 'STICKY_BARB': adj(DECENT_EFFECT, 'passes a harmful item'); break;
		default:
			if (m.effect !== 'BESTOW' && !ai.item && pl.item) adj(WEAK_EFFECT, 'steals the item');
		}
	};
	Scorer.prototype.tailwindScore = function (m) {
		var ctx = this.ctx, ai = ctx.ai, pl = ctx.player;
		if (ctx.aiSide.isTailwind || ctx.trickRoom) return 0;
		var movesFirst = aiIsFaster(ctx, m), userFaints = canTargetFaintAi(ctx);
		var userEndures = !userFaints && canTargetFaintAiWithMod(ctx, 0, 0) && atMaxHp(ai) && (ai.hold === 'FOCUS_SASH' || hasAbility(ai, 'sturdy'));
		if (userFaints && !movesFirst) return 0;
		var score = 0;
		var outspeeds = !userFaints && ai.speed <= pl.speed && ai.speed * 2 > pl.speed;
		if (outspeeds) score += GOOD_EFFECT;
		var fieldScore = 0;
		if (!userFaints) {
			movesOf(ai).forEach(function (x) {
				var s = 0;
				if (x.category === 'S') return;
				if (hasAbility(ai, 'windrider') && x.category === 'P') s = GOOD_EFFECT;
				else if (hasAbility(ai, 'windpower') && x.type === 'Electric') s = GOOD_EFFECT;
				else if (x.flags.wind) s = hasAbility(ai, 'windglider') ? GOOD_EFFECT : ((x.accuracy && x.accuracy < 100) || x.effect === 'TWO_TURNS_ATTACK') ? DECENT_EFFECT : 0;
				fieldScore = Math.max(fieldScore, s);
			});
		}
		score += Math.min(fieldScore, BEST_EFFECT);
		if (score > 0 && userEndures) score += DECENT_EFFECT;
		if (score > 0 && hasAbility(ai, 'prankster')) score += DECENT_EFFECT;
		return Math.min(score, 6);
	};

	// AI_CheckViability
	Scorer.prototype.checkViability = function (m, score) {
		var ctx = this.ctx;
		if (ctx.isPartnerTarget) return score;
		if (m.power) {
			if (aiHitsToKO(ctx, m) === 0) {
				score += NO_DAMAGE_OR_FAILS;
				this.log(m, NO_DAMAGE_OR_FAILS, 'no damage');
				return score;
			}
			if (bestDmgMove(ctx.ai) === m) {
				score += BEST_DAMAGE_MOVE;
				this.log(m, BEST_DAMAGE_MOVE, 'highest damage');
			} else {
				var c = this.compareDamagingMoves(m);
				score += c;
				this.log(m, c, 'best among fewest hits to KO');
			}
		}
		// ShouldPrioritizeBoostedHyperVoice: Hyper Voice potenziata che colpisce entrambi gli avversari
		if (m.id === 'hypervoice' && ctx.playerAlive >= 2 &&
			(hasAbility(ctx.ai, 'pixilate') || ctx.ai.hold === 'THROAT_SPRAY')) {
			score += GOOD_EFFECT;
			this.log(m, GOOD_EFFECT, 'boosted Hyper Voice hits both foes');
		}
		score += this.moveEffectScore(m);
		score += this.calculatedRiskScore(m);
		score += this.customPursuitAbilityScore(m);
		return score;
	};

	// AI_CalcCustomPursuitAbilityScore (custom della hack, commit ce82a298a6): logiche portate da
	// AI_PredictSwitch che non dipendono dal prevedere il cambio del giocatore.
	// HasOtherMoveFastKO: un'altra mossa dell'AI manda KO il bersaglio prima che agisca.
	function hasOtherMoveFastKO(ctx, m) {
		return ctx.ai.moves.some(function (x) {
			return x && x !== m && canIndexMoveFaintTarget(ctx, x) && aiIsFaster(ctx, x);
		});
	}
	Scorer.prototype.customPursuitAbilityScore = function (m) {
		var ctx = this.ctx, ai = ctx.ai, self = this, score = 0;
		function adj(v, why) { score += v; self.log(m, v, why); }
		if (m.effect === 'PURSUIT') {
			var pred = predictedMove(ctx.player);
			// Pursuit manda KO sia che il bersaglio resti sia che cambi, purche l'AI sopravviva per usarla.
			// Se piu lenta, non la preferisce a un KO che arriva prima (priorita), anche con mosse avversarie ignote.
			if (aiHitsToKO(ctx, m) === 1 && (aiIsFaster(ctx, m) || (!canTargetFaintAi(ctx) && !hasOtherMoveFastKO(ctx, m))))
				adj(GOOD_EFFECT, 'Pursuit KOs whether the target stays or switches');
			// Pursuit colpisce un U-turn / Volt Switch / Flip Turn piu veloce prima che esca
			else if (pred && pred.effect === 'HIT_ESCAPE' && ctx.playerPartyLeft && !aiIsFaster(ctx, m))
				adj(DECENT_EFFECT, 'Pursuit catches the predicted pivot');
		}
		// Stakeout / Analytic: attaccare vale piu delle mosse di stato
		if ((hasAbility(ai, 'stakeout') || hasAbility(ai, 'analytic')) && m.category === 'S')
			adj(-WEAK_EFFECT, 'Stakeout/Analytic prefers attacking');
		return score;
	};

	// AI_CalcCalculatedRiskScore (custom della hack, commit f70fbabf31): le parti "calcolate" di
	// AI_Risky, usate da ogni allenatore (nessuno ha AI_FLAG_RISKY).
	var COUNTER_MOVE_CHANCE = 50;
	Scorer.prototype.calculatedRiskScore = function (m) {
		var ctx = this.ctx, ai = ctx.ai, pl = ctx.player, self = this, score = 0;
		function adj(v, why) { score += v; self.log(m, v, why); }
		if (m.power && m.crit > 0 && isMoveCloseToBestDamage(ctx, m) && !canAIFaintTarget(ctx, 0)) {
			var cs = critStage(ctx, m);
			if (cs >= 0 && CRIT_ODDS[cs] !== 1 && (cs > m.crit || hasAbility(ai, 'sniper'))) adj(DECENT_EFFECT, 'boosted crit chance');
		}
		switch (m.effect) {
		case 'MEMENTO':
			if (ai.hpPct < 50 && this.randLessThan(128)) adj(DECENT_EFFECT, 'Memento at low HP (random 50%)');
			break;
		case 'REVENGE':
			if (pl.speed > ai.speed) adj(DECENT_EFFECT, 'AI slower: Revenge doubles');
			break;
		case 'BELLY_DRUM':
			if (ai.hpPct >= 90) adj(DECENT_EFFECT, 'Belly Drum at high HP');
			break;
		case 'COUNTER': case 'MIRROR_COAT':
			if (shouldUseCounterMove(ctx, m) && this.rand() % 100 < COUNTER_MOVE_CHANCE) {
				if (2 * bestDmgFromBattler(pl) >= pl.hp) adj(GOOD_EFFECT, 'counter would KO (random 50%)');
				else adj(DECENT_EFFECT, 'counter its best attack (random 50%)');
			}
			break;
		}
		return score;
	};

	// AI_GetExplosionHPScore (custom della hack, commit 3bc6906e18): la probabilita di esplodere
	// cresce al calare dei PS: 10% a PS pieni, ~50% a meta, 90% all'1% (anche tetto massimo).
	var EXPLOSION_MIN_CHANCE = 10, EXPLOSION_MAX_CHANCE = 90, EXPLOSION_DOOMED_BONUS = 25;
	var EXPLOSION_USE_SCORE = BEST_EFFECT + GOOD_EFFECT, EXPLOSION_SKIP_SCORE = -10;
	Scorer.prototype.explosionHPScore = function (m) {
		var ctx = this.ctx, ai = ctx.ai;
		var hp = Math.max(1, ai.hpPct);
		var otherKO = ai.moves.some(function (x) {
			return x && x.effect !== 'EXPLOSION' && canIndexMoveFaintTarget(ctx, x) && aiIsFaster(ctx, x);
		});
		if (otherKO) return {score: EXPLOSION_SKIP_SCORE, why: 'Explosion: another move KOs first'};
		var chance = EXPLOSION_MIN_CHANCE + Math.floor((100 - hp) * (EXPLOSION_MAX_CHANCE - EXPLOSION_MIN_CHANCE) / 99);
		if (aiIsFaster(ctx, m) && canTargetFaintAi(ctx)) chance += EXPLOSION_DOOMED_BONUS;
		if (effectiveness(ctx, m) < 1) chance = Math.floor(chance / 2);
		if (chance > EXPLOSION_MAX_CHANCE) chance = EXPLOSION_MAX_CHANCE;
		if (this.rand() % 100 < chance) return {score: EXPLOSION_USE_SCORE, why: 'Explosion HP roll passed (' + chance + '%)'};
		return {score: EXPLOSION_SKIP_SCORE, why: 'Explosion HP roll failed (' + chance + '%)'};
	};

	// ---------------------------------------------------------------------------------------
	// Doppio: alleato e avversari (helper di AI_DoubleBattle)
	// ---------------------------------------------------------------------------------------
	var WEATHER_EFFECTS = ['SUNNY_DAY', 'RAIN_DANCE', 'SANDSTORM', 'HAIL', 'SNOWSCAPE', 'CHILLY_RECEPTION'];
	var ATTACK_BOOST_EFFECTS = toSet('ATTACK_UP ATTACK_UP_2 ATTACK_ACCURACY_UP ATTACK_SPATK_UP DRAGON_DANCE COIL BELLY_DRUM BULK_UP GROWTH FILLET_AWAY');
	var SELF_STAT_LOWERING = toSet('ATK_MINUS_1 DEF_MINUS_1 SPD_MINUS_1 SP_ATK_MINUS_1 SP_DEF_MINUS_1 EVS_MINUS_1 ACC_MINUS_1 ATK_MINUS_2 DEF_MINUS_2 SPD_MINUS_2 SP_ATK_MINUS_2 SP_DEF_MINUS_2 EVS_MINUS_2 ACC_MINUS_2 V_CREATE ATK_DEF_DOWN DEF_SPDEF_DOWN');
	var MOXIE_ABILITIES = ['moxie', 'beastboost', 'chillingneigh', 'grimneigh', 'asone', 'asoneglastrier', 'asonespectrier'];
	var EARTHQUAKE = {id: 'earthquake', type: 'Ground', category: 'P', power: 100, flags: {}};

	// gAbilitiesInfo[].aiRating (< 0: abilita "cattiva"; IsAbilityOfRating(x, r): rating >= r)
	function abilityRating(ab) {
		var r = (window.AI_ABILITY_RATING || {})[ab];
		return typeof r === 'number' ? r : 0;
	}
	// DoesBattlerIgnoreAbilityChecks
	function ignoresAbilityChecks(atk, m) { return moldBreaker(atk) || !!m.flags.ignAbility; }
	// AI_WhoStrikesFirst(a, b, m) == AI_IS_FASTER; mossa prevista di b solo se e un avversario di un Boss.
	function strikesFirst(ctx, a, b, m) {
		var p = m ? movePriority(a, m) : 0;
		var pb = movePriority(b, predictedMove(b));
		if (p > pb) return true;
		if (p < pb) return false;
		if (a.hold === 'LAGGING_TAIL' && b.hold !== 'LAGGING_TAIL') return false;
		if (a.hold !== 'LAGGING_TAIL' && b.hold === 'LAGGING_TAIL') return true;
		if (hasAbility(a, 'stall') && !hasAbility(b, 'stall')) return false;
		if (!hasAbility(a, 'stall') && hasAbility(b, 'stall')) return true;
		return fasterBySpeed(ctx, a, b, true);
	}
	// IsAllyProtectingFromMove
	function isAllyProtectingFromMove(ai, m, pm) {
		if (!pm || pm.effect !== 'PROTECT') return false;
		var method = (pm.rom && pm.rom.pm) || 'NORMAL';
		if (method === 'QUICK_GUARD') return movePriority(ai, m) > 0;
		if (m.category === 'S') return ['NORMAL', 'CRAFTY_SHIELD', 'MAX_GUARD', 'WIDE_GUARD'].indexOf(method) >= 0;
		return method !== 'CRAFTY_SHIELD';
	}
	function isTrappingMove(x) {
		return !!x && (x.effect === 'MEAN_LOOK' || x.effect === 'FAIRY_LOCK' ||
			x.ae.some(function (a) { return a[0] === 'PREVENT_ESCAPE' || a[0] === 'WRAP'; }));
	}
	// ShouldTriggerAbility (Dry Skin / Volt Absorb / Water Absorb: AI_FLAG_HP_AWARE, che gli allenatori hanno)
	function shouldTriggerAbility(b, ab) {
		switch (ab) {
		case 'lightningrod': case 'stormdrain': case 'competitive':
			return statCanRise(b, 'spa') && hasMoveWithCategory(b, 'X');
		case 'defiant': case 'justified': case 'moxie': case 'sapsipper': case 'thermalexchange':
			return statCanRise(b, 'atk') && hasMoveWithCategory(b, 'P');
		case 'contrary':
			return true;
		case 'dryskin': case 'voltabsorb': case 'waterabsorb':
			return b.hpPct <= 70; // Custom (f70fbabf31): cura solo un alleato ferito

		case 'rattled': case 'steamengine': case 'motordrive': // Custom: Motor Drive come nella ROM
			return statCanRise(b, 'spe');
		case 'flashfire':
			return hasMoveWithType(b, 'Fire');
		case 'watercompaction': case 'wellbakedbody':
			return statCanRise(b, 'def');
		}
		return false;
	}
	// AI_CanBeConfused (confusione, Safeguard e sostituto non sono noti al calc)
	function canBeConfusedBy(ctx, atk, def, m) {
		if (hasAbility(def, 'owntempo') && !ignoresAbilityChecks(atk, m)) return false;
		return !terrainAffects(ctx, def, 'Misty');
	}
	// HasMoveWithLowAccuracy(ally, FOE(ally), 90, TRUE, ...)
	function hasMoveWithLowAccuracy(ctx, b, accCheck) {
		return movesOf(b).some(function (x) {
			if (x.category === 'S' || !x.accuracy || x.target === 'USER' || x.target === 'OPPONENTS_FIELD') return false;
			return x.accuracy <= accCheck;
		});
	}
	function hasMoveThatLowersOwnStats(b) {
		return movesOf(b).some(function (x) { return x.ae.some(function (a) { return a[2] && SELF_STAT_LOWERING[a[0]]; }); });
	}
	// I due avversari (BATTLE_OPPOSITE dell'AI e del suo alleato). Un avversario assente conta,
	// come nella ROM, come "messo KO" (0 PS) ma non puo mandare KO nessuno.
	function foeCanBeFainted(ctx, i, m) {
		var f = ctx.foes[i];
		return !f || canIndexMoveFaintTarget(f.ctx, f.ctx.ai.moves[m.index]);
	}
	function foeCanFaintAlly(ctx, i) {
		var f = ctx.foes[i], ally = ctx.ally;
		if (!f || !ally) return false;
		return movesOf(f.ctx.player).some(function (x) {
			return (f.vsAlly[x.index] || NO_DMG).med >= ally.hp && !canEndureHit(ctx, f.ctx.player, ally, x);
		});
	}
	function foeCanFaintAi(ctx, i) { return !!ctx.foes[i] && canTargetFaintAi(ctx.foes[i].ctx); }
	// AI_ShouldSpicyExtract
	function shouldSpicyExtract(ctx, m) {
		var ai = ctx.ai, ally = ctx.ally, pm = ctx.partnerMove;
		var ab = ignoresAbilityChecks(ai, m) ? '' : ally.ability;
		var foulPlay = ctx.foes.some(function (f) { return f && hasMoveWithEffect(f.ctx.player, 'FOUL_PLAY'); });
		if (ally.stages.atk >= 12 || ab === 'contrary' || ab === 'goodasgold' || foulPlay) return false;
		var prevents = ['clearbody', 'fullmetalbody', 'whitesmoke'].indexOf(ab) >= 0 || ally.hold === 'CLEAR_AMULET';
		if (!prevents && pm && ['DEFENSE_UP', 'DEFENSE_UP_2', 'DEFENSE_UP_3', 'BULK_UP', 'STOCKPILE'].indexOf(pm.effect) >= 0) return false;
		return prevents && strikesFirst(ctx, ai, ally, null) && hasMoveWithCategory(ally, 'P');
	}

	// AI_DoubleBattle (AI_FLAG_DOUBLE_BATTLE: la ROM lo aggiunge da sola in ogni lotta in doppio)
	Scorer.prototype.doubleBattle = function (m, score) {
		var ctx = this.ctx, ai = ctx.ai, ally = ctx.ally, self = this;
		var e = m.effect, type = m.type, tgt = m.target, isStatus = m.category === 'S';
		function adj(v, why) { score += v; self.log(m, v, why); }
		var allyAlive = !!ally && ctx.allyAlive;
		var allyAb = ally ? ally.ability : '', allyHold = ally ? ally.hold : '';
		var pm = ctx.partnerMove;
		var partnerProtecting = isAllyProtectingFromMove(ai, m, pm) && !m.flags.ignProtect;
		var attackerBad = abilityRating(ai.ability) < 0, partnerBad = !!ally && abilityRating(allyAb) < 0;
		var dmgAlly = ctx.allyDmg[m.index] || NO_DMG;
		var hitsToKOPartner = hitsToKO(dmgAlly.med, ctx.allyHp);
		// CanIndexMoveFaintTarget verso l'alleato: danno massimo
		var wouldPartnerFaint = allyAlive && ally.hp <= dmgAlly.max && !canEndureHit(ctx, ai, ally, m) && !partnerProtecting;
		var friendlyFireOK = !wouldPartnerFaint && (hitsToKOPartner === 0 || hitsToKOPartner > FRIENDLY_FIRE_THRESHOLD);
		var hitsFoes = tgt === 'BOTH' || tgt === 'FOES_AND_ALLY';
		var i;

		// mossa gia scelta dall'alleato
		if (pm) {
			if (pm.effect === 'HELPING_HAND' && isStatus) adj(-7, 'ally uses Helping Hand');
			// EFFECT_PERISH_SONG: richiede IsTrappingMove(Perish Song) o Ingrain previsto, mai vero qui
			if (WEATHER_EFFECTS.indexOf(pm.effect) >= 0 && WEATHER_EFFECTS.indexOf(e) >= 0) adj(-10, 'ally already sets weather');
			if (pm.flags.alwaysCrit && hasAbility(ai, 'angerpoint') && ally && !strikesFirst(ctx, ai, ally, m)) {
				if (ATTACK_BOOST_EFFECTS[e]) adj(-3, 'Anger Point about to max Attack');
				if (!isStatus && hitsFoes) adj(GOOD_EFFECT, 'Anger Point: hit both foes');
			}
		}

		// il nostro effetto rispetto all'alleato
		switch (e) {
		case 'HELPING_HAND':
			if (!allyAlive || !hasDamagingMove(ally)) adj(-20, 'no ally to help');
			break;
		case 'PERISH_SONG':
			if (pm && ally && movesOf(ally).some(isTrappingMove)) adj(WEAK_EFFECT, 'ally can trap');
			break;
		case 'MAGNET_RISE':
			if (ally && isGrounded(ctx, ai) && movesOf(ally).some(function (x) { return x.id === 'earthquake' || x.id === 'magnitude'; }) &&
				effectivenessOf(ctx, EARTHQUAKE, ai, ally) !== 0) {
				adj(DECENT_EFFECT, 'dodge ally Earthquake');
				return score;
			}
			break;
		case 'DRAGON_CHEER':
			if (!ally || !hasDamagingMove(ally)) adj(-5, 'ally cannot use crits');
			else if (allyHold === 'SCOPE_LENS' || isType(ally, 'Dragon') || (pm && pm.crit > 0) ||
				movesOf(ally).some(function (x) { return x.crit > 0; })) adj(GOOD_EFFECT, 'ally benefits from crits');
			break;
		case 'PROTECT':
			if (m.id === 'royalguard' && allyAlive) {
				adj(DECENT_EFFECT, 'Royal Guard covers the ally');
				if (!ctx.isPartnerTarget && [0, 1].some(function (k) { return foeCanFaintAi(ctx, k) || foeCanFaintAlly(ctx, k); })) {
					adj(GOOD_EFFECT, 'Royal Guard: a foe threatens a KO');
				}
			}
			break;
		}

		// meteo che aiuta l'alleato
		var allyWeather = {SANDSTORM: 'SAND', RAIN_DANCE: 'RAIN', SUNNY_DAY: 'SUN'}[e];
		if (allyWeather && ally && this.shouldSetWeather(allyWeather, ally)) {
			adj(WEAK_EFFECT, 'ally benefits from weather');
			return score;
		}
		if (e === 'HAIL' && allyAlive && this.shouldSetWeather('HAIL', ally)) {
			adj(DECENT_EFFECT, 'ally benefits from hail');
			return score;
		}
		if ((e === 'SNOWSCAPE' || e === 'CHILLY_RECEPTION') && allyAlive && this.shouldSetWeather('SNOW', ally)) {
			adj(DECENT_EFFECT, 'ally benefits from snow');
			return score;
		}

		// mosse che colpiscono anche l'alleato (Earthquake, Surf, Discharge...)
		if (tgt === 'FOES_AND_ALLY') {
			if (wouldPartnerFaint) {
				var ko0 = foeCanBeFainted(ctx, 0, m), ko1 = foeCanBeFainted(ctx, 1, m);
				if (ko0 && ko1) {
					// Explosion solo con AI_FLAG_RISKY / WILL_SUICIDE, che gli allenatori non hanno
					if (e !== 'EXPLOSION') {
						adj(10, 'KOs both foes (ally too)');
						return score;
					}
				} else if (foeCanFaintAlly(ctx, 0) && foeCanFaintAlly(ctx, 1)) {
					if (ko0 || ko1) adj(WEAK_EFFECT, 'ally doomed anyway, KOs a foe');
					if (MOXIE_ABILITIES.indexOf(ai.ability) >= 0) adj(GOOD_EFFECT, 'ally doomed anyway, Moxie-like ability');
					if (hasAbility(ai, 'receiver') && !partnerBad) adj(GOOD_EFFECT, 'ally doomed anyway, Receiver');
					if (movesOf(ai).some(function (x) { return x.id === 'lastrespects'; })) adj(GOOD_EFFECT, 'ally doomed anyway, Last Respects');
				} else if (ko0 || ko1) {
					adj(-DECENT_EFFECT, 'KOs the ally to KO one foe');
				} else {
					adj(-10, 'would KO the ally');
					return score;
				}
			} else if (allyHold === 'WEAKNESS_POLICY' && ally && effectivenessOf(ctx, m, ai, ally) >= 2 && friendlyFireOK) {
				adj(GOOD_EFFECT, 'triggers ally Weakness Policy');
			}
		}

		if (!ctx.isPartnerTarget) {
			// bersaglio avversario: il resto e gia in AI_CheckBadMove / AI_CheckViability
			if (e === 'SKILL_SWAP') {
				if (hasAbility(ai, 'truant')) adj(GOOD_EFFECT, 'give away Truant');
				else if (abilityRating(ai.ability) >= 0 || abilityRating(ctx.player.ability) >= 10) adj(DECENT_EFFECT, 'swap abilities');
			}
			return score;
		}

		// bersaglio: l'alleato
		var affected = true;
		if (wouldPartnerFaint) {
			adj(-30, 'would KO the ally');
			return score;
		}
		if (!partnerProtecting && tgt !== 'BOTH' && !ignoresAbilityChecks(ai, m)) {
			var trig = shouldTriggerAbility(ally, allyAb);
			var spread = tgt === 'FOES_AND_ALLY';
			var multi = !!(m.rom && m.rom.strikes > 1) && e !== 'DRAGON_DARTS';
			switch (allyAb) {
			case 'angerpoint':
				if (m.flags.alwaysCrit && statCanRise(ally, 'atk') && strikesFirst(ctx, ai, ally, m) && friendlyFireOK) {
					if (spread) adj(DECENT_EFFECT, 'spread crit on Anger Point ally');
					adj(GOOD_EFFECT, 'crit triggers ally Anger Point');
					return score;
				}
				affected = false;
				break;
			case 'lightningrod': case 'motordrive': case 'voltabsorb':
			case 'dryskin': case 'waterabsorb': case 'stormdrain':
				if (type !== (['lightningrod', 'motordrive', 'voltabsorb'].indexOf(allyAb) >= 0 ? 'Electric' : 'Water')) {
					affected = false;
					break;
				}
				// rh-hideout#10411: il bonus ad area solo se l'abilita serve (ShouldTriggerAbility)
				if (spread) {
					if (trig) adj(DECENT_EFFECT, 'ally absorbs the spread move');
				} else if (trig && allyAb !== 'motordrive') { // Custom: Motor Drive solo ad area
					adj(WEAK_EFFECT, 'triggers ally ability');
					return score;
				} else {
					adj(-10, 'ally ability not useful');
					return score;
				}
				break;
			case 'eartheater': case 'levitate':
				// Earth Eater senza AI_FLAG_HP_AWARE: -10 (gli allenatori della hack lo hanno)
				// rh-hideout#10411: nessun bonus ad area (ShouldTriggerAbility e FALSE per entrambe)
				if (type !== 'Ground') affected = false;
				break;
			case 'watercompaction':
				if (type === 'Water' && friendlyFireOK && trig) {
					if (spread) adj(DECENT_EFFECT, 'spread move on Water Compaction ally');
					if (multi) adj(DECENT_EFFECT, 'multi-hit on Water Compaction ally');
				} else {
					affected = false;
				}
				break;
			case 'steamengine':
				if (friendlyFireOK && (type === 'Water' || type === 'Fire') && trig) {
					if (spread) adj(DECENT_EFFECT, 'spread move on Steam Engine ally');
					adj(WEAK_EFFECT, 'triggers ally Steam Engine');
					return score;
				}
				affected = false;
				break;
			case 'thermalexchange':
				if (type === 'Fire' && friendlyFireOK && !isStatus && trig) {
					if (spread) adj(DECENT_EFFECT, 'spread move on Thermal Exchange ally');
					if (multi) adj(WEAK_EFFECT, 'multi-hit on Thermal Exchange ally');
					adj(WEAK_EFFECT, 'triggers ally Thermal Exchange');
					return score;
				}
				affected = false;
				break;
			case 'flashfire': case 'wellbakedbody': case 'sapsipper':
				if (type !== (allyAb === 'sapsipper' ? 'Grass' : 'Fire')) {
					affected = false;
					break;
				}
				if (spread) adj(DECENT_EFFECT, 'ally absorbs the spread move');
				if (trig) {
					adj(WEAK_EFFECT, 'triggers ally ability');
					return score;
				}
				break;
			case 'justified':
				if (type === 'Dark' && friendlyFireOK && !isStatus && trig) {
					if (spread) adj(GOOD_EFFECT, 'spread move on Justified ally');
					if (multi) adj(WEAK_EFFECT, 'multi-hit on Justified ally');
					adj(WEAK_EFFECT, 'triggers ally Justified');
				} else {
					affected = false;
				}
				break;
			case 'rattled':
				if (!isStatus && friendlyFireOK && (type === 'Dark' || type === 'Ghost' || type === 'Bug') && trig) {
					if (spread) adj(DECENT_EFFECT, 'spread move on Rattled ally');
					adj(WEAK_EFFECT, 'triggers ally Rattled');
					return score;
				}
				affected = false;
				break;
			case 'contrary': case 'defiant': case 'competitive':
				// Custom (f70fbabf31): anche i cali garantiti delle mosse d'attacco (Bulldoze, Icy Wind...)
				if ((STAT_DOWN_EFFECTS[e] || hasGuaranteedTargetStatDrop(ai, m)) && friendlyFireOK && trig) {
					if (spread) adj(GOOD_EFFECT, 'spread stat drop on ' + allyAb + ' ally');
					adj(WEAK_EFFECT, 'triggers ally ' + allyAb);
					return score;
				}
				affected = false;
				break;
			}
		}

		// effetti pensati per l'alleato
		if (!partnerProtecting) {
			switch (e) {
			case 'SPICY_EXTRACT':
				if (shouldSpicyExtract(ctx, m)) { adj(GOOD_EFFECT, 'Spicy Extract on ally'); return score; }
				break;
			case 'PURIFY':
				if (ally.status) { adj(WEAK_EFFECT, 'cure ally status'); return score; }
				break;
			case 'SWAGGER': case 'FLATTER':
				var boosted = e === 'SWAGGER' ? 'atk' : 'spa';
				if (ally.stages[boosted] < 12 && hasMoveWithCategory(ally, e === 'SWAGGER' ? 'P' : 'X') &&
					(!canBeConfusedBy(ctx, ai, ally, m) || allyHold === 'CURE_CONFUSION' || allyHold === 'CURE_STATUS')) {
					adj(WEAK_EFFECT, 'boost ally safely');
					return score;
				}
				break;
			case 'BEAT_UP':
				if (allyAb === 'justified' && type === 'Dark' && !ignoresAbilityChecks(ai, m) && !isStatus &&
					hasMoveWithCategory(ally, 'P') && statCanRise(ally, 'atk')) {
					if (friendlyFireOK) adj(DECENT_EFFECT, 'Beat Up on Justified ally');
					adj(WEAK_EFFECT, 'triggers ally Justified');
					return score;
				}
				break;
			case 'SKILL_SWAP':
				if (ai.ability !== allyAb && !attackerBad) {
					if (allyAb === 'truant') adj(10, 'take ally Truant');
					else if (allyAb === 'intimidate') adj(DECENT_EFFECT, 'give back ally Intimidate');
					if (hasAbility(ai, 'compoundeyes') && hasMoveWithLowAccuracy(ctx, ally, 90)) adj(GOOD_EFFECT, 'give Compound Eyes to ally');
					else if (hasAbility(ai, 'contrary') && hasMoveThatLowersOwnStats(ally)) adj(GOOD_EFFECT, 'give Contrary to ally');
					return score;
				}
				break;
			case 'ROLE_PLAY':
				if (attackerBad && !partnerBad) { adj(WEAK_EFFECT, 'copy ally ability'); return score; }
				break;
			case 'WORRY_SEED': case 'GASTRO_ACID': case 'SIMPLE_BEAM':
				if (partnerBad) { adj(DECENT_EFFECT, 'replace ally bad ability'); return score; }
				break;
			case 'ENTRAINMENT':
				if (partnerBad && abilityRating(ai.ability) >= 0) { adj(DECENT_EFFECT, 'replace ally bad ability'); return score; }
				break;
			case 'SOAK':
				if (allyAb === 'wonderguard' && !isType(ally, 'Water')) { adj(WEAK_EFFECT, 'Soak on Wonder Guard ally'); return score; }
				break;
			case 'INSTRUCT':
				// Custom (c564433c49, prima era invertito): se l'AI e piu veloce la ROM usa l'ultima mossa
				// dell'alleato (gLastMoves, sconosciuta al calc), se e piu lenta quella che ha gia scelto.
				var instructed = strikesFirst(ctx, ai, ally, m) ? null : pm;
				if (instructed && instructed.category !== 'S' && (instructed.target === 'BOTH' || instructed.target === 'FOES_AND_ALLY')) {
					adj(WEAK_EFFECT, 'Instruct ally spread move');
					return score;
				}
				break;
			case 'AFTER_YOU':
				for (i = 0; i < 2; i++) {
					if (ctx.foes[i] && !strikesFirst(ctx, ally, ctx.foes[i].ctx.player, pm)) {
						if (!(pm && (pm.effect === 'COUNTER' || pm.effect === 'MIRROR_COAT'))) {
							adj(WEAK_EFFECT, 'let the slower ally move first');
							return score;
						}
						break;
					}
				}
				break;
			case 'HEAL_PULSE': case 'HIT_ENEMY_HEAL_ALLY':
				if (ctx.foes.every(function (f) { return !f || strikesFirst(ctx, ai, f.ctx.player, m); }) && ally.hp < ally.maxHP / 2) {
					adj(WEAK_EFFECT, 'heal the ally first');
					return score;
				}
				break;
			}
		}

		if (!affected || score <= 100) adj(-10, 'targets the ally');
		return score;
	};

	// AI_HPAware
	Scorer.prototype.hpAware = function (m, score) {
		var ctx = this.ctx, ai = ctx.ai, pl = ctx.player, self = this, e = m.effect;
		function adj(v, why) { score += v; self.log(m, v, why); }
		var statChange = STAT_UP_EFFECTS[e] || STAT_DOWN_EFFECTS[e];
		if (ctx.isPartnerTarget) {
			// Mosse che curano l'alleato (Heal Pulse, Volt Absorb, Earth Eater, Water Absorb...)
			var ab = pl.ability;
			if (e === 'HEAL_PULSE' || e === 'HIT_ENEMY_HEAL_ALLY' ||
				(m.type === 'Electric' && ab === 'voltabsorb') ||
				(m.type === 'Ground' && ab === 'eartheater') ||
				(m.type === 'Water' && (ab === 'dryskin' || ab === 'waterabsorb'))) {
				if (foeCanFaintAlly(ctx, 0) || foeCanFaintAlly(ctx, 1)) adj(-1, 'HP Aware: ally in KO range anyway');
				if (pl.hpPct <= 50) adj(WEAK_EFFECT, 'HP Aware: heals ally at low HP');
			}
		} else {
			// Custom (commit 3bc6906e18): Explosion / Self-Destruct / Misty Explosion in base ai PS
			if (e === 'EXPLOSION') {
				var expl = this.explosionHPScore(m);
				adj(expl.score, expl.why);
			}
			this.hpAwareSelf(m, adj, statChange);
		}
		if (canIndexMoveFaintTarget(ctx, m)) {
			adj(DECENT_EFFECT, 'HP Aware: can KO');
		} else if (pl.hpPct > 30 && pl.hpPct <= 70) {
			if (HP_AWARE_MED_TARGET[e]) adj(-2, 'HP Aware: target medium HP');
			if (m.nvs === 'POISON') adj(-2, 'HP Aware: target medium HP');
		} else if (pl.hpPct <= 30) {
			if (m.category === 'S') adj(-2, 'HP Aware: target low HP');
		}
		return score;
	};

	// Parte di AI_HPAware sui PS dell'AI stessa (non quando bersaglia l'alleato).
	Scorer.prototype.hpAwareSelf = function (m, adj, statChange) {
		var ai = this.ctx.ai, e = m.effect;
		if (ai.hpPct > 70) {
			if (['RESTORE_HP', 'REST', 'DESTINY_BOND', 'FLAIL', 'ENDURE', 'MORNING_SUN', 'SYNTHESIS', 'MOONLIGHT', 'SHORE_UP', 'SOFTBOILED', 'ROOST', 'MEMENTO', 'GRUDGE'].indexOf(e) >= 0) adj(-2, 'HP Aware: high HP');
		} else if (ai.hpPct > 30) {
			if (statChange) adj(-2, 'HP Aware: medium HP');
			if (['BIDE', 'CONVERSION', 'LIGHT_SCREEN', 'REFLECT', 'MIST', 'FOCUS_ENERGY', 'CONVERSION_2', 'SAFEGUARD', 'BELLY_DRUM', 'FILLET_AWAY'].indexOf(e) >= 0) adj(-2, 'HP Aware: medium HP');
		} else {
			if (statChange) adj(-2, 'HP Aware: low HP');
			if (['BIDE', 'CONVERSION', 'REFLECT', 'LIGHT_SCREEN', 'MIST', 'FOCUS_ENERGY', 'RAGE', 'CONVERSION_2', 'LOCK_ON', 'SAFEGUARD', 'BELLY_DRUM', 'PSYCH_UP', 'MIRROR_COAT', 'TICKLE', 'SUNNY_DAY', 'SANDSTORM', 'HAIL', 'SNOWSCAPE', 'RAIN_DANCE', 'FILLET_AWAY'].indexOf(e) >= 0) adj(-2, 'HP Aware: low HP');
		}
	};

	Scorer.prototype.scoreAll = function () {
		var ctx = this.ctx, ai = ctx.ai;
		var scores = [0, 0, 0, 0];
		var i;
		for (i = 0; i < 4; i++) {
			scores[i] = ai.moves[i] ? 100 : 0;
			// ShouldConsiderMoveForBattler: verso l'alleato le mosse sui soli avversari non contano.
			if (ctx.isPartnerTarget && ai.moves[i] && (ai.moves[i].target === 'BOTH' || ai.moves[i].target === 'OPPONENTS_FIELD')) scores[i] = 0;
		}
		// Ordine di sBattleAiFuncTable; AI_DoubleBattle (bit 7) viene aggiunto dalla ROM in ogni lotta in doppio.
		var flags = ctx.doubles ?
			['checkBadMove', 'tryToFaint', 'checkViability', 'doubleBattle', 'hpAware'] :
			['checkBadMove', 'tryToFaint', 'checkViability', 'hpAware'];
		for (var f = 0; f < flags.length; f++) {
			for (i = 0; i < 4; i++) {
				var m = ai.moves[i];
				if (!m || scores[i] <= 0) { scores[i] = m ? scores[i] : 0; continue; }
				scores[i] = this[flags[f]](m, scores[i]);
			}
		}
		return scores;
	};

	Scorer.prototype.choose = function (scores) {
		var ai = this.ctx.ai;
		var best = [0], bestScore = scores[0];
		for (var i = 1; i < 4; i++) {
			if (!ai.moves[i]) continue;
			if (bestScore === scores[i]) best.push(i);
			if (bestScore < scores[i]) { best = [i]; bestScore = scores[i]; }
		}
		return best[this.rand() % best.length];
	};

	// ---------------------------------------------------------------------------------------
	// API pubblica
	// ---------------------------------------------------------------------------------------
	/*
	 * opts:
	 *   targets: [{label, actualItem, variants: [{player, playerResults, aiResults}]}]
	 *            in singolo un solo bersaglio; in doppio i due Pokemon del giocatore.
	 *            variants: con Omniscient una sola (il giocatore vero); altrimenti una per ogni
	 *            abilita che l'AI puo ipotizzare (scelta uniforme, come AI_DecideKnownAbilityForTurn).
	 *            In doppio ogni variante puo avere vsAllyResults: le mosse del giocatore sull'alleato dell'AI.
	 *   omniscient, playerMovesKnown, firstTurn, aiPartyLeft, playerPartyLeft, protectUses,
	 *   doubles, allyAlive, field, aiField, typeChart
	 *   ally, allyLabel, allyHp, allyResults (mosse dell'AI sull'alleato), partnerMove (nome della
	 *   mossa gia scelta dall'alleato in questo turno, GetAllyChosenMove), partnerTarget (etichetta del
	 *   bersaglio scelto dall'alleato, GetAllyChosenTarget). Ogni variante puo avere allyAttackResults:
	 *   le mosse dell'alleato dell'AI su quel Pokemon del giocatore (Helping Hand / Follow Me).
	 *
	 * Doppio (ChooseMoveOrAction_Doubles): ogni mossa viene valutata contro ciascun bersaglio,
	 * compreso l'alleato, con AI_DoubleBattle tra Check Viability e HP Aware. Per ogni bersaglio si
	 * sceglie la mossa migliore (l'alleato conta solo se arriva ad almeno 100 punti), poi vince il
	 * bersaglio con il punteggio piu alto (parita: a caso).
	 */
	// Boss (Omniscient => AI_FLAG_PREDICT_MOVE): prima di scegliere, la ROM simula la mossa di ogni
	// avversario (SetupAIPredictionData -> BattleAI_ChooseMoveIndex sul battler del giocatore) con i flag
	// del Boss e la usa come mossa in arrivo (GetIncomingMove). Qui: contesto a ruoli invertiti, il
	// giocatore fa da "AI" e il Pokemon dell'AI da bersaglio. Nella simulazione la mossa in arrivo
	// dell'AI e sconosciuta e i flag letti sul giocatore (es. Omniscient) sono 0.
	// In doppio il giocatore viene valutato solo contro questo Pokemon dell'AI (approssimazione: la ROM
	// considera anche l'altro Pokemon dell'AI e il proprio alleato; conta soprattutto il tipo di mossa).
	function buildPlayerSims(opts, targets, foeCount) {
		var aiField = opts.aiField || {};
		var sims = [];
		for (var t = 0; t < foeCount; t++) {
			var v = targets[t].variants[0];
			var aiMon = v.aiResults && v.aiResults[0] && v.aiResults[0].attacker;
			if (!v.playerResults || !v.aiResults || !aiMon) { sims.push(null); continue; }
			var revOpts = {
				ai: v.player,
				omniscient: true,
				playerMovesKnown: true,
				firstTurn: opts.firstTurn,
				protectUses: 0,
				aiPartyLeft: opts.playerPartyLeft,
				playerPartyLeft: opts.aiPartyLeft,
				doubles: false,
				allyAlive: false,
				field: opts.field,
				aiField: {attackerSide: aiField.defenderSide || {}, defenderSide: aiField.attackerSide || {}},
				typeChart: opts.typeChart
			};
			var ctx = buildContext(revOpts, {player: aiMon, playerResults: v.aiResults, aiResults: v.playerResults}, {fullyKnown: true});
			ctx.aiOmniscient = false;
			sims.push(ctx);
		}
		return sims;
	}

	function predict(opts) {
		var targets = (opts.targets || []).filter(function (t) { return t && t.variants && t.variants.length; });
		if (!targets.length) return null;
		var foeCount = targets.length;
		var allyBattler = opts.doubles && opts.allyAlive && opts.ally ? buildBattler(opts.ally, null, 'ally', true) : null;
		// Velocita finale dell'alleato (boost, Tailwind, Scarf...): il calc la applica al difensore.
		var allyCalc = (opts.allyResults || []).filter(function (r) { return r && r.defender && r.defender.stats; })[0];
		var allySpeed = allyCalc ? allyCalc.defender.stats.spe : null;
		if (allyBattler && allySpeed) allyBattler.speed = allySpeed;
		if (allyBattler) {
			targets = targets.concat([{
				label: opts.allyLabel || 'Ally', isPartner: true, actualItem: '',
				variants: [{player: opts.ally, playerResults: null, aiResults: opts.allyResults}]
			}]);
		}
		var partnerMove = null, partnerTarget = null;
		if (allyBattler && opts.partnerMove) {
			partnerMove = allyBattler.moves.filter(function (x) { return x && x.name === opts.partnerMove; })[0] || null;
			for (var pt = 0; pt < foeCount; pt++) {
				if (targets[pt].label === opts.partnerTarget) partnerTarget = pt;
			}
		}
		var contexts = targets.map(function (t) {
			return t.variants.map(function (v) { return buildContext(opts, v, t); });
		});
		// I due avversari, comuni a tutti i bersagli (prima variante: l'abilita ipotizzata conta poco qui).
		var foes = [null, null];
		for (var f = 0; f < foeCount && f < 2; f++) {
			foes[f] = {
				ctx: contexts[f][0],
				vsAlly: (targets[f].variants[0].vsAllyResults || []).map(function (res) {
					if (contexts[f][0].player.damageHidden) return NO_DMG;
					return res ? resultDamage(res, (res.move && res.move.hits) || 1) : NO_DMG;
				}),
				// danni dell'alleato dell'AI su questo avversario (l'alleato e noto all'AI)
				allyAtk: (targets[f].variants[0].allyAttackResults || []).map(function (res) {
					return res ? resultDamage(res, (res.move && res.move.hits) || 1) : NO_DMG;
				})
			};
		}
		contexts.forEach(function (list, t) {
			list.forEach(function (c) {
				if (c.isPartnerTarget && allySpeed) c.player.speed = allySpeed;
				c.ally = c.isPartnerTarget ? c.player : allyBattler;
				c.partnerMove = partnerMove;
				c.partnerTarget = partnerTarget;
				c.foes = foes;
				c.foeIndex = t < foeCount ? t : null; // indice in foes del bersaglio (CanTargetFaintAi verso l'alleato)
				c.ai.moves.forEach(function (m) {
					if (!m) return;
					// Custom (c564433c49, ApplyPartnerHelpingHand): l'alleato ha gia scelto Helping Hand,
					// quindi gli attacchi dell'AI sugli avversari fanno x1.5
					if (partnerMove && partnerMove.effect === 'HELPING_HAND' && !c.isPartnerTarget && isMoveBoostedByHelpingHand(m)) {
						m.dmg = {min: Math.floor(m.dmg.min * 3 / 2), med: Math.floor(m.dmg.med * 3 / 2), max: Math.floor(m.dmg.max * 3 / 2)};
					}
					m.dmgBase = m.dmg;
				});
				if (c.copycat) {
					Object.keys(c.copycat.alts).forEach(function (name) {
						var m = c.copycat.alts[name];
						if (!m) return;
						if (partnerMove && partnerMove.effect === 'HELPING_HAND' && !c.isPartnerTarget && isMoveBoostedByHelpingHand(m)) {
							m.dmg = {min: Math.floor(m.dmg.min * 3 / 2), med: Math.floor(m.dmg.med * 3 / 2), max: Math.floor(m.dmg.max * 3 / 2)};
						}
						m.dmgBase = m.dmg;
					});
					// Copycat senza nulla da copiare: applyPredictedWideGuard ripristina dmg da dmgBase anche per lui.
					if (c.copycat.none) c.copycat.none.dmgBase = c.copycat.none.dmg;
				}
			});
		});
		var aiMoves = contexts[0][0].ai.moves;
		if (!aiMoves.some(function (m) { return !!m; })) return null;
		var playerSims = opts.omniscient ? buildPlayerSims(opts, targets, foeCount) : null;
		// Custom (c564433c49, ApplyPredictedWideGuard): un Boss che prevede Wide Guard da un avversario
		// considera nulle (danno 0, nessun effetto) le proprie mosse ad area che non ignorano Protect.
		function applyPredictedWideGuard() {
			var wideGuard = opts.doubles && !!playerSims && contexts.slice(0, foeCount).some(function (list) {
				var pr = predictedMove(list[0].player);
				return !!pr && pr.effect === 'PROTECT' && !!pr.rom && pr.rom.pm === 'WIDE_GUARD';
			});
			contexts.forEach(function (list) {
				list.forEach(function (c) {
					c.ai.moves.forEach(function (m) {
						if (!m) return;
						m.wideGuarded = wideGuard && !c.isPartnerTarget && m.category !== 'S' && isSpreadMove(m) && !m.flags.ignProtect;
						m.dmg = m.wideGuarded ? NO_DMG : m.dmgBase;
					});
				});
			});
		}
		var predCounts = targets.map(function () { return {}; });

		var counts = targets.map(function () { return [0, 0, 0, 0]; });
		var copyCounts = {};
		var minScore = targets.map(function () { return [Infinity, Infinity, Infinity, Infinity]; });
		var maxScore = targets.map(function () { return [-Infinity, -Infinity, -Infinity, -Infinity]; });
		var traces = targets.map(function () { return [[], [], [], []]; });
		var rng = makeRng(0x5EED1234);

		for (var s = 0; s < SAMPLES; s++) {
			if (playerSims) {
				for (var ps = 0; ps < playerSims.length; ps++) {
					if (!playerSims[ps]) continue;
					var sim = new Scorer(playerSims[ps], rng, null);
					var predIdx = sim.choose(sim.scoreAll());
					contexts[ps].forEach(function (c) { c.player.predicted = c.player.moves[predIdx] || null; });
					var predName = contexts[ps][0].player.moves[predIdx] ? contexts[ps][0].player.moves[predIdx].name : '';
					if (predName) predCounts[ps][predName] = (predCounts[ps][predName] || 0) + 1;
				}
			}
			// Come la ROM: la mossa copiata da Copycat si decide dopo le previsioni e prima di Wide Guard.
			contexts.forEach(function (list, t) {
				list.forEach(function (c, v) {
					var copied = resolveCopycat(c);
					if (t === 0 && v === 0 && c.copycat) copyCounts[copied || 'nothing'] = (copyCounts[copied || 'nothing'] || 0) + 1;
				});
			});
			if (playerSims) applyPredictedWideGuard();
			// AI_DecideKnownAbilityForTurn: un'abilita ipotizzata per ogni Pokemon del giocatore, la stessa per tutti i bersagli
			var chosen = contexts.map(function (list) { return list.length > 1 ? list[rng.u16() % list.length] : list[0]; });
			var picks = [];
			for (var t = 0; t < targets.length; t++) {
				var ctx = chosen[t];
				var partnerCtx = t < foeCount && foeCount > 1 ? chosen[1 - t] : null;
				var partnerAbility = partnerCtx ? partnerCtx.player.ability : '';
				ctx.ai.moves.forEach(function (m) {
					if (!m) return;
					m.partnerBlocked = isPartnerPriorityBlocked(ctx, m, partnerAbility);
					// come IsDamageMoveUnusable: l'attacco bloccato conta come danno 0
					m.dmg = m.wideGuarded || (m.partnerBlocked && m.category !== 'S') ? NO_DMG : m.dmgBase;
				});
				var scorer = new Scorer(ctx, rng, s === 0 ? traces[t] : null);
				var scores = scorer.scoreAll();
				for (var i = 0; i < 4; i++) {
					if (!aiMoves[i]) continue;
					if (scores[i] < minScore[t][i]) minScore[t][i] = scores[i];
					if (scores[i] > maxScore[t][i]) maxScore[t][i] = scores[i];
				}
				var move = scorer.choose(scores);
				// "Don't use a move against ally if it has less than 100 points."
				var points = targets[t].isPartner && scores[move] < 100 ? -1 : scores[move];
				picks.push({target: t, move: move, score: points});
			}
			var best = [picks[0]];
			for (var p = 1; p < picks.length; p++) {
				if (picks[p].score === best[0].score) best.push(picks[p]);
				else if (picks[p].score > best[0].score) best = [picks[p]];
			}
			var chosen = best.length > 1 ? best[rng.u16() % best.length] : best[0];
			counts[chosen.target][chosen.move]++;
		}

		var result = aiMoves.map(function (m, idx) {
			if (!m) return null;
			var byTarget = targets.map(function (tgt, t) {
				return {
					label: tgt.label,
					chance: counts[t][idx] / SAMPLES,
					scoreMin: minScore[t][idx],
					scoreMax: maxScore[t][idx],
					reasons: traces[t][idx]
				};
			});
			var main = byTarget.reduce(function (a, b) { return b.chance > a.chance ? b : a; }, byTarget[0]);
			return {
				name: m.name,
				calledNames: contexts[0][0].copycat && contexts[0][0].copycat.index === idx ? Object.keys(copyCounts).map(function (name) {
					return {name: name, chance: copyCounts[name] / SAMPLES};
				}).sort(function (a, b) { return b.chance - a.chance; }) : null,
				chance: byTarget.reduce(function (sum, x) { return sum + x.chance; }, 0),
				target: main.label,
				byTarget: byTarget,
				scoreMin: main.scoreMin,
				scoreMax: main.scoreMax,
				reasons: main.reasons,
				estimated: !m.known
			};
		});
		// Mossa che il Boss si aspetta da ogni Pokemon del giocatore (null per gli allenatori normali).
		result.playerPrediction = playerSims ? targets.slice(0, foeCount).map(function (tgt, t) {
			return {
				label: tgt.label,
				moves: Object.keys(predCounts[t]).map(function (name) {
					return {name: name, chance: predCounts[t][name] / SAMPLES};
				}).sort(function (a, b) { return b.chance - a.chance; })
			};
		}) : null;
		return result;
	}

	window.AiMovePredictor = {
		predict: predict,
		_internal: {buildContext: buildContext, Scorer: Scorer, makeRng: makeRng, flatDamage: flatDamage}
	};
})();
