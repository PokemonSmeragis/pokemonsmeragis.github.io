/* "‹ Back" button in the topbar (and Esc): closes the current panel and goes back to the
 * previous one, so opening many Pokémon / moves / abilities does not leave a pile of panels.
 * Must be loaded after router.js (needs the `pokedex` app).
 */
(function () {
	'use strict';

	var app = window.pokedex;
	var nav = document.querySelector('.pfx-topbar .nav');
	if (!app || !nav || !app.panels) return;

	var li = document.createElement('li');
	li.className = 'pfx-nav-back';
	li.innerHTML = '<button type="button" class="button" title="Close this page and go back (Esc)"></button>';
	// After the first item: the Showdown logo is drawn over whatever comes before it.
	// On wide screens CSS moves the button to the left edge of the topbar.
	var first = nav.querySelector('li');
	nav.insertBefore(li, first ? first.nextSibling : nav.firstChild);
	var button = li.firstChild;
	var lastLabel = null;

	function panelLabel(panel) {
		if (!panel) return 'Back';
		if (panel.shortTitle) return String(panel.shortTitle);
		var fragment = String(panel.fragment || '').replace(/^index\.html$/, '');
		if (!fragment || fragment === 'pokemon/' || fragment === 'moves/') return 'Search';
		if (/^encounters\/?$/.test(fragment)) return 'Encounters';
		return 'Back';
	}

	function refresh() {
		var prev = app.i > 0 ? app.panels[app.i - 1] : null;
		var label = prev ? '‹ ' + panelLabel(prev) : '';
		if (label === lastLabel) return;
		lastLabel = label;
		button.textContent = label;
		li.style.display = prev ? '' : 'none';
		// the topbar can wrap on narrow screens: let porydex re-place the panels
		try { window.dispatchEvent(new Event('resize')); } catch (e) {}
	}

	function goBack() {
		if (app.i <= 0) return false;
		app.slicePanel(app.panels[app.i - 1]);
		refresh();
		return true;
	}

	/* ---------- "×" on every panel except the first one ---------- */

	// Close one panel. The last one: same as Back. One in the middle: only that panel goes away,
	// the pages opened after it stay open.
	function closePanel(panel) {
		var k = app.panels.indexOf(panel);
		if (k <= 0) return;
		if (k === app.panels.length - 1) {
			app.slicePanel(app.panels[k - 1]);
			refresh();
			return;
		}
		var shownRight = app.i;
		app.panels.splice(k, 1);
		var next = app.panels[k];
		if (next) next.sourcePanel = app.panels[k - 1];
		panel.remove();
		// keep the same rightmost page in view (or the one that took the closed panel's place)
		if (shownRight > k) shownRight--;
		app.i = Math.min(app.i > k ? app.i - 1 : app.i, app.panels.length - 1);
		app.j = Math.min(app.j > k ? app.j - 1 : app.j, app.i);
		app.focusPanel(Math.min(shownRight, app.panels.length - 1), true);
		app.updateURL();
		refresh();
	}

	function addCloseButton(panel) {
		var el = panel && panel.el;
		if (!el || el.querySelector(':scope > .pfx-panel-close')) return;
		var b = document.createElement('button');
		b.type = 'button';
		b.className = 'pfx-panel-close';
		b.title = 'Close this page';
		b.innerHTML = '&times;';
		b.addEventListener('click', function (e) {
			e.preventDefault();
			e.stopPropagation();
			closePanel(panel);
		});
		el.insertBefore(b, el.firstChild);
		// panels re-render their content: put the button back when that happens
		if (!el.__pfxCloseObserver && window.MutationObserver) {
			el.__pfxCloseObserver = new MutationObserver(function () {
				if (app.panels.indexOf(panel) > 0) addCloseButton(panel);
			});
			el.__pfxCloseObserver.observe(el, {childList: true});
		}
	}

	function ensureCloseButtons() {
		for (var k = 1; k < app.panels.length; k++) addCloseButton(app.panels[k]);
	}

	// Refresh after every navigation / layout change
	['updateURL', 'commitLayout'].forEach(function (name) {
		var original = app[name];
		app[name] = function () {
			var result = original.apply(this, arguments);
			refresh();
			ensureCloseButtons();
			return result;
		};
	});

	button.addEventListener('click', goBack);

	document.addEventListener('keydown', function (e) {
		if (e.key !== 'Escape' || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
		var t = e.target;
		var tag = t && t.tagName ? t.tagName.toUpperCase() : '';
		// Esc inside a search box keeps its usual meaning
		if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
		if (goBack()) e.preventDefault();
	});

	refresh();
})();
