/* Smeragis .sav reader (browser + node).
 * Returns the species / met location of every Pokémon in the party and PC boxes,
 * using the layout exported in data/save-data.js (window.PorydexSaveData.layout).
 */
(function (root) {
	'use strict';

	// Position of substructs 0..3 for each personality % 24
	var SUBSTRUCT_ORDER = [
		[0, 1, 2, 3], [0, 1, 3, 2], [0, 2, 1, 3], [0, 3, 1, 2], [0, 2, 3, 1], [0, 3, 2, 1],
		[1, 0, 2, 3], [1, 0, 3, 2], [2, 0, 1, 3], [3, 0, 1, 2], [2, 0, 3, 1], [3, 0, 2, 1],
		[1, 2, 0, 3], [1, 3, 0, 2], [2, 1, 0, 3], [3, 1, 0, 2], [2, 3, 0, 1], [3, 2, 0, 1],
		[1, 2, 3, 0], [1, 3, 2, 0], [2, 1, 3, 0], [3, 1, 2, 0], [2, 3, 1, 0], [3, 2, 1, 0]
	];

	function u16(b, o) { return b[o] | (b[o + 1] << 8); }
	function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }

	// Pick the save slot with every sector present and the highest save counter.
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
		var s0 = order[0] * 3, s3 = order[3] * 3;
		return {
			species: words[s0] & 0x7FF,
			isEgg: !!((flags >> 2) & 1) || !!((words[s3 + 1] >>> 30) & 1),
			metLocation: (words[s3] >>> 8) & 0xFF,
			metLevel: (words[s3] >>> 16) & 0x7F
		};
	}

	/**
	 * @param {Uint8Array} bytes raw .sav contents
	 * @param {object} data window.PorydexSaveData
	 * @returns {Array<{species:number,isEgg:boolean,metLocation:number,metLevel:number}>}
	 */
	function parseSave(bytes, data) {
		var L = data.layout;
		var slot = readSlot(bytes, L);
		var sb1 = joinBlock(bytes, slot, L, L.sectorIdSaveBlock1);
		var storage = joinBlock(bytes, slot, L, L.sectorIdStorage);

		var partyCount = sb1[L.partyCountOffset];
		if (partyCount > 6) throw new Error('Invalid party size (' + partyCount + '): this save does not match the current build.');

		var found = [];
		for (var i = 0; i < partyCount; i++) found.push(readBoxMon(sb1, L.partyOffset + i * L.partyMonSize));
		for (var j = 0; j < L.totalBoxes * L.inBoxCount; j++) found.push(readBoxMon(storage, L.boxesOffset + j * L.boxMonSize));

		found = found.filter(Boolean);
		var invalid = found.filter(function (m) { return m.invalid; }).length;
		if (found.length && invalid > found.length / 2) throw new Error('This does not look like a Pokémon Smeragis save.');
		return found.filter(function (m) { return !m.invalid && m.species; });
	}

	var api = {parseSave: parseSave};
	if (typeof module !== 'undefined' && module.exports) module.exports = api;
	root.PorydexSaveReader = api;
})(typeof window !== 'undefined' ? window : this);
