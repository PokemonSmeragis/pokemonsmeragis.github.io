// site/js/rom-sprites.js
// Serves the sprites and icons exported from the ROM by build_rom_sprites.py.
// Species missing from data/rom-sprites.js keep the Showdown images.

(function () {
	// Absolute base: the router rewrites the URL, so page-relative paths would break.
	var script = document.currentScript;
	var base = script && script.src ? script.src.replace(/js\/rom-sprites\.js(?:[?#].*)?$/, '') : '';
	var available = window.PorydexRomSprites || {};

	var KINDS = {
		front: {flag: 'f', folder: 'front'},
		frontShiny: {flag: 'F', folder: 'front-shiny'},
		back: {flag: 'b', folder: 'back'},
		backShiny: {flag: 'B', folder: 'back-shiny'},
		icon: {flag: 'i', folder: 'icons'}
	};

	function has(id, kind) {
		if (!Object.prototype.hasOwnProperty.call(available, id)) return false;
		return available[id].indexOf(KINDS[kind].flag) >= 0;
	}

	function url(id, kind) {
		return base + 'sprites/' + KINDS[kind].folder + '/' + id + '.png';
	}

	// GBA sprites are 64x64: shown at 2x so the pixels stay even.
	function img(id, kind, className) {
		return '<img src="' + url(id, kind) + '" alt="" width="128" height="128" class="' + (className || 'rom-sprite') + '" />';
	}

	function cell(id, kind) {
		return '<td>' + (has(id, kind) ? img(id, kind) : '') + '</td>';
	}

	function detailsHTML(id) {
		var buf = '<li class="resultheader"><h3>In-game sprites</h3></li>';
		buf += '<li class="content"><table class="sprites"><tr>' + cell(id, 'front') + cell(id, 'frontShiny') + '</tr></table>';
		buf += '<table class="sprites"><tr>' + cell(id, 'back') + cell(id, 'backShiny') + '</tr></table>';
		buf += '<div style="clear:left"></div></li>';
		return buf;
	}

	window.PorydexSprites = {has: has, url: url, img: img, detailsHTML: detailsHTML};

	if (!window.Dex || !Dex.getPokemonIcon) return;
	var showdownIcon = Dex.getPokemonIcon;

	function iconId(pokemon) {
		var id = toID(pokemon);
		if (pokemon && typeof pokemon === 'object') {
			if (pokemon.speciesForme) id = toID(pokemon.speciesForme);
			if (pokemon.species) id = toID(pokemon.species);
			if (pokemon.volatiles && pokemon.volatiles.formechange && !pokemon.volatiles.transform) {
				id = toID(pokemon.volatiles.formechange[1]);
			}
		}
		if (has(id, 'icon')) return id;
		var species = id && Dex.species.get(id);
		return species && has(species.id, 'icon') ? species.id : '';
	}

	Dex.getPokemonIcon = function (pokemon, facingLeft) {
		var id = iconId(pokemon);
		if (!id) return showdownIcon.call(this, pokemon, facingLeft);
		var fainted = pokemon && pokemon.fainted ? ';opacity:.3;filter:grayscale(100%) brightness(.5)' : '';
		// 32x32 icon centered in the 40x30 .picon box
		return "background:transparent url('" + url(id, 'icon') + "') no-repeat scroll 4px -2px" + fainted;
	};
})();
