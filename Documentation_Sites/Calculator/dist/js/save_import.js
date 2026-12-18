/* "Upload .sav": reads party + PC boxes from a Pokémon Smeragis save and loads them as
 * imported sets, like pasting the mGBA Lua export (tools/mgba_export) into the import box.
 * Tables and save layout come from js/data/save_import_data.js (bat/generate_save_import_data.py).
 */
(function () {
	'use strict';

	var DATA = window.SAVE_IMPORT_DATA;

	// Position of substructs 0..3 for each personality % 24
	var SUBSTRUCT_ORDER = [
		[0, 1, 2, 3], [0, 1, 3, 2], [0, 2, 1, 3], [0, 3, 1, 2], [0, 2, 3, 1], [0, 3, 2, 1],
		[1, 0, 2, 3], [1, 0, 3, 2], [2, 0, 1, 3], [3, 0, 1, 2], [2, 0, 3, 1], [3, 0, 2, 1],
		[1, 2, 0, 3], [1, 3, 0, 2], [2, 1, 0, 3], [3, 1, 0, 2], [2, 3, 0, 1], [3, 2, 0, 1],
		[1, 2, 3, 0], [1, 3, 2, 0], [2, 1, 3, 0], [3, 1, 2, 0], [2, 3, 1, 0], [3, 2, 1, 0]
	];
	var HP_TYPES = ['Fighting', 'Flying', 'Poison', 'Ground', 'Rock', 'Bug', 'Ghost', 'Steel',
		'Fire', 'Water', 'Grass', 'Electric', 'Psychic', 'Ice', 'Dragon', 'Dark'];
	var SETDEX_NAMES = ['SETDEX_SV', 'SETDEX_SS', 'SETDEX_SM', 'SETDEX_XY', 'SETDEX_BW',
		'SETDEX_DPP', 'SETDEX_ADV', 'SETDEX_GSC', 'SETDEX_RBY'];

	function u16(b, o) { return b[o] | (b[o + 1] << 8); }
	function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }

	/* ---------- save reading ---------- */

	function readSlot(bytes, L) {
		var sectorCount = Math.floor(bytes.length / L.sectorSize);
		var best = null;
		for (var s = 0; s < L.numSlots; s++) {
			var slot = {counter: -1, sectors: {}, valid: 0};
			for (var i = 0; i < L.sectorsPerSlot; i++) {
				var idx = s * L.sectorsPerSlot + i;
				if (idx >= sectorCount) break;
				var base = idx * L.sectorSize;
				var id = u16(bytes, base + L.sectorSize - 12);
				if (u32(bytes, base + L.sectorSize - 8) !== L.signature || id >= L.sectorsPerSlot) continue;
				slot.sectors[id] = base;
				slot.counter = Math.max(slot.counter, u32(bytes, base + L.sectorSize - 4));
				slot.valid++;
			}
			if (slot.valid === L.sectorsPerSlot && (!best || slot.counter > best.counter)) best = slot;
		}
		if (!best) throw new Error('No valid save data found in this file.');
		return best;
	}

	function joinBlock(bytes, slot, L, range) {
		var out = new Uint8Array((range[1] - range[0] + 1) * L.sectorDataSize);
		for (var id = range[0]; id <= range[1]; id++) {
			var base = slot.sectors[id];
			out.set(bytes.subarray(base, base + L.sectorDataSize), (id - range[0]) * L.sectorDataSize);
		}
		return out;
	}

	function readBoxMon(b, o) {
		var personality = u32(b, o);
		var otId = u32(b, o + 4);
		var flags = b[o + 19];
		if (!((flags >> 1) & 1) || (flags & 1)) return null; // no species / bad egg

		var key = (personality ^ otId) >>> 0;
		var words = [];
		var sum = 0;
		for (var w = 0; w < 12; w++) {
			var v = (u32(b, o + 32 + w * 4) ^ key) >>> 0;
			words.push(v);
			sum = (sum + (v & 0xFFFF) + (v >>> 16)) & 0xFFFF;
		}
		if (sum !== u16(b, o + 28)) return {invalid: true};

		var order = SUBSTRUCT_ORDER[personality % 24];
		var ss0 = words.slice(order[0] * 3, order[0] * 3 + 3);
		var ss1 = words.slice(order[1] * 3, order[1] * 3 + 3);
		var ss2 = words.slice(order[2] * 3, order[2] * 3 + 3);
		var ss3 = words.slice(order[3] * 3, order[3] * 3 + 3);
		var hiddenNatureModifier = (b[o + 18] >> 3) & 0x1F;

		return {
			species: ss0[0] & 0x7FF,
			heldItem: (ss0[0] >>> 16) & 0x3FF,
			experience: ss0[1] & 0x1FFFFF,
			moves: [ss1[0] & 0x7FF, (ss1[0] >>> 16) & 0x7FF, ss1[1] & 0x7FF, (ss1[1] >>> 16) & 0x7FF],
			hyperTrained: {
				hp: (ss1[1] >>> 30) & 1, at: (ss1[1] >>> 31) & 1, df: (ss1[2] >>> 7) & 1,
				sp: (ss1[2] >>> 15) & 1, sa: (ss1[2] >>> 23) & 1, sd: (ss1[2] >>> 31) & 1
			},
			evs: {
				hp: ss2[0] & 0xFF, at: (ss2[0] >>> 8) & 0xFF, df: (ss2[0] >>> 16) & 0xFF,
				sp: ss2[0] >>> 24, sa: ss2[1] & 0xFF, sd: (ss2[1] >>> 8) & 0xFF
			},
			ivs: {
				hp: ss3[1] & 0x1F, at: (ss3[1] >>> 5) & 0x1F, df: (ss3[1] >>> 10) & 0x1F,
				sp: (ss3[1] >>> 15) & 0x1F, sa: (ss3[1] >>> 20) & 0x1F, sd: (ss3[1] >>> 25) & 0x1F
			},
			isEgg: !!((flags >> 2) & 1) || !!((ss3[1] >>> 30) & 1),
			abilityNum: (ss3[2] >>> 29) & 3,
			nature: (personality % 25) ^ hiddenNatureModifier
		};
	}

	function parseSave(bytes) {
		var L = DATA.layout;
		var slot = readSlot(bytes, L);
		var sb1 = joinBlock(bytes, slot, L, L.sectorIdSaveBlock1);
		var storage = joinBlock(bytes, slot, L, L.sectorIdStorage);

		var partyCount = sb1[L.partyCountOffset];
		if (partyCount > 6) throw new Error('Invalid party size (' + partyCount + '): this save does not match the current build.');

		var party = [], box = [], dead = [], invalid = 0, total = 0;
		function keep(list, mon) {
			if (!mon) return;
			total++;
			if (mon.invalid) { invalid++; return; }
			if (!mon.isEgg && mon.species) list.push(mon);
		}
		for (var i = 0; i < partyCount; i++) {
			var off = L.partyOffset + i * L.partyMonSize;
			var mon = readBoxMon(sb1, off);
			if (mon && !mon.invalid) mon.level = sb1[off + L.levelOffset];
			keep(party, mon);
		}
		// The last PC box (the one before Box 1, scrolling left) is the dead box: it goes to the Trash
		var deadStart = (L.totalBoxes - 1) * L.inBoxCount;
		for (var j = 0; j < L.totalBoxes * L.inBoxCount; j++) {
			keep(j >= deadStart ? dead : box, readBoxMon(storage, L.boxesOffset + j * L.boxMonSize));
		}
		if (total && invalid > total / 2) throw new Error('This does not look like a Pokémon Smeragis save.');
		return {party: party, box: box, dead: dead};
	}

	/* ---------- same rules as the Lua export ---------- */

	function expForLevel(curve, n) {
		var G = DATA.growth;
		switch (curve) {
		case G.GROWTH_ERRATIC:
			if (n <= 50) return Math.floor(((100 - n) * n * n * n) / 50);
			if (n <= 68) return Math.floor(((150 - n) * n * n * n) / 100);
			if (n <= 98) return Math.floor(Math.floor((1911 - 10 * n) / 3) * n * n * n / 500);
			return Math.floor((160 - n) * n * n * n / 100);
		case G.GROWTH_FLUCTUATING:
			if (n < 15) return Math.floor((Math.floor((n + 1) / 3) + 24) * n * n * n / 50);
			if (n <= 36) return Math.floor((n + 14) * n * n * n / 50);
			return Math.floor((Math.floor(n / 2) + 32) * n * n * n / 50);
		case G.GROWTH_MEDIUM_SLOW:
			return Math.floor((6 * n * n * n) / 5) - (15 * n * n) + (100 * n) - 140;
		case G.GROWTH_FAST:
			return Math.floor((4 * n * n * n) / 5);
		case G.GROWTH_SLOW:
			return Math.floor((5 * n * n * n) / 4);
		default:
			return n * n * n;
		}
	}

	function levelFromExp(species, exp) {
		var curve = DATA.curves[species - 1];
		var level = 1;
		while (level < 100 && exp >= expForLevel(curve, level + 1)) level++;
		return level;
	}

	function abilityName(mon) {
		var a = DATA.abilities[mon.species * 3 + mon.abilityNum];
		if (!a || a === 'None') a = DATA.abilities[mon.species * 3];
		return a || 'None';
	}

	function hiddenPowerType(iv) {
		var bits = (iv.hp % 2) + 2 * (iv.at % 2) + 4 * (iv.df % 2) + 8 * (iv.sp % 2) + 16 * (iv.sa % 2) + 32 * (iv.sd % 2);
		return HP_TYPES[Math.floor(bits * 5 / 21)];
	}

	// How many ROM species share each display name ("Minior" x7, "Calyrex" x3...)
	var DISPLAY_NAME_COUNT = {};
	(DATA.species || []).forEach(function (name) {
		DISPLAY_NAME_COUNT[name] = (DISPLAY_NAME_COUNT[name] || 0) + 1;
	});

	/** Calc species for a ROM species id. A unique display name the calc already knows keeps the
	 * usual import mapping; names shared by several forms, or unknown to the calc ("Sawsbuck" is
	 * Sawsbuck-Spring), use the exact per-id name from the generator (calcSpecies). */
	function importSpeciesName(speciesId) {
		var display = DATA.species[speciesId - 1] || '';
		var resolved = resolveImportedSpeciesName(display);
		if (calc.SPECIES[9][resolved] && DISPLAY_NAME_COUNT[display] === 1) return resolved;
		var exact = DATA.calcSpecies && DATA.calcSpecies[speciesId - 1];
		return exact && calc.SPECIES[9][exact] ? exact : resolved;
	}

	/** Set object in the same shape addSets() (moveset_import.js) builds from pasted text. */
	function toSet(mon, nameProp) {
		var speciesName = importSpeciesName(mon.species);
		if (!calc.SPECIES[9][speciesName]) return null;

		var poke = $.extend({}, calc.SPECIES[9][speciesName]);
		poke.name = speciesName;
		poke.nameProp = nameProp;
		poke.isCustomSet = true;
		var item = mon.heldItem ? DATA.items[mon.heldItem - 1] : '';
		poke.item = item && calc.ITEMS[9].indexOf(item) !== -1 ? item : undefined;
		poke.ability = abilityName(mon);
		poke.level = mon.level || levelFromExp(mon.species, mon.experience);
		poke.nature = DATA.natures[mon.nature] || 'Hardy';
		poke.ivs = {};
		Object.keys(mon.ivs).forEach(function (s) { poke.ivs[s] = mon.hyperTrained[s] ? 31 : mon.ivs[s]; });
		var evTotal = 0;
		Object.keys(mon.evs).forEach(function (s) { evTotal += mon.evs[s]; });
		poke.evs = evTotal > 0 ? $.extend({}, mon.evs) : undefined;
		poke.moves = mon.moves.filter(Boolean).map(function (id) {
			var name = DATA.moves[id] || '';
			if (!name || name === '-') return 'Unknown Move ' + id;
			if (name.toLowerCase() === 'hidden power') return 'Hidden Power ' + hiddenPowerType(mon.ivs);
			return name;
		});
		return poke;
	}

	/* ---------- loading into the calc ---------- */

	var TEAM_KEY = 'saveImportTeam';
	var DEAD_KEY = 'saveImportDead';

	var TEAM_ZONES = '[data-box-role="team"], #team-poke-list';
	var TRASH_ZONES = '[data-box-role="trash"], #trash-box';
	var ZONE_FALLBACK = {team: '#team-poke-list', box1: '#box-poke-list', trash: '#trash-box'};

	// Each slot panel (doubles) has its own copy of a set: all the copies move together.
	// The ally panels have no Trash: there a dead Pokémon is just taken off the list.
	function moveSets(setIds, role) {
		$('.trainer-pok.left-side').each(function () {
			if (!setIds[this.dataset.id]) return;
			var $zone = $(this).closest('fieldset').find('[data-box-role="' + role + '"]').first();
			if (!$zone.length && role === 'trash' && $(this).closest('.ally-list-region').length) {
				$(this).remove();
				return;
			}
			if (!$zone.length) $zone = $(ZONE_FALLBACK[role]);
			$zone.append(this);
		});
	}

	function moveToTeam(setIds) {
		moveSets(setIds, 'team');
	}

	function idSet(key) {
		var ids = [];
		try { ids = JSON.parse(localStorage.getItem(key) || '[]'); } catch (e) {}
		var set = {};
		ids.forEach(function (id) { set[id] = true; });
		return set;
	}

	function idsIn(zones) {
		var ids = {};
		$(zones).find('.trainer-pok.left-side').each(function () { ids[this.dataset.id] = true; });
		return Object.keys(ids);
	}

	// On page load the calc puts every imported set in the Box: put the saved Team and dead box back
	function restoreTeam() {
		if (!localStorage.customsets) return;
		moveToTeam(idSet(TEAM_KEY));
		moveSets(idSet(DEAD_KEY), 'trash');
	}

	function rememberTeam() {
		try {
			localStorage.setItem(TEAM_KEY, JSON.stringify(idsIn(TEAM_ZONES)));
			localStorage.setItem(DEAD_KEY, JSON.stringify(idsIn(TRASH_ZONES)));
		} catch (e) {}
	}

	// Right click: Team -> Box, anywhere else -> Team
	$(document).on('contextmenu', '.trainer-pok.left-side', function (ev) {
		ev.preventDefault();
		var setIds = {};
		setIds[this.dataset.id] = true;
		moveSets(setIds, $(this).closest(TEAM_ZONES).length ? 'box1' : 'team');
		rememberTeam();
	});

	// Same as the "Remove Pokémon from all boxes" button, without the confirm dialog,
	// and also dropping the old imported sets from the set lists.
	function clearImportedSets() {
		SETDEX_NAMES.forEach(function (name) {
			var dex = window[name];
			if (!dex) return;
			Object.keys(dex).forEach(function (species) {
				Object.keys(dex[species]).forEach(function (set) {
					if (dex[species][set] && dex[species][set].isCustomSet) delete dex[species][set];
				});
			});
		});
		localStorage.removeItem('customsets');
		localStorage.removeItem(TEAM_KEY);
		localStorage.removeItem(DEAD_KEY);
		$(allPokemon('#importedSetsOptions')).hide();
		loadDefaultLists();
		$('.dropzone').empty();
	}

	function importSave(parsed, keepSelection) {
		// Live update: keep the Pokémon you are calcing with selected if it is still in the save
		var previous = {};
		if (keepSelection) {
			['p1', 'p3'].forEach(function (slot) { previous[slot] = $('#' + slot + ' .set-selector').val(); });
		}
		clearImportedSets();
		var used = {};
		var partyIds = {};
		var deadIds = {};
		var skipped = [];
		var count = 0;

		function add(mon, inParty, isDead) {
			var species = DATA.species[mon.species - 1] || ('#' + mon.species);
			// Duplicates of the same species get "Custom Set 2", "Custom Set 3"...
			var base = importSpeciesName(mon.species);
			used[base] = (used[base] || 0) + 1;
			var nameProp = used[base] === 1 ? 'Custom Set' : 'Custom Set ' + used[base];
			var poke = toSet(mon, nameProp);
			if (!poke) {
				skipped.push(species);
				return;
			}
			addToDex(poke);
			addBoxed(poke);
			if (inParty) partyIds[poke.name + ' (' + poke.nameProp + ')'] = true;
			if (isDead) deadIds[poke.name + ' (' + poke.nameProp + ')'] = true;
			count++;
		}
		parsed.party.forEach(function (m) { add(m, true); });
		parsed.box.forEach(function (m) { add(m, false); });
		parsed.dead.forEach(function (m) { add(m, false, true); });

		// Party members go straight to the Team area, the dead box to the Trash (remembered across reloads)
		try {
			localStorage.setItem(TEAM_KEY, JSON.stringify(Object.keys(partyIds)));
			localStorage.setItem(DEAD_KEY, JSON.stringify(Object.keys(deadIds)));
		} catch (e) {}
		moveToTeam(partyIds);
		moveSets(deadIds, 'trash');

		if (count) {
			$(allPokemon('#importedSetsOptions')).css('display', 'inline');
			var kept = false;
			Object.keys(previous).forEach(function (slot) {
				var setId = previous[slot];
				if (setId && document.querySelector('.trainer-pok.left-side[data-id="' + setId.replace(/"/g, '\\"') + '"]')) {
					setSlotSet(slot, setId);
					if (slot === 'p1') kept = true;
				}
			});
			if (!kept) selectFirstMon();
		}
		return {count: count, party: Object.keys(partyIds).length, dead: Object.keys(deadIds).length, skipped: skipped};
	}

	var live = null;
	var lastMessage = '';

	function setStatus(text, isError) {
		lastMessage = text;
		$('#save-import-status').text(text).toggleClass('is-error', !!isError);
	}

	function updateLiveUI() {
		var status = live ? live.status() : 'off';
		$('.save-import').toggleClass('is-live', status === 'live');
		$('#save-import-resume').toggle(status === 'paused');
		$('#save-import-stop').toggle(status !== 'off');
		$('#save-import-btn').attr('title', status === 'live'
			? 'Live: Team and Box update automatically every time the game saves (click to load another save). The last PC box, the one before Box 1, goes to the Trash'
			: 'Load the Team and Box from your Pokémon Smeragis save (you can also drop the .sav anywhere on the page). The last PC box, the one before Box 1, goes to the Trash');
	}

	function onSaveData(bytes, fileName, isUpdate) {
		var result = importSave(parseSave(bytes), isUpdate);
		var where = result.party + ' in Team' + (result.dead ? ', ' + result.dead + ' in Trash' : '');
		var msg = fileName + ': ' + result.count + ' Pokémon loaded (' + where + ')';
		if (isUpdate) msg = fileName + ' updated: ' + result.count + ' Pokémon (' + where + ')';
		if (result.skipped.length) msg += ', not found in the calc: ' + result.skipped.join(', ');
		setStatus(msg, false);
	}

	$(document).ready(function () {
		if (!DATA || !$('#save-import-btn').length) return;
		restoreTeam();
		var $file = $('#save-import-file');
		live = LiveSaveFile.create({
			storageKey: 'calc-save',
			onData: onSaveData,
			onError: function (err) { setStatus(err.message || String(err), true); },
			onStatus: updateLiveUI
		});
		$('#save-import-btn').on('click', function () {
			if (!live.pick()) $file.trigger('click');
		});
		$('#save-import-resume').on('click', function () { live.resume(); });
		$('#save-import-stop').on('click', function () {
			live.stop();
			setStatus('Live updates stopped', false);
		});
		$file.on('change', function () {
			var file = this.files && this.files[0];
			this.value = '';
			live.loadFile(file);
		});
		// "Remove Pokémon from all boxes" also stops following the save file
		$('#clearSets').on('click', function () {
			if (!localStorage.customsets) live.stop();
		});
		updateLiveUI();
		if (localStorage.customsets) live.restore();

		// Drop a .sav anywhere on the page. Capture phase, so the box drag & drop
		// handlers never see file drags.
		function hasFiles(e) {
			var types = e.dataTransfer && e.dataTransfer.types;
			return !!types && Array.prototype.indexOf.call(types, 'Files') >= 0;
		}
		var depth = 0;
		window.addEventListener('dragenter', function (e) {
			if (!hasFiles(e)) return;
			e.preventDefault();
			depth++;
			document.body.classList.add('save-import-dragging');
		}, true);
		window.addEventListener('dragleave', function (e) {
			if (!hasFiles(e)) return;
			depth = Math.max(0, depth - 1);
			if (!depth) document.body.classList.remove('save-import-dragging');
		}, true);
		window.addEventListener('dragover', function (e) {
			if (!hasFiles(e)) return;
			e.preventDefault();
			e.stopPropagation();
		}, true);
		window.addEventListener('drop', function (e) {
			if (!hasFiles(e)) return;
			e.preventDefault();
			e.stopPropagation();
			depth = 0;
			document.body.classList.remove('save-import-dragging');
			live.drop(e);
		}, true);
	});
})();
