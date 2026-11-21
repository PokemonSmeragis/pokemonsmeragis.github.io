/* Save upload state for the Encounters tab.
 * - covered locations: a Pokémon in the party / PC boxes was caught there (met location)
 * - dupes: every species in the evolutionary family of a Pokémon in the party / PC boxes
 */
(function () {
	'use strict';

	var STORE_KEY = 'porydex-save-v1';
	var DATA = window.PorydexSaveData;
	var listeners = [];
	var state = null; // {fileName, mons: [{species, mapsec}]}
	var covered = {}; // mapsec -> true
	var dupes = {};   // family -> true

	function id(text) { return String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ''); }

	// Union-find over the dex: prevo / evos / base species (regional forms share a family)
	var familyOf = (function () {
		var parent = null;
		function find(x) {
			while (parent[x] !== x) {
				parent[x] = parent[parent[x]];
				x = parent[x];
			}
			return x;
		}
		function union(a, b) {
			if (!(a in parent) || !(b in parent)) return;
			var ra = find(a), rb = find(b);
			if (ra !== rb) parent[rb] = ra;
		}
		return function (key) {
			if (!parent) {
				parent = {};
				var dex = window.BattlePokedex || {};
				Object.keys(dex).forEach(function (k) { parent[k] = k; });
				Object.keys(dex).forEach(function (k) {
					var sp = dex[k];
					if (sp.prevo) union(k, id(sp.prevo));
					if (sp.baseSpecies) union(k, id(sp.baseSpecies));
					(sp.evos || []).forEach(function (e) { union(k, id(e)); });
				});
			}
			return key in parent ? find(key) : key;
		};
	})();

	function rebuild() {
		covered = {};
		dupes = {};
		if (!state) return;
		state.mons.forEach(function (m) {
			dupes[familyOf(m.species)] = true;
			if (m.mapsec != null) covered[m.mapsec] = true;
		});
	}

	function notify() {
		listeners.forEach(function (fn) { try { fn(); } catch (e) {} });
	}

	function persist() {
		try {
			if (state) window.localStorage.setItem(STORE_KEY, JSON.stringify(state));
			else window.localStorage.removeItem(STORE_KEY);
		} catch (e) {}
	}

	function restore() {
		try {
			var raw = window.localStorage.getItem(STORE_KEY);
			if (raw) state = JSON.parse(raw);
		} catch (e) {
			state = null;
		}
		rebuild();
	}

	/** BattleLocationdex key (or location name) -> MAPSEC index */
	function locationMapsec(key, name) {
		if (!DATA) return null;
		var lookup = DATA.mapToMapsec;
		var candidates = [
			id(key).replace(/^porydexstatic/, '').replace(/(morning|day|evening|night)$/, ''),
			id(name)
		];
		for (var i = 0; i < candidates.length; i++) {
			var c = candidates[i];
			if (!c) continue;
			if (lookup[c] != null) return lookup[c];
			var trimmed = c.replace(/\d+$/, '');
			if (lookup[trimmed] != null) return lookup[trimmed];
		}
		return null;
	}

	window.PorydexSave = {
		available: !!(DATA && window.PorydexSaveReader),
		active: function () { return !!state; },
		fileName: function () { return state ? state.fileName : ''; },
		isDupe: function (speciesId) { return !!state && !!dupes[familyOf(id(speciesId))]; },
		locationMapsec: locationMapsec,
		isMapsecCovered: function (mapsec) { return !!state && mapsec != null && !!covered[mapsec]; },
		isCovered: function (locationKey, locationName) {
			if (!state) return false;
			var ms = locationMapsec(locationKey, locationName);
			return ms != null && !!covered[ms];
		},
		onChange: function (fn) { listeners.push(fn); },
		// One-line explanation shown under the page header
		hintHTML: function () {
			if (!DATA || !window.PorydexSaveReader) return '';
			return '<p class="pfx-save-hint">Drop your <b>.sav</b> file anywhere on the page (or use <b>Upload .sav</b> at the top) ' +
				'to see which locations you have covered and the encounter rates without dupes in the Encounters tab.</p>';
		},
		clear: function () {
			state = null;
			rebuild();
			persist();
			notify();
		},
		/** Parse a .sav and make it the current save (throws if the file is not valid). */
		applyBytes: function (bytes, fileName) {
			var M = DATA.layout.metloc;
			var mons = window.PorydexSaveReader.parseSave(bytes, DATA)
				.filter(function (m) { return !m.isEgg && DATA.species[m.species]; })
				.map(function (m) {
					// Starters, trades, events and hatched eggs don't cover a location
					var special = m.metLocation >= M.bag || m.metLevel === 0;
					return {species: DATA.species[m.species], mapsec: special ? null : m.metLocation};
				});
			state = {fileName: fileName, mons: mons};
			rebuild();
			persist();
			notify();
		}
	};

	/* ---------- site-wide UI: topbar button + drag & drop anywhere ---------- */

	function mountUI() {
		var api = window.PorydexSave;
		var nav = document.querySelector('.pfx-topbar .nav');
		if (!api.available || !nav) return;

		var li = document.createElement('li');
		li.className = 'pfx-save';
		li.innerHTML =
			'<button type="button" class="button pfx-save-load"></button>' +
			'<button type="button" class="button pfx-save-resume" title="The browser needs your permission again to keep reading the save file">Resume live</button>' +
			'<button type="button" class="button pfx-save-clear" title="Remove save">&times;</button>' +
			'<input type="file" class="pfx-save-file" accept=".sav,.srm,.sa1,.sa2,.sa3" hidden />';
		nav.insertBefore(li, nav.querySelector('.nav-last'));

		var loadBtn = li.querySelector('.pfx-save-load');
		var clearBtn = li.querySelector('.pfx-save-clear');
		var resumeBtn = li.querySelector('.pfx-save-resume');
		var input = li.querySelector('.pfx-save-file');

		var overlay = document.createElement('div');
		overlay.className = 'pfx-save-overlay';
		overlay.innerHTML = '<div>Drop your .sav to load it</div>';
		document.body.appendChild(overlay);

		var toast = document.createElement('div');
		toast.className = 'pfx-save-toast';
		document.body.appendChild(toast);
		var toastTimer = null;

		function showToast(msg, isError) {
			toast.textContent = msg;
			toast.className = 'pfx-save-toast is-visible' + (isError ? ' is-error' : '');
			clearTimeout(toastTimer);
			toastTimer = setTimeout(function () { toast.className = 'pfx-save-toast'; }, isError ? 6000 : 2500);
		}

		var live = window.LiveSaveFile ? LiveSaveFile.create({
			storageKey: 'porydex-save',
			onData: function (bytes, fileName, isUpdate) {
				api.applyBytes(bytes, fileName);
				showToast(isUpdate ? 'Save updated' : 'Loaded ' + fileName);
			},
			onError: function (err) { showToast(err.message || String(err), true); },
			onStatus: function () { update(); }
		}) : null;

		function update() {
			var active = api.active();
			var liveStatus = live ? live.status() : 'off';
			loadBtn.textContent = active ? api.fileName() : 'Upload .sav';
			loadBtn.title = !active ? 'Load your save: covered locations and encounter rates without dupes (Encounters tab)'
				: liveStatus === 'live' ? 'Live: updates automatically every time the game saves (click to load another save)'
				: 'Save loaded (click to load another one)';
			li.classList.toggle('is-active', active);
			li.classList.toggle('is-live', active && liveStatus === 'live');
			resumeBtn.style.display = active && liveStatus === 'paused' ? '' : 'none';
			clearBtn.style.display = active ? '' : 'none';
			// the button width can change how the topbar wraps: let porydex re-place the panels
			try { window.dispatchEvent(new Event('resize')); } catch (e) {}
		}

		loadBtn.addEventListener('click', function () {
			if (!live || !live.pick()) input.click();
		});
		resumeBtn.addEventListener('click', function () { live.resume(); });
		clearBtn.addEventListener('click', function () {
			if (live) live.stop();
			api.clear();
		});
		input.addEventListener('change', function () {
			var file = input.files && input.files[0];
			input.value = '';
			if (live) live.loadFile(file);
		});

		function hasFiles(e) {
			var types = e.dataTransfer && e.dataTransfer.types;
			return !!types && Array.prototype.indexOf.call(types, 'Files') >= 0;
		}
		var depth = 0;
		window.addEventListener('dragenter', function (e) {
			if (!hasFiles(e)) return;
			e.preventDefault();
			depth++;
			document.body.classList.add('pfx-save-dragging');
		});
		window.addEventListener('dragleave', function (e) {
			if (!hasFiles(e)) return;
			depth = Math.max(0, depth - 1);
			if (!depth) document.body.classList.remove('pfx-save-dragging');
		});
		window.addEventListener('dragover', function (e) {
			if (hasFiles(e)) e.preventDefault();
		});
		window.addEventListener('drop', function (e) {
			if (!hasFiles(e)) return;
			e.preventDefault();
			depth = 0;
			document.body.classList.remove('pfx-save-dragging');
			if (live) live.drop(e);
		});

		api.onChange(update);
		update();
		// Keep following the save file picked on a previous visit
		if (live && api.active()) live.restore();
	}

	restore();
	// Mount right away when the topbar is already parsed: porydex measures the topbar height
	// when the panels are created (router.js), so the button must be there before that.
	if (document.querySelector('.pfx-topbar .nav')) mountUI();
	else document.addEventListener('DOMContentLoaded', mountUI);
})();
