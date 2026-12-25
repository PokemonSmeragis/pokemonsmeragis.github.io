if (!Array.prototype.indexOf) {
	Array.prototype.indexOf = function (searchElement, fromIndex) { // eslint-disable-line no-extend-native
		var k;
		if (this == null) {
			throw new TypeError('"this" equals null or n is undefined');
		}
		var O = Object(this);
		var len = O.length >>> 0;
		if (len === 0) {
			return -1;
		}
		var n = +fromIndex || 0;
		if (Math.abs(n) === Infinity) {
			n = 0;
		}
		if (n >= len) {
			return -1;
		}
		k = Math.max(n >= 0 ? n : len - Math.abs(n), 0);
		while (k < len) {
			if (k in O && O[k] === searchElement) {
				return k;
			}
			k++;
		}
		return -1;
	};
}

function startsWith(string, target) {
	return (string || '').slice(0, target.length) === target;
}

var ACTIVE_CALC_PAIR = { attackerId: "p1", defenderId: "p2" };

function getSlotDisplayName(slotId) {
	switch (slotId) {
		case "p1": return "P1";
		case "p2": return "P2";
		case "p3": return "P3";
		case "p4": return "P4";
		default: return slotId || "";
	}
}

function remapCloneIds($root, suffix) {
	var idMap = {};
	$root.find("[id]").each(function () {
		var oldId = this.id;
		var newId = oldId + suffix;
		idMap[oldId] = newId;
		this.id = newId;
	});
	var refAttrs = ["for", "aria-describedby", "aria-labelledby"];
	for (var i = 0; i < refAttrs.length; i++) {
		var attr = refAttrs[i];
		$root.find("[" + attr + "]").each(function () {
			var value = this.getAttribute(attr);
			if (!value) return;
			var mapped = value.split(/\s+/).map(function (token) {
				return idMap[token] || token;
			}).join(" ");
			this.setAttribute(attr, mapped);
		});
	}
}

function clonePokemonRegion(sourceId, targetId, legendText, setClass) {
	var $sourceRegion = $("#" + sourceId).closest("div[aria-label]");
	if (!$sourceRegion.length) {
		return null;
	}
	var suffix = "_" + targetId;
	var $clone = $sourceRegion.clone();
	remapCloneIds($clone, suffix);
	var $fieldset = $clone.find("#" + sourceId + suffix);
	$fieldset.attr("id", targetId);
	var $legend = $fieldset.find("legend").first();
	$legend.contents().filter(function () {
		return this.nodeType === 3;
	}).first().replaceWith(legendText + " ");
	var $legendIcon = $legend.find("#" + sourceId + "mon" + suffix);
	$legendIcon.attr("id", targetId + "mon").attr("src", "");
	$fieldset.find(".set-selector").removeClass("player opposing").addClass(setClass);
	$clone.attr("aria-label", legendText).addClass("format-specific doubles doubles-extra-slot");
	return $clone;
}

function ensureDoublesRow($baseRegion, $extraRegion, rowClass) {
	if (!$baseRegion.length || !$extraRegion.length) {
		return;
	}
	var $parent = $baseRegion.parent();
	if ($parent.hasClass("doubles-slot-row") && $parent.hasClass(rowClass)) {
		$parent.append($baseRegion);
		$parent.append($extraRegion);
		return;
	}
	var $row = $('<div class="doubles-slot-row ' + rowClass + '"></div>');
	$baseRegion.before($row);
	$row.append($baseRegion);
	$row.append($extraRegion);
}

function assignAllyListMetadata($region, slotId) {
	if (!$region.length) {
		return;
	}
	$region.attr("data-target-slot", slotId).addClass("ally-list-region");
	var $fieldset = $region.find("fieldset.poke-info").first();
	$fieldset.attr("data-target-slot", slotId).addClass("ally-list-panel");
	$fieldset.find(".box-poke").each(function () {
		var id = this.id || "";
		var role = "";
		if (startsWith(id, "team-poke-list")) {
			role = "team";
		} else if (startsWith(id, "box-poke-list2")) {
			role = "box2";
		} else if (startsWith(id, "box-poke-list")) {
			role = "box1";
		} else if (startsWith(id, "trash-box")) {
			role = "trash";
		}
		$(this).attr("data-target-slot", slotId).attr("data-box-role", role).addClass("ally-slot-list");
	});
	$fieldset.find(".trainer-pok.left-side").attr("data-target-slot", slotId);
}

function createAllyListClone(slotId) {
	var $sourceRegion = $("#team-poke-list").closest("div[aria-label]");
	if (!$sourceRegion.length) {
		return null;
	}
	var suffix = "_" + slotId + "_list";
	var $clone = $sourceRegion.clone();
	remapCloneIds($clone, suffix);
	$clone.attr("aria-label", "trainer-poks-" + slotId)
		.attr("data-target-slot", slotId)
		.addClass("format-specific doubles doubles-extra-slot ally-list-region");
	var $fieldset = $clone.find("fieldset.poke-info").first();
	$fieldset.attr("id", "trainer-mons-" + slotId);
	$fieldset.find("legend").first().text("Team/Box (" + getSlotDisplayName(slotId) + ")");
	if (slotId === "p3") {
		$fieldset.find("legend").first().after(
			'<div class="partner-section" data-target-slot="p3">' +
				'<legend align="center">Partner</legend>' +
				'<select class="partner-select" data-target-slot="p3" aria-label="Battle partner">' +
					'<option value="">No partner</option>' +
				'</select>' +
				'<div class="partner-pok-list" data-target-slot="p3"></div>' +
			'</div>' +
			'<hr>'
		);
	}
	var trashId = "#trash-box" + suffix;
	var showCcId = "#show-cc" + suffix;
	var $trashSection = $clone.find(trashId).closest("div");
	if ($trashSection.length) {
		$trashSection.prev("hr").remove();
		$trashSection.remove();
	}
	var $ccSection = $clone.find(showCcId).closest("div");
	if ($ccSection.length) {
		$ccSection.prev("hr").remove();
		$ccSection.remove();
	}
	return $clone;
}

function assignEnemyPanelMetadata($region, slotId) {
	if (!$region.length) {
		return;
	}
	$region.attr("data-target-slot", slotId).addClass("enemy-team-region");
	var $fieldset = $region.find("fieldset.poke-info").first();
	$fieldset.attr("data-target-slot", slotId).addClass("enemy-team-panel");
	$region.find(".trainer-pok-list-opposing").attr("data-target-slot", slotId).addClass("enemy-slot-list");
	$fieldset.find("button").each(function () {
		var id = this.id || "";
		if (startsWith(id, "previous-trainer")) {
			$(this).attr("data-target-slot", slotId).attr("data-trainer-nav", "previous").addClass("trainer-nav-btn");
		} else if (startsWith(id, "next-trainer")) {
			$(this).attr("data-target-slot", slotId).attr("data-trainer-nav", "next").addClass("trainer-nav-btn");
		} else if (startsWith(id, "reset-trainer")) {
			$(this).attr("data-target-slot", slotId).attr("data-trainer-nav", "reset").addClass("trainer-nav-btn");
		}
	});
}

function createEnemyTeamClone(slotId) {
	var $sourceRegion = $(".trainer-pok-list-opposing").first().closest("div[aria-label]");
	if (!$sourceRegion.length) {
		return null;
	}
	var suffix = "_" + slotId + "_enemy";
	var $clone = $sourceRegion.clone();
	remapCloneIds($clone, suffix);
	$clone.attr("aria-label", "trainer-poks-" + slotId)
		.attr("data-target-slot", slotId)
		.addClass("format-specific doubles doubles-extra-slot enemy-team-region");
	var $fieldset = $clone.find("fieldset.poke-info").first();
	$fieldset.attr("id", "trainer-mons-opposing-" + slotId);
	$fieldset.find("legend").first().text("OPPOSING TEAM (" + getSlotDisplayName(slotId) + ")");
	$clone.find(".trainer-pok-list-opposing").empty();
	return $clone;
}

function injectDoublesControls() {
	if (!$("#doubles-matchup-controls").length) {
		$(".main-result-group").after(
			'<div id="doubles-matchup-controls" class="format-specific doubles doubles-matchup-controls">' +
				'<div class="doubles-matchup-title">Doubles Pair Filters</div>' +
				'<div class="doubles-matchup-buttons">' +
					'<button type="button" class="doubles-matchup-btn" data-attacker-slot="p1" data-defender-slot="p2">P1 vs P2</button>' +
					'<button type="button" class="doubles-matchup-btn" data-attacker-slot="p1" data-defender-slot="p4">P1 vs P4</button>' +
					'<button type="button" class="doubles-matchup-btn" data-attacker-slot="p3" data-defender-slot="p2">P3 vs P2</button>' +
					'<button type="button" class="doubles-matchup-btn" data-attacker-slot="p3" data-defender-slot="p4">P3 vs P4</button>' +
				'</div>' +
				'<small id="doubles-matchup-label"></small>' +
			'</div>'
		);
	}
}

function initializeDoublesPanelsAndControls() {
	if (!$("#p3").length) {
		var $p3 = clonePokemonRegion("p1", "p3", "Pokemon 3", "player");
		if ($p3) {
			$("#p1").closest("div[aria-label]").after($p3);
		}
	}
	if (!$("#p4").length) {
		var $p4 = clonePokemonRegion("p2", "p4", "Pokemon 4", "opposing");
		if ($p4) {
			$("#p2").closest("div[aria-label]").after($p4);
		}
	}
	var $baseAllyListRegion = $("#team-poke-list").closest("div[aria-label]");
	assignAllyListMetadata($baseAllyListRegion, "p1");
	if (!$('.ally-list-region[data-target-slot="p3"]').length) {
		var $p3ListRegion = createAllyListClone("p3");
		if ($p3ListRegion) {
			$baseAllyListRegion.after($p3ListRegion);
		}
	}
	assignAllyListMetadata($('.ally-list-region[data-target-slot="p3"]'), "p3");
	var $baseEnemyListRegion = $(".trainer-pok-list-opposing").first().closest("div[aria-label]");
	assignEnemyPanelMetadata($baseEnemyListRegion, "p2");
	if (!$('.enemy-team-region[data-target-slot="p4"]').length) {
		var $p4EnemyRegion = createEnemyTeamClone("p4");
		if ($p4EnemyRegion) {
			$baseEnemyListRegion.after($p4EnemyRegion);
		}
	}
	assignEnemyPanelMetadata($('.enemy-team-region[data-target-slot="p4"]'), "p4");
	ensureDoublesRow($("#p1").closest("div[aria-label]"), $("#p3").closest("div[aria-label]"), "doubles-player-pokemon-row");
	ensureDoublesRow($("#p2").closest("div[aria-label]"), $("#p4").closest("div[aria-label]"), "doubles-enemy-pokemon-row");
	$("#p1").closest("div[aria-label]").after($baseAllyListRegion);
	$("#p3").closest("div[aria-label]").after($('.ally-list-region[data-target-slot="p3"]'));
	$("#p2").closest("div[aria-label]").after($baseEnemyListRegion);
	$("#p4").closest("div[aria-label]").after($('.enemy-team-region[data-target-slot="p4"]'));
	ensureBattlePanelsContainer();
	injectDoublesControls();
}

/* Groups side buttons + player/field/enemy columns in one container, so that in Doubles on
 * wide screens CSS can lay out P1|P3 and P2|P4 side by side (see .battle-panels in main.css).
 * Outside Doubles the container is a plain block and the columns keep floating as before. */
function ensureBattlePanelsContainer() {
	var $player = $(".doubles-player-pokemon-row").closest(".panel");
	var $enemy = $(".doubles-enemy-pokemon-row").closest(".panel");
	var $field = $(".field-info").closest(".panel");
	if (!$player.length || !$enemy.length || !$field.length || $player.parent().hasClass("battle-panels")) {
		return;
	}
	var $parent = $player.parent();
	if (!$enemy.parent().is($parent) || !$field.parent().is($parent)) {
		return;
	}
	$player.addClass("battle-panel-player");
	$field.addClass("battle-panel-field");
	$enemy.addClass("battle-panel-enemy");
	["p1", "p2", "p3", "p4"].forEach(function (slotId) {
		$("#" + slotId).closest("div[aria-label]").addClass("slot-region slot-region-" + slotId);
	});
	$field.find(".poke-import").first().parent().addClass("poke-import-region");
	var $container = $('<div class="battle-panels"></div>');
	var $leftButtons = $parent.children(".left-side-pannel");
	var $rightButtons = $parent.children(".right-side-pannel");
	($leftButtons.length ? $leftButtons : $player).first().before($container);
	$container.append($leftButtons, $player, $field, $enemy, $rightButtons);
	$("body").toggleClass("doubles-format", $("input:radio[name='format']:checked").val() === "Doubles");
	setupSharedAllyBox();
	setupFieldTab();
	fitDoublesBattlePanels();
	// observe the parent (its width follows the window; the zoom of the panels does not change it)
	if (window.ResizeObserver) {
		new ResizeObserver(scheduleFitDoublesBattlePanels).observe($container.parent()[0]);
	} else {
		$(window).on("resize", scheduleFitDoublesBattlePanels);
	}
}

/* ---------- Doubles: P1 P3 | P2 P4 always on one row ----------
 * When the window is too narrow for the four Pokemon side by side (e.g. 1920px screens at 125%
 * scaling = 1536px viewport), the whole battle area is scaled down with CSS zoom just enough to
 * fit, instead of wrapping P2|P4 below P1|P3. Singles is never scaled. */
var DOUBLES_SIDE_BUTTONS_ROOM = 20 + 53; // column gap + side buttons sticking out of their 0-width panels
var DOUBLES_MIN_ZOOM = 0.6;
function fitDoublesBattlePanels() {
	var container = document.querySelector(".battle-panels");
	if (!container) {
		return;
	}
	container.style.zoom = "";
	if (!$("body").hasClass("doubles-format")) {
		return;
	}
	var player = container.querySelector(".battle-panel-player");
	var enemy = container.querySelector(".battle-panel-enemy");
	var field = container.querySelector(".battle-panel-field");
	if (!player || !enemy) {
		return;
	}
	var needed = player.offsetWidth + 20 + enemy.offsetWidth + 2 * DOUBLES_SIDE_BUTTONS_ROOM;
	if (field && getComputedStyle(field).display !== "contents") {
		needed += field.offsetWidth + 20; // >= 2220px: Field is a column between the two sides
	}
	var available = container.clientWidth;
	if (available >= needed) {
		return;
	}
	var zoom = Math.max(DOUBLES_MIN_ZOOM, Math.floor(available / needed * 1000) / 1000);
	container.style.zoom = String(zoom);
}
var fitDoublesFrame = 0;
function scheduleFitDoublesBattlePanels() {
	if (fitDoublesFrame) {
		return;
	}
	fitDoublesFrame = requestAnimationFrame(function () {
		fitDoublesFrame = 0;
		fitDoublesBattlePanels();
	});
}

/* ---------- Doubles: one Team/Box shared by P1 and P3 ----------
 * The P3 copy of the box is hidden (CSS) and the P1 box gets a "Load into P1/P3" switch, so
 * team/box edits are done once and a click decides which ally slot receives the set. */
var ALLY_BOX_TARGET = "p1";

function isSharedAllyBoxActive() {
	return $("body").hasClass("doubles-format") && !!document.getElementById("p3");
}

function setupSharedAllyBox() {
	var $p1List = $('.ally-list-region[data-target-slot="p1"]').first();
	if (!$p1List.length || $p1List.find(".ally-target-bar").length) {
		return;
	}
	var $fieldset = $p1List.find("fieldset.poke-info").first();
	var $bar = $(
		'<div class="ally-target-bar">' +
			'<span class="ally-target-label">Load into</span>' +
			'<button type="button" class="ally-target-btn active" data-slot="p1" aria-pressed="true">P1</button>' +
			'<button type="button" class="ally-target-btn" data-slot="p3" aria-pressed="false">P3</button>' +
			'<small class="ally-target-hint">Shift+click loads into the other one</small>' +
		'</div>'
	);
	$fieldset.children("legend").first().after($bar);
	var $partner = $('.ally-list-region[data-target-slot="p3"] .partner-section').first();
	if ($partner.length) {
		$partner.next("hr").remove();
		$bar.after($partner);
		$partner.after('<hr class="partner-sep">');
	}
}

function setAllyBoxTarget(slotId) {
	ALLY_BOX_TARGET = slotId === "p3" ? "p3" : "p1";
	$(".ally-target-btn").each(function () {
		var active = $(this).attr("data-slot") === ALLY_BOX_TARGET;
		$(this).toggleClass("active", active).attr("aria-pressed", active ? "true" : "false");
	});
}

$(document).on("click", ".ally-target-btn", function () {
	setAllyBoxTarget($(this).attr("data-slot"));
});

var allyBoxMarksTimer = null;
function scheduleAllyBoxMarks() {
	clearTimeout(allyBoxMarksTimer);
	allyBoxMarksTimer = setTimeout(updateAllyBoxMarks, 0);
}

// Outlines the box Pokemon currently loaded in P1 / P3 (data-in-slot, styled in main.css)
function updateAllyBoxMarks() {
	var doubles = isSharedAllyBoxActive();
	var p1Set = String($("#p1 .set-selector").val() || "");
	var p3Set = doubles ? String($("#p3 .set-selector").val() || "") : "";
	$('.ally-list-region[data-target-slot="p1"] .trainer-pok.left-side').each(function () {
		var id = this.getAttribute("data-id");
		var slots = [];
		if (id && id === p1Set) slots.push("p1");
		if (id && id === p3Set) slots.push("p3");
		if (slots.length) {
			this.setAttribute("data-in-slot", slots.join(" "));
		} else {
			this.removeAttribute("data-in-slot");
		}
	});
}

/* ---------- Doubles: collapsible Field tab ----------
 * Below 2220px (see main.css) the Field sits above the Pokemon as a collapsible
 * horizontal bar: general effects on one line, P1/P3 side above P2/P4 side. The header shows
 * a summary of the active effects while it is closed. */
function setupFieldTab() {
	var $fieldInfo = $(".field-info").first();
	var $region = $fieldInfo.parent();
	if (!$fieldInfo.length || $region.find(".field-tab-header").length) {
		return;
	}
	$region.addClass("field-info-region");
	$region.prepend(
		'<div class="field-tab-header">' +
			'<button type="button" class="field-tab-toggle" aria-expanded="false">' +
				'<span class="field-tab-arrow" aria-hidden="true">&#9656;</span> Field</button>' +
			'<span class="field-tab-summary"></span>' +
			'<button type="button" class="field-tab-singles" title="Switch the calc back to Singles">Singles</button>' +
		'</div>'
	);
	var open = false;
	try { open = localStorage.getItem("calc:fieldTabOpen") === "1"; } catch (e) {}
	setFieldTabOpen(open);
	updateFieldTabSummary();
}

function setFieldTabOpen(open) {
	$("body").toggleClass("field-tab-open", !!open);
	$(".field-tab-toggle").attr("aria-expanded", open ? "true" : "false");
	$(".field-tab-arrow").html(open ? "&#9662;" : "&#9656;");
	try { localStorage.setItem("calc:fieldTabOpen", open ? "1" : "0"); } catch (e) {}
}

function updateFieldTabSummary() {
	var general = [];
	var sides = {left: [], right: []};
	$(".field-info input:checked").each(function () {
		if (this.name === "format" || (!this.value && this.type === "radio")) return;
		var label = $.trim($("label[for='" + this.id + "']").first().text());
		if (/^spikes[LR]$/.test(this.name)) {
			if (this.value === "0") return;
			label = "Spikes " + this.value;
		}
		if (/^toxicSpikes[LR]$/.test(this.name)) {
			if (this.value === "0") return;
			label = "Toxic Spikes " + this.value;
		}
		if (!label) return;
		var side = $(this).closest(".left").length ? "left" : $(this).closest(".right").length ? "right" : "";
		if (side) {
			sides[side].push(label);
		} else {
			general.push(label);
		}
	});
	var parts = general.slice();
	if (sides.left.length) parts.push("P1/P3 side: " + sides.left.join(", "));
	if (sides.right.length) parts.push("P2/P4 side: " + sides.right.join(", "));
	$(".field-tab-summary").text(parts.length ? parts.join("  ·  ") : "No active field effects");
}

$(document).on("click", ".field-tab-toggle", function () {
	setFieldTabOpen(!$("body").hasClass("field-tab-open"));
});

$(document).on("click", ".field-tab-singles", function () {
	$("#singles-format").prop("checked", true).change();
});

// Field effects can be toggled by hand or by abilities/sets (weather, terrain...): refresh after any input
$(document).on("change keyup", ".calc-trigger, .field-info input", function () {
	setTimeout(updateFieldTabSummary, 0);
});

function hasExtraDoublesSlots() {
	return !!document.getElementById("p3") && !!document.getElementById("p4");
}

function setSlotSet(slotId, setName) {
	if (!slotId || !setName) return;
	var $selector = $("#" + slotId + " .set-selector");
	if (!$selector.length) return;
	$selector.val(setName);
	$selector.change();
	var $chosen = $selector.siblings(".select2-container").find(".select2-chosen");
	if ($chosen.length) {
		$chosen.text(setName);
	}
}

function normalizeDoublesControlState() {
	if (!hasExtraDoublesSlots()) {
		ACTIVE_CALC_PAIR.attackerId = "p1";
		ACTIVE_CALC_PAIR.defenderId = "p2";
		return;
	}
	if (!document.getElementById(ACTIVE_CALC_PAIR.attackerId) || (ACTIVE_CALC_PAIR.attackerId !== "p1" && ACTIVE_CALC_PAIR.attackerId !== "p3")) {
		ACTIVE_CALC_PAIR.attackerId = "p1";
	}
	if (!document.getElementById(ACTIVE_CALC_PAIR.defenderId) || (ACTIVE_CALC_PAIR.defenderId !== "p2" && ACTIVE_CALC_PAIR.defenderId !== "p4")) {
		ACTIVE_CALC_PAIR.defenderId = "p2";
	}
}

function getActiveCalcPairIds() {
	normalizeDoublesControlState();
	if ($("input:radio[name='format']:checked").val() !== "Doubles") {
		return { attackerId: "p1", defenderId: "p2" };
	}
	return {
		attackerId: ACTIVE_CALC_PAIR.attackerId,
		defenderId: ACTIVE_CALC_PAIR.defenderId
	};
}
window.getActiveCalcPairIds = getActiveCalcPairIds;

function updateDoublesControlState() {
	normalizeDoublesControlState();
	var pair = getActiveCalcPairIds();
	$(".doubles-matchup-btn").removeClass("active");
	$('.doubles-matchup-btn[data-attacker-slot="' + pair.attackerId + '"][data-defender-slot="' + pair.defenderId + '"]').addClass("active");
	var attackerSet = $("#" + pair.attackerId + " .set-selector").val() || getSlotDisplayName(pair.attackerId);
	var defenderSet = $("#" + pair.defenderId + " .set-selector").val() || getSlotDisplayName(pair.defenderId);
	$("#doubles-matchup-label").text(getSlotDisplayName(pair.attackerId) + " (" + attackerSet + ") vs " + getSlotDisplayName(pair.defenderId) + " (" + defenderSet + ")");
	if (typeof renderTrainerTeamStrip === "function") {
		renderTrainerTeamStrip("p2");
		if (document.getElementById("p4")) {
			renderTrainerTeamStrip("p4");
		}
	}
}

function setActiveCalcPair(attackerId, defenderId, skipCalc) {
	ACTIVE_CALC_PAIR.attackerId = attackerId;
	ACTIVE_CALC_PAIR.defenderId = defenderId;
	updateDoublesControlState();
	if (!skipCalc && typeof window.performCalculations === "function") {
		window.performCalculations();
	}
}
window.setActiveCalcPair = setActiveCalcPair;

function getBattleSlotIds() {
	var ids = ["p1", "p2"];
	if (document.getElementById("p3")) ids.push("p3");
	if (document.getElementById("p4")) ids.push("p4");
	return ids;
}

initializeDoublesPanelsAndControls();

var LEGACY_STATS_RBY = ["hp", "at", "df", "sl", "sp"];
var LEGACY_STATS_GSC = ["hp", "at", "df", "sa", "sd", "sp"];
var LEGACY_STATS = [[], LEGACY_STATS_RBY, LEGACY_STATS_GSC, LEGACY_STATS_GSC, LEGACY_STATS_GSC, LEGACY_STATS_GSC, LEGACY_STATS_GSC, LEGACY_STATS_GSC, LEGACY_STATS_GSC, LEGACY_STATS_GSC];
var HIDDEN_POWER_REGEX = /^Hidden Power(?:\s+(\w+))?$/i;

var CALC_STATUS = {
	'Healthy': '',
	'Paralyzed': 'par',
	'Poisoned': 'psn',
	'Badly Poisoned': 'tox',
	'Burned': 'brn',
	'Asleep': 'slp',
	'Frostbite': 'frz'
};

function legacyStatToStat(st) {
	switch (st) {
		case 'hp':
			return "hp";
		case 'at':
			return "atk";
		case 'df':
			return "def";
		case 'sa':
			return "spa";
		case 'sd':
			return "spd";
		case 'sp':
			return "spe";
		case 'sl':
			return "spc";
	}
}

// input field validation
var bounds = {
	"level": [0, 100],
	"base": [1, 255],
	"evs": [0, 252],
	"ivs": [0, 31],
	"dvs": [0, 15],
	"move-bp": [0, 65535]
};
for (var bounded in bounds) {
	attachValidation(bounded, bounds[bounded][0], bounds[bounded][1]);
}
function attachValidation(clazz, min, max) {
	$("." + clazz).keyup(function () {
		validate($(this), min, max);
	});
}
function validate(obj, min, max) {
	obj.val(Math.max(min, Math.min(max, ~~obj.val())));
}


$("input:radio[name='format']").change(function () {
	var gameType = $("input:radio[name='format']:checked").val();
	$("body").toggleClass("doubles-format", gameType === "Doubles");
	scheduleFitDoublesBattlePanels();
	scheduleAllyBoxMarks();
	if (gameType === 'Singles') {
		$("input:checkbox[name='ruin']:checked").prop("checked", false);
		setActiveCalcPair("p1", "p2", true);
	}
	$(".format-specific." + gameType.toLowerCase()).each(function () {
		if ($(this).hasClass("gen-specific") && !$(this).hasClass("g" + gen)) {
			return;
		}
		$(this).show();
	});
	$(".format-specific").not("." + gameType.toLowerCase()).hide();
	renderTrainerTeamStrip("p2");
	if (document.getElementById("p4")) {
		renderTrainerTeamStrip("p4");
	}
	updateDoublesControlState();
});

// auto-calc stats and current HP on change
$(".level").keyup(function () {
	var poke = $(this).closest(".poke-info");
	// formes with a level requirement (Schooling) leave/allow the toggle when the level changes
	setMegaState(poke, !!getActiveMegaForme(poke));
	calcHP(poke);
	calcStats(poke);
});
$(".nature").bind("keyup change", function () {
	calcStats($(this).closest(".poke-info"));
});
$(".hp .base, .hp .evs, .hp .ivs").bind("keyup change", function () {
	calcHP($(this).closest(".poke-info"));
});
$(".at .base, .at .evs, .at .ivs").bind("keyup change", function () {
	calcStat($(this).closest(".poke-info"), 'at');
});
$(".df .base, .df .evs, .df .ivs").bind("keyup change", function () {
	calcStat($(this).closest(".poke-info"), 'df');
});
$(".sa .base, .sa .evs, .sa .ivs").bind("keyup change", function () {
	calcStat($(this).closest(".poke-info"), 'sa');
});
$(".sd .base, .sd .evs, .sd .ivs").bind("keyup change", function () {
	calcStat($(this).closest(".poke-info"), 'sd');
});
$(".sp .base, .sp .evs, .sp .ivs").bind("keyup change", function () {
	calcStat($(this).closest(".poke-info"), 'sp');
});
$(".sl .base").keyup(function () {
	calcStat($(this).closest(".poke-info"), 'sl');
});
$(".at .dvs").keyup(function () {
	var poke = $(this).closest(".poke-info");
	calcStat(poke, 'at');
	poke.find(".hp .dvs").val(getHPDVs(poke));
	calcHP(poke);
});
$(".df .dvs").keyup(function () {
	var poke = $(this).closest(".poke-info");
	calcStat(poke, 'df');
	poke.find(".hp .dvs").val(getHPDVs(poke));
	calcHP(poke);
});
$(".sa .dvs").keyup(function () {
	var poke = $(this).closest(".poke-info");
	calcStat(poke, 'sa');
	poke.find(".sd .dvs").val($(this).val());
	calcStat(poke, 'sd');
	poke.find(".hp .dvs").val(getHPDVs(poke));
	calcHP(poke);
});
$(".sp .dvs").keyup(function () {
	var poke = $(this).closest(".poke-info");
	calcStat(poke, 'sp');
	poke.find(".hp .dvs").val(getHPDVs(poke));
	calcHP(poke);
});
$(".sl .dvs").keyup(function () {
	var poke = $(this).closest(".poke-info");
	calcStat(poke, 'sl');
	poke.find(".hp .dvs").val(getHPDVs(poke));
	calcHP(poke);
});

function getHPDVs(poke) {
	return (~~poke.find(".at .dvs").val() % 2) * 8 +
		(~~poke.find(".df .dvs").val() % 2) * 4 +
		(~~poke.find(".sp .dvs").val() % 2) * 2 +
		(~~poke.find(gen === 1 ? ".sl .dvs" : ".sa .dvs").val() % 2);
}

function calcStats(poke) {
	for (var i = 0; i < LEGACY_STATS[gen].length; i++) {
		calcStat(poke, LEGACY_STATS[gen][i]);
	}
}

function calcCurrentHP(poke, max, percent, skipDraw) {
	var current = Math.round(Number(percent) * Number(max) / 100);
	poke.find(".current-hp").val(current);
	if (!skipDraw) drawHealthBar(poke, max, current);
	return current;
}
function calcPercentHP(poke, max, current, skipDraw) {
	var percent = Math.round(100 * Number(current) / Number(max));
	if (percent === 0 && current > 0) {
		percent = 1;
	} else if (percent === 100 & current < max) {
		percent = 99;
	}

	poke.find(".percent-hp").val(percent);
	if (!skipDraw) drawHealthBar(poke, max, current);
	return percent;
}
function drawHealthBar(poke, max, current) {
	var fillPercent = 100 * current / max;
	var fillColor = fillPercent > 50 ? "green" : fillPercent > 20 ? "yellow" : "red";

	var healthbar = poke.find(".hpbar");
	healthbar.addClass("hp-" + fillColor);
	var unwantedColors = ["green", "yellow", "red"];
	unwantedColors.splice(unwantedColors.indexOf(fillColor), 1);
	for (var i = 0; i < unwantedColors.length; i++) {
		healthbar.removeClass("hp-" + unwantedColors[i]);
	}
	healthbar.css("background", "linear-gradient(to right, " + fillColor + " " + fillPercent + "%, white 0%");
}
// TODO: these HP inputs should really be input type=number with min=0, step=1, constrained by max=maxHP or 100
$(".current-hp").keyup(function () {
	var max = $(this).parent().children(".max-hp").text();
	validate($(this), 0, max);
	var current = $(this).val();
	calcPercentHP($(this).parent(), max, current);
});
$(".percent-hp").keyup(function () {
	var max = $(this).parent().children(".max-hp").text();
	validate($(this), 0, 100);
	var percent = $(this).val();
	calcCurrentHP($(this).parent(), max, percent);
});

$(".ability").bind("keyup change", function () {
	var moveHits =
		$(this).val() === 'Skill Link' ? 5 :
			$(this).closest(".poke-info").find(".item").val() === 'Loaded Dice' ? 4 : 3;
	if ($(this).val() === 'Protean' | $(this).val() === 'Libero') {
		moveHits = 5;
	}
	$(this).closest(".poke-info").find(".move-hits").val(moveHits);

	var ability = $(this).closest(".poke-info").find(".ability").val();

	var TOGGLE_ABILITIES = ['Flash Fire', 'Intimidate', 'Minus', 'Plus', 'Slow Start', 'Unburden', 'Stakeout', 'Teraform Zero'];

	if (TOGGLE_ABILITIES.indexOf(ability) >= 0) {
		$(this).closest(".poke-info").find(".abilityToggle").show();
	} else {
		$(this).closest(".poke-info").find(".abilityToggle").hide();
	}

	var boostedStat = $(this).closest(".poke-info").find(".boostedStat");

	if (ability === "Protosynthesis" || ability === "Quark Drive") {
		boostedStat.show();
		autosetQP($(this).closest(".poke-info"));
	} else {
		boostedStat.hide();
	}

	if (ability === "Supreme Overlord") {
		$(this).closest(".poke-info").find(".alliesFainted").show();
	} else {
		$(this).closest(".poke-info").find(".alliesFainted").val('0');
		$(this).closest(".poke-info").find(".alliesFainted").hide();

	}
});

function autosetQP(pokemon) {
	var currentWeather = $("input:radio[name='weather']:checked").val();
	var currentTerrain = $("input:checkbox[name='terrain']:checked").val() || "No terrain";

	var item = pokemon.find(".item").val();
	var ability = pokemon.find(".ability").val();
	var boostedStat = pokemon.find(".boostedStat").val();

	if (!boostedStat || boostedStat === "auto") {
		if (
			(item === "Booster Energy") ||
			(ability === "Protosynthesis" && currentWeather === "Sun") ||
			(ability === "Quark Drive" && currentTerrain === "Electric")
		) {
			pokemon.find(".boostedStat").val("auto");
		} else {
			pokemon.find(".boostedStat").val("");
		}
	}
}

$("#p1 .ability, #p3 .ability").bind("keyup change", function () {
	autosetWeather($(this).val(), 0);
	autosetTerrain($(this).val(), 0);
	autosetQP($(this).closest(".poke-info"));
});

$("input[name='weather']").change(function () {
	var allPokemon = $('.poke-info');
	allPokemon.each(function () {
		autosetQP($(this));
	});
});

// Meteo/campo automatici solo dopo il caricamento: i set segnaposto selezionati all'avvio
// (es. Abomasnow con Snow Warning) non devono lasciare Snow attivo. Vedi document.ready.
var autoFieldReady = false;

var lastManualWeather = "";
var lastAutoWeather = ["", ""];
function autosetWeather(ability, i) {
	if (!autoFieldReady) {
		return;
	}
	var currentWeather = $("input:radio[name='weather']:checked").val();
	if (lastAutoWeather.indexOf(currentWeather) === -1) {
		lastManualWeather = currentWeather;
		lastAutoWeather[1 - i] = "";
	}
	switch (ability) {
		case "Drought":
		case "Orichalcum Pulse":
			lastAutoWeather[i] = "Sun";
			$("#sun").prop("checked", true);
			break;
		case "Drizzle":
			lastAutoWeather[i] = "Rain";
			$("#rain").prop("checked", true);
			break;
		case "Sand Stream":
			lastAutoWeather[i] = "Sand";
			$("#sand").prop("checked", true);
			break;
		case "Snow Warning":
			if (gen >= 9) {
				lastAutoWeather[i] = "Snow";
				$("#snow").prop("checked", true);
			} else {
				lastAutoWeather[i] = "Hail";
				$("#hail").prop("checked", true);
			}
			break;
		case "Desolate Land":
			lastAutoWeather[i] = "Harsh Sunshine";
			$("#harsh-sunshine").prop("checked", true);
			break;
		case "Primordial Sea":
			lastAutoWeather[i] = "Heavy Rain";
			$("#heavy-rain").prop("checked", true);
			break;
		case "Delta Stream":
			lastAutoWeather[i] = "Strong Winds";
			$("#strong-winds").prop("checked", true);
			break;
		default:
			break;
	}
}

$("input[name='terrain']").change(function () {
	var allPokemon = $('.poke-info');
	allPokemon.each(function () {
		autosetQP($(this));
	});
});

var lastManualTerrain = "";
var lastAutoTerrain = ["", ""];
function autosetTerrain(ability, i) {
	if (!autoFieldReady) {
		return;
	}
	var currentTerrain = $("input:checkbox[name='terrain']:checked").val() || "No terrain";
	if (lastAutoTerrain.indexOf(currentTerrain) === -1) {
		lastManualTerrain = currentTerrain;
		lastAutoTerrain[1 - i] = "";
	}
	// terrain input uses checkbox instead of radio, need to uncheck all first
	$("input:checkbox[name='terrain']:checked").prop("checked", false);
	switch (ability) {
		case "Electric Surge":
		case "Hadron Engine":
			lastAutoTerrain[i] = "Electric";
			$("#electric").prop("checked", true);
			break;
		case "Grassy Surge":
			lastAutoTerrain[i] = "Grassy";
			$("#grassy").prop("checked", true);
			break;
		case "Misty Surge":
			lastAutoTerrain[i] = "Misty";
			$("#misty").prop("checked", true);
			break;
		case "Psychic Surge":
			lastAutoTerrain[i] = "Psychic";
			$("#psychic").prop("checked", true);
			break;
		default:
			lastAutoTerrain[i] = "";
			var newTerrain = lastAutoTerrain[1 - i] !== "" ? lastAutoTerrain[1 - i] : lastManualTerrain;
			if ("No terrain" !== newTerrain) {
				$("input:checkbox[name='terrain'][value='" + newTerrain + "']").prop("checked", true);
			}
			break;
	}
}

$("#p1 .item, #p3 .item").bind("keyup change", function () {
	var pokeId = "#" + $(this).closest(".poke-info").prop("id");
	autosetStatus(pokeId, $(this).val());
});

var lastManualStatus = { "#p1": "Healthy" };
var lastAutoStatus = { "#p1": "Healthy" };
function autosetStatus(p, item) {
	var currentStatus = $(p + " .status").val();
	if (item === "Flame Orb") {
		lastAutoStatus[p] = "Burned";
		$(p + " .status").val("Burned");
		$(p + " .status").change();
	} else if (item === "Toxic Orb") {
		lastAutoStatus[p] = "Badly Poisoned";
		$(p + " .status").val("Badly Poisoned");
		$(p + " .status").change();
	}
}

$(".status").bind("keyup change", function () {
	if ($(this).val() === 'Badly Poisoned') {
		$(this).parent().children(".toxic-counter").show();
	} else {
		$(this).parent().children(".toxic-counter").hide();
	}
});

var lockerMove = "";

function getResolvedMoveData(moveName) {
	var move = moves[moveName] || moves['(No Move)'];
	if (!move || move.category === 'Status' || move.bp > 0 || moveName === '(No Move)') {
		return move;
	}
	var resolved = $.extend({}, move);
	for (var g = gen - 1; g >= 1; g--) {
		var previous = calc.MOVES[g] && calc.MOVES[g][moveName];
		if (!previous) {
			continue;
		}
		if (resolved.bp === 0 && previous.bp > 0) {
			resolved.bp = previous.bp;
		}
		if (!resolved.type && previous.type) {
			resolved.type = previous.type;
		}
		if (!resolved.category && previous.category) {
			resolved.category = previous.category;
		}
		if (resolved.bp > 0 && resolved.type && resolved.category) {
			break;
		}
	}
	return resolved;
}

// auto-update move details on select
$(".move-selector").change(function () {
	var moveName = $(this).val();
	var move = getResolvedMoveData(moveName);
	var moveGroupObj = $(this).parent();
	moveGroupObj.children(".move-bp").val(moveName === 'Present' ? 40 : move.bp);
	var m = moveName.match(HIDDEN_POWER_REGEX);
	if (m) {
		var pokeObj = $(this).closest(".poke-info");
		var pokemon = createPokemon(pokeObj);
		var actual = calc.Stats.getHiddenPower(GENERATION, pokemon.ivs);
		var declaredType = m[1] ? m[1].charAt(0).toUpperCase() + m[1].slice(1).toLowerCase() : "";
		if (!declaredType) {
			var inferredMoveName = "Hidden Power " + actual.type;
			if (moveGroupObj.children(".move-selector option[value='" + inferredMoveName + "']").length) {
				moveName = inferredMoveName;
				$(this).val(inferredMoveName);
				move = getResolvedMoveData(moveName);
			}
			moveGroupObj.children(".move-bp").val(actual.power);
		} else if (actual.type.toLowerCase() !== declaredType.toLowerCase()) {
			var hpIVs = calc.Stats.getHiddenPowerIVs(GENERATION, declaredType);
			if (hpIVs && gen < 7) {
				for (var i = 0; i < LEGACY_STATS[gen].length; i++) {
					var legacyStat = LEGACY_STATS[gen][i];
					var stat = legacyStatToStat(legacyStat);
					pokeObj.find("." + legacyStat + " .ivs").val(hpIVs[stat] !== undefined ? hpIVs[stat] : 31);
					pokeObj.find("." + legacyStat + " .dvs").val(hpIVs[stat] !== undefined ? calc.Stats.IVToDV(hpIVs[stat]) : 15);
				}
				if (gen < 3) {
					var hpDV = calc.Stats.getHPDV({
						atk: pokeObj.find(".at .ivs").val(),
						def: pokeObj.find(".df .ivs").val(),
						spe: pokeObj.find(".sp .ivs").val(),
						spc: pokeObj.find(".sa .ivs").val()
					});
					pokeObj.find(".hp .ivs").val(calc.Stats.DVToIV(hpDV));
					pokeObj.find(".hp .dvs").val(hpDV);
				}
				pokeObj.change();
				moveGroupObj.children(".move-bp").val(gen >= 6 ? 60 : 70);
			}
		} else {
			moveGroupObj.children(".move-bp").val(actual.power);
		}
	} else if (gen >= 2 && gen <= 6 && HIDDEN_POWER_REGEX.test($(this).attr('data-prev'))) {
		// If this selector was previously Hidden Power but now isn't, reset all IVs/DVs to max.
		var pokeObj = $(this).closest(".poke-info");
		for (var i = 0; i < LEGACY_STATS[gen].length; i++) {
			var legacyStat = LEGACY_STATS[gen][i];
			pokeObj.find("." + legacyStat + " .ivs").val(31);
			pokeObj.find("." + legacyStat + " .dvs").val(15);
		}
	}
	$(this).attr('data-prev', moveName);
	moveGroupObj.children(".move-type").val(move.type);
	moveGroupObj.children(".move-cat").val(move.category);
	moveGroupObj.children(".move-crit").prop("checked", move.willCrit === true);

	var stat = move.category === 'Special' ? 'spa' : 'atk';
	var dropsStats =
		move.self && move.self.boosts && move.self.boosts[stat] && move.self.boosts[stat] < 0;
	var pokemon = $(this).closest(".poke-info");
	var ability = pokemon.find(".ability").val();
	var item = pokemon.find(".item").val();

	function setHitsOptions($sel, min, max) {
    	var cur = parseInt($sel.val(), 10) || 3;
    	$sel.empty();
    	for (var h = min; h <= max; h++) {
    	  $sel.append($("<option/>", { value: h, text: h }));
    	}
    	// default coerente con le altre regole
    	if (ability === 'Skill Link') cur = max;
    	else if (item === 'Loaded Dice') cur = Math.min(4, max);
    	else cur = 3;
    	$sel.val(cur);
   }

  // Pesi per colpo come GetFalinksModifier nella ROM: 100/80/70/50% poi 40% per i successivi
  function totalFactorFor(n) {
    if (n <= 1) return 1;
    var weights = [1, 0.8, 0.7, 0.5];
    var total = 0;
    for (var i = 0; i < n; i++) total += i < weights.length ? weights[i] : 0.4;
    return total / n;
  }
  	var hintEl = moveGroupObj.children(".formation-hint");
  	if (!hintEl.length) {
  	  moveGroupObj.children(".move-hits").after('<small class="formation-hint" style="margin-left:6px;color:#888;display:none"></small>');
  	  hintEl = moveGroupObj.children(".formation-hint");
  	}

  	var isFormation = (ability === 'Formation');
  	// Combo Punch colpisce una volta per braccio (.arms): il numero di colpi lo decide il calc, non la UI
  	var isNonStatusWithBP = (move.category !== 'Status' && move.bp > 0 && moveName !== 'Combo Punch');
  	var isNativeMulti = Array.isArray(move.multihit);

  	var showHits = isNativeMulti || (isFormation && isNonStatusWithBP);

	if (showHits) {
		moveGroupObj.children(".stat-drops").hide();
		moveGroupObj.children(".move-hits").show();
		var $hitsSel = moveGroupObj.children(".move-hits");

    if (isFormation && isNonStatusWithBP && !isNativeMulti) {
      // Formation: 2..6 e seleziona default coerente
      setHitsOptions($hitsSel, 2, 6);

      // hint con pesi e media
      var n = parseInt($hitsSel.val(), 10) || 3;
      hintEl.text("Formation: 100/80/70/50/40% (avg x" + totalFactorFor(n).toFixed(2) + ")").show();

      // aggiorna l’hint quando l’utente cambia i colpi
      $hitsSel.off("change.formationHint").on("change.formationHint", function () {
        var n2 = parseInt($(this).val(), 10) || 3;
        hintEl.text("Formation: 100/80/70/50/40% (avg x" + totalFactorFor(n2).toFixed(2) + ")").show();
      });

    } else {
      // MULTI-HIT NATIVE: range dai dati (se manca, fallback 2..5)
      var range =  [2, 5];
      setHitsOptions($hitsSel, range[0], range[1]);

      // eccezioni note
      if (moveName.match("Water Shuriken") && startsWith(pokemon.find(".set-selector").val(), "Greninja")) $hitsSel.val(5);

      hintEl.hide();
      $hitsSel.off("change.formationHint");
    }
  } else {
    moveGroupObj.children(".move-hits").hide().off("change.formationHint");
    hintEl.hide();

    if (typeof dropsStats !== "undefined" && dropsStats) {
      moveGroupObj.children(".stat-drops").show();
    } else {
      moveGroupObj.children(".stat-drops").hide();
    }
  }
	// Fury Cutter (EFFECT_FURY_CUTTER): menu per gli usi consecutivi, la potenza si raddoppia (max 3 usi)
	var $furyCutter = moveGroupObj.children(".fury-cutter");
	if (moveName === "Fury Cutter") {
		$furyCutter.show();
	} else {
		$furyCutter.hide().val("1");
	}
	moveGroupObj.children(".move-z").prop("checked", false);
});

$(".ability").change(function () {
  var pokemon = $(this).closest(".poke-info");
  // Ritrascina l’aggiornamento su tutte le mosse
  pokemon.find(".move-selector").each(function () { $(this).trigger("change"); });
});

$(".item").change(function () {
	var itemName = $(this).val();
	var $metronomeControl = $(this).closest('.poke-info').find('.metronome');
	if (itemName === "Metronome") {
		$metronomeControl.show();
	} else {
		$metronomeControl.hide();
	}
	var $pokeInfo = $(this).closest(".poke-info");
	// Show/hide the Mega button; leave the Mega forme if the Mega Stone is removed
	setMegaState($pokeInfo, !!getActiveMegaForme($pokeInfo));
	autosetQP($pokeInfo);
});

function smogonAnalysis(pokemonName) {
	var generation = ["rb", "gs", "rs", "dp", "bw", "xy", "sm", "ss", "sv"][gen - 1];
	return "https://smogon.com/dex/" + generation + "/pokemon/" + pokemonName.toLowerCase() + "/";
}

function parseTrainerSortKey(entry) {
	var match = String(entry || "").match(/^\[(\d+)(?:\|(\d+))?\]/);
	var trainerIndex = match ? parseInt(match[1], 10) : Number.MAX_SAFE_INTEGER;
	var slotIndex = (match && match[2] !== undefined) ? parseInt(match[2], 10) : Number.MAX_SAFE_INTEGER;
	return { trainerIndex: trainerIndex, slotIndex: slotIndex };
}

function sortmons(a, b) {
	var ak = parseTrainerSortKey(a);
	var bk = parseTrainerSortKey(b);
	if (ak.trainerIndex !== bk.trainerIndex) {
		return ak.trainerIndex - bk.trainerIndex;
	}
	if (ak.slotIndex !== bk.slotIndex) {
		return ak.slotIndex - bk.slotIndex;
	}
	return String(a).localeCompare(String(b));
}

var CURRENT_TRAINER_POKS_BY_SLOT = {
	p2: [],
	p4: []
};
var TRAINER_OPTION_PREFIX = "__trainer__:";
var PARTNER_LABEL_PREFIX = "Partner ";
var PARTNER_TEAMS = null;

function normalizeEnemySlot(slotId) {
	return (slotId === "p4" && document.getElementById("p4")) ? "p4" : "p2";
}

function getTrainerPoksForSlot(slotId) {
	slotId = normalizeEnemySlot(slotId);
	if (!CURRENT_TRAINER_POKS_BY_SLOT[slotId]) {
		CURRENT_TRAINER_POKS_BY_SLOT[slotId] = [];
	}
	return CURRENT_TRAINER_POKS_BY_SLOT[slotId];
}

function setTrainerPoksForSlot(slotId, entries) {
	slotId = normalizeEnemySlot(slotId);
	CURRENT_TRAINER_POKS_BY_SLOT[slotId] = (entries || []).slice();
}

function extractSetIdFromTrainerEntry(entry) {
	var match = String(entry || "").match(/^\[[^\]]+\](.+)$/);
	return match ? match[1] : String(entry || "");
}

function extractTrainerNameFromSet(setName) {
	var text = String(setName || "");
	var openIndex = text.indexOf(" (");
	var closeIndex = text.lastIndexOf(")");
	if (openIndex === -1 || closeIndex <= openIndex) {
		return "";
	}
	return text.substring(openIndex + 2, closeIndex);
}

function isTrainerOptionValue(value) {
	return startsWith(String(value || ""), TRAINER_OPTION_PREFIX);
}

function getTrainerOptionIndex(value) {
	var text = String(value || "");
	return parseInt(text.slice(TRAINER_OPTION_PREFIX.length), 10);
}

function getTrainerSearchOptions() {
	var seen = Object.create(null);
	var options = [];
	var orderedEntries = [];
	for (var i = 0; i < TR_NAMES.length; i++) {
		var key = parseTrainerSortKey(TR_NAMES[i]);
		if (!isFinite(key.trainerIndex) || key.trainerIndex === Number.MAX_SAFE_INTEGER) {
			continue;
		}
		var setId = extractSetIdFromTrainerEntry(TR_NAMES[i]);
		var trainerName = extractTrainerNameFromSet(setId);
		if (!trainerName) {
			continue;
		}
		orderedEntries.push({
			trainerIndex: key.trainerIndex,
			slotIndex: key.slotIndex,
			trainerName: trainerName
		});
	}
	orderedEntries.sort(function (a, b) {
		if (a.trainerIndex !== b.trainerIndex) {
			return a.trainerIndex - b.trainerIndex;
		}
		if (a.slotIndex !== b.slotIndex) {
			return a.slotIndex - b.slotIndex;
		}
		return a.trainerName.localeCompare(b.trainerName);
	});
	for (var j = 0; j < orderedEntries.length; j++) {
		var entry = orderedEntries[j];
		if (seen[entry.trainerIndex]) {
			continue;
		}
		seen[entry.trainerIndex] = true;
		options.push({
			pokemon: entry.trainerName,
			set: "Trainer",
			text: entry.trainerName,
			id: TRAINER_OPTION_PREFIX + entry.trainerIndex,
			trainerName: entry.trainerName,
			isTrainerOption: true
		});
	}
	return options;
}

function getTrainerIndices() {
	var seen = Object.create(null);
	var indices = [];
	for (var i = 0; i < TR_NAMES.length; i++) {
		var trainerIndex = parseTrainerSortKey(TR_NAMES[i]).trainerIndex;
		if (!isFinite(trainerIndex) || trainerIndex === Number.MAX_SAFE_INTEGER || seen[trainerIndex]) {
			continue;
		}
		seen[trainerIndex] = true;
		indices.push(trainerIndex);
	}
	return indices.sort(function (a, b) {
		return a - b;
	});
}

function getCurrentTrainerIndex(slotId) {
	slotId = normalizeEnemySlot(slotId);
	var selectedSet = String($("#" + slotId + " .set-selector").val() || "");
	var selectedKey = parseTrainerSortKey(selectedSet);
	if (isFinite(selectedKey.trainerIndex) && selectedKey.trainerIndex !== Number.MAX_SAFE_INTEGER) {
		return selectedKey.trainerIndex;
	}
	var entries = getTrainerPoksForSlot(slotId);
	if (entries && entries.length) {
		var fallbackKey = parseTrainerSortKey(entries[0]);
		if (isFinite(fallbackKey.trainerIndex) && fallbackKey.trainerIndex !== Number.MAX_SAFE_INTEGER) {
			return fallbackKey.trainerIndex;
		}
	}
	return null;
}

function renderTrainerTeamStrip(slotId, selectedSet) {
	slotId = normalizeEnemySlot(slotId);
	var entries = getTrainerPoksForSlot(slotId);
	var currentSet = String(selectedSet || $("#" + slotId + " .set-selector").val() || "");
	if (!entries.length && currentSet) {
		entries = get_trainer_poks(currentSet);
		setTrainerPoksForSlot(slotId, entries);
	}
	entries = entries.slice().sort(sortmons);
	var nodes = [];

	for (var i = 0; i < entries.length; i++) {
		var setId = extractSetIdFromTrainerEntry(entries[i]);
		var speciesName = setId.split(" (")[0];
		if (!speciesName) {
			continue;
		}
		var classes = "trainer-pok right-side";
		if (setId === currentSet) {
			classes += " trainer-pok-active";
		}
		nodes.push(`<img class="${classes}" data-id="${setId}" data-species="${speciesName}" data-target-slot="${slotId}" title="${setId}">`);
	}

	var $strip = $('.trainer-pok-list-opposing[data-target-slot="' + slotId + '"]');
	$strip.html(nodes.join(""));
	$strip.find("img").each(function () {
		var speciesName = this.dataset.species;
		setPokemonSprite(this, speciesName);
	});
}

function setOpposingSet(setName, slotId) {
	if (!setName) {
		return;
	}
	slotId = normalizeEnemySlot(slotId || getActiveCalcPairIds().defenderId);
	setSlotSet(slotId, setName);
}

function setPlayerSet(setName, slotId) {
	if (!setName) {
		return;
	}
	slotId = slotId || getActiveCalcPairIds().attackerId || "p1";
	if (slotId !== "p1" && slotId !== "p3") {
		slotId = "p1";
	}
	setSlotSet(slotId, setName);
}

function stripSetGenderSuffix(speciesName) {
	return String(speciesName || "").replace(/\s*\((M|F)\)\s*$/i, "").trim();
}

function normalizeLinkedSetText(text) {
	return stripSetGenderSuffix(text).toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function linkedSpeciesMatches(candidate, speciesKey) {
	var candidateText = stripSetGenderSuffix(candidate).toLowerCase();
	var speciesText = stripSetGenderSuffix(speciesKey).toLowerCase();
	var candidateLoose = normalizeLinkedSetText(candidate);
	var speciesLoose = normalizeLinkedSetText(speciesKey);
	return candidateText === speciesText || candidateLoose === speciesLoose
		|| speciesText.indexOf(candidateText) >= 0 || candidateText.indexOf(speciesText) >= 0;
}

function linkedTrainerMatches(candidate, setKey) {
	var candidateText = String(candidate || "").toLowerCase();
	var setText = String(setKey || "").toLowerCase();
	return candidateText === setText || setText.indexOf(candidateText) >= 0 || candidateText.indexOf(setText) >= 0;
}

function resolveLinkedTrainerSet(speciesName, trainerName) {
	speciesName = String(speciesName || "").trim();
	trainerName = String(trainerName || "")
		.replace(/\s*Open\s+Calculator\s*$/i, "")
		.replace(/\s*\[(Double Battle|Back-to-Back)\]\s*$/i, "")
		.replace(/\s+·\s*$/i, "")
		.trim();
	if (!speciesName || !trainerName || !setdex) {
		return "";
	}

	var direct = speciesName + " (" + trainerName + ")";
	if (setdex[speciesName] && setdex[speciesName][trainerName]) {
		return direct;
	}

	var speciesKeys = Object.keys(setdex);
	// Etichetta esatta (link generati dallo sheet): basta trovare l'allenatore,
	// la specie conta solo per preferire il Pokemon giusto se presente.
	var exactMatch = "";
	for (var exactIndex = 0; exactIndex < speciesKeys.length; exactIndex++) {
		var exactSpecies = speciesKeys[exactIndex];
		if (setdex[exactSpecies] && setdex[exactSpecies][trainerName]) {
			if (linkedSpeciesMatches(speciesName, exactSpecies)) {
				return exactSpecies + " (" + trainerName + ")";
			}
			if (!exactMatch) {
				exactMatch = exactSpecies + " (" + trainerName + ")";
			}
		}
	}
	if (exactMatch) {
		return exactMatch;
	}

	for (var i = 0; i < speciesKeys.length; i++) {
		var speciesKey = speciesKeys[i];
		if (!linkedSpeciesMatches(speciesName, speciesKey)) {
			continue;
		}
		var sets = setdex[speciesKey] || {};
		var setKeys = Object.keys(sets);
		for (var j = 0; j < setKeys.length; j++) {
			var setKey = setKeys[j];
			if (linkedTrainerMatches(trainerName, setKey)) {
				return speciesKey + " (" + setKey + ")";
			}
		}
	}
	for (var fallbackSpeciesIndex = 0; fallbackSpeciesIndex < speciesKeys.length; fallbackSpeciesIndex++) {
		var fallbackSpeciesKey = speciesKeys[fallbackSpeciesIndex];
		var fallbackSets = setdex[fallbackSpeciesKey] || {};
		var fallbackSetKeys = Object.keys(fallbackSets);
		for (var fallbackSetIndex = 0; fallbackSetIndex < fallbackSetKeys.length; fallbackSetIndex++) {
			var fallbackSetKey = fallbackSetKeys[fallbackSetIndex];
			if (linkedTrainerMatches(trainerName, fallbackSetKey)) {
				return fallbackSpeciesKey + " (" + fallbackSetKey + ")";
			}
		}
	}
	return "";
}

function applyCalculatorDeepLinkParams(params) {
	var p2Set = resolveLinkedTrainerSet(params.get("p2s"), params.get("p2set"));
	// "Open Calculator" of a double battle (format=doubles): switch to Doubles and fill P4 too.
	// P4 = second trainer of a two-trainer double (p4s/p4set), otherwise the second Pokemon
	// of the same trainer. The multi-battle partner (P3) is synced by the P2 set as usual.
	var doubles = /^doubles?$/i.test(String(params.get("format") || "")) && !!document.getElementById("p4");
	var p4Set = "";
	if (doubles) {
		$("#doubles-format").prop("checked", true).change();
		$("#monDouble").removeAttr("hidden");
		p4Set = resolveLinkedTrainerSet(params.get("p4s"), params.get("p4set")) || getTrainerSetAtPosition(p2Set, 1);
	}
	if (p2Set) {
		setOpposingSet(p2Set, "p2");
	}
	if (p4Set) {
		setOpposingSet(p4Set, "p4");
	}

	// Multi battle with a specific partner (p3s/p3set): applied after the automatic partner
	// sync queued by the P2 set (setTimeout FIFO), so the linked partner wins.
	var p3Set = doubles ? resolveLinkedTrainerSet(params.get("p3s"), params.get("p3set")) : "";
	if (p3Set) {
		setTimeout(function () {
			selectPartner(extractTrainerNameFromSet(p3Set), false);
			setPlayerSet(p3Set, "p3");
		}, 0);
	}

	var p1Set = resolveLinkedTrainerSet(params.get("p1s"), params.get("p1set"));
	if (p1Set) {
		setPlayerSet(p1Set, "p1");
	}
	return {p1: !!p1Set, p2: !!p2Set, p4: !!p4Set};
}

// n-th Pokemon (party order) of the trainer that owns setId, or "" if it has fewer
function getTrainerSetAtPosition(setId, position) {
	if (!setId) {
		return "";
	}
	var entries = get_trainer_poks(setId);
	return entries.length > position ? extractSetIdFromTrainerEntry(entries[position]) : "";
}

function resolveSetSelectionValue(value) {
	if (!value) {
		return "";
	}
	if (isTrainerOptionValue(value)) {
		var trainerIndex = getTrainerOptionIndex(value);
		return getBestSetForTrainerIndex(trainerIndex) || "";
	}
	return String(value);
}

function getBestSetForTrainerIndex(value) {
	var all_poks = SETDEX_SV;
	var bestSet = null;
	var bestSlot = Number.MAX_SAFE_INTEGER;
	for (const [pok_name, poks] of Object.entries(all_poks)) {
		var pok_tr_names = Object.keys(poks);
		for (i in pok_tr_names) {
			var setData = poks[pok_tr_names[i]] || {};
			var index = Number(setData["index"]);
			if (!isFinite(index) || index !== Number(value)) {
				continue;
			}
			var slot = Number(setData["slot"]);
			if (!isFinite(slot)) {
				slot = Number.MAX_SAFE_INTEGER;
			}
			if (slot < bestSlot) {
				bestSlot = slot;
				bestSet = `${pok_name} (${pok_tr_names[i]})`;
			}
		}
	}
	return bestSet;
}

// auto-update set details on select
$(".set-selector").change(function () {
	window.NO_CALC = true;
	var fullSetName = $(this).val();
	var pokeObj = $(this).closest(".poke-info");
	var slotId = pokeObj.prop("id");
	pokeObj.removeAttr("data-mega-forme").removeAttr("data-base-ability");
	if (isTrainerOptionValue(fullSetName)) {
		var trainerIndex = getTrainerOptionIndex(fullSetName);
		var bestSet = getBestSetForTrainerIndex(trainerIndex);
		if (bestSet) {
			if ($(this).hasClass('opposing')) {
				selectTrainer(trainerIndex, slotId);
			} else {
				setSlotSet(slotId, bestSet);
			}
		}
		window.NO_CALC = false;
		return;
	}
	if ($(this).hasClass('opposing')) {
		topPokemonIcon(fullSetName, $("#" + slotId + "mon")[0]);
		setTrainerPoksForSlot(slotId, get_trainer_poks(fullSetName));
		renderTrainerTeamStrip(slotId, fullSetName);
		syncPartnerForOpposingSet(fullSetName);
	} else {
		topPokemonIcon(fullSetName, $("#" + slotId + "mon")[0]);
		scheduleAllyBoxMarks();
		if (slotId === "p3") {
			setTimeout(updatePartnerStripActive, 0);
		}
	}
	var pokemonName = fullSetName.substring(0, fullSetName.indexOf(" ("));
	var setName = fullSetName.substring(fullSetName.indexOf("(") + 1, fullSetName.lastIndexOf(")"));
	var resolvedPokemonName = resolvePokedexSpeciesName(pokemonName);
	var pokemon = pokedex[resolvedPokemonName];
	if (pokemon) {
		if (stickyMoves.getSelectedSide() === pokeObj.prop("id")) {
			stickyMoves.clearStickyMove();
		}
		pokeObj.find(".teraToggle").prop("checked", false);
		pokeObj.find(".boostedStat").val("");
		pokeObj.find(".analysis").attr("href", smogonAnalysis(pokemonName));
		pokeObj.find(".type1").val(pokemon.types[0]);
		pokeObj.find(".type2").val(pokemon.types[1]);
		pokeObj.find(".hp .base").val(pokemon.bs.hp);
		var i;
		for (i = 0; i < LEGACY_STATS[gen].length; i++) {
			pokeObj.find("." + LEGACY_STATS[gen][i] + " .base").val(pokemon.bs[LEGACY_STATS[gen][i]]);
		}
		pokeObj.find(".boost").val(0);
		pokeObj.find(".percent-hp").val(100);
		pokeObj.find(".status").val("Healthy");
		$(".status").change();
		var moveObj;
		var abilityObj = pokeObj.find(".ability");
		var itemObj = pokeObj.find(".item");
		var randset = $("#randoms").prop("checked") ? randdex[pokemonName] : undefined;
		var regSets = pokemonName in setdex && setName in setdex[pokemonName];

		if (randset) {
			var listItems = randdex[pokemonName].items ? randdex[pokemonName].items : [];
			var listAbilities = randdex[pokemonName].abilities ? randdex[pokemonName].abilities : [];
			if (gen >= 3) $(this).closest('.poke-info').find(".ability-pool").show();
			$(this).closest('.poke-info').find(".extraSetAbilities").text(listAbilities.join(', '));
			if (gen >= 2) $(this).closest('.poke-info').find(".item-pool").show();
			$(this).closest('.poke-info').find(".extraSetItems").text(listItems.join(', '));
			if (gen >= 9) {
				$(this).closest('.poke-info').find(".role-pool").show();
				$(this).closest('.poke-info').find(".tera-type-pool").show();
			}
			var listRoles = randdex[pokemonName].roles ? Object.keys(randdex[pokemonName].roles) : [];
			$(this).closest('.poke-info').find(".extraSetRoles").text(listRoles.join(', '));
			var listTeraTypes = [];
			if (randdex[pokemonName].roles) {
				for (var roleName in randdex[pokemonName].roles) {
					var role = randdex[pokemonName].roles[roleName];
					for (var q = 0; q < role.teraTypes.length; q++) {
						if (listTeraTypes.indexOf(role.teraTypes[q]) === -1) {
							listTeraTypes.push(role.teraTypes[q]);
						}
					}
				}
			}
			pokeObj.find(".teraType").val(listTeraTypes[0] || pokemon.types[0]);
			$(this).closest('.poke-info').find(".extraSetTeraTypes").text(listTeraTypes.join(', '));
		} else {
			$(this).closest('.poke-info').find(".ability-pool").hide();
			$(this).closest('.poke-info').find(".item-pool").hide();
			$(this).closest('.poke-info').find(".role-pool").hide();
			$(this).closest('.poke-info').find(".tera-type-pool").hide();
		}
		if (regSets || randset) {
			var set = regSets ? correctHiddenPower(setdex[pokemonName][setName]) : randset;
			if (regSets) {
				pokeObj.find(".teraType").val(set.teraType || pokemon.types[0]);
			}
			pokeObj.find(".level").val(regSets ? resolveSetLevel(set) : set.level);
			pokeObj.find(".hp .evs").val((set.evs && set.evs.hp !== undefined) ? set.evs.hp : 0);
			pokeObj.find(".hp .ivs").val((set.ivs && set.ivs.hp !== undefined) ? set.ivs.hp : 31);
			pokeObj.find(".hp .dvs").val((set.dvs && set.dvs.hp !== undefined) ? set.dvs.hp : 15);
			for (i = 0; i < LEGACY_STATS[gen].length; i++) {
				pokeObj.find("." + LEGACY_STATS[gen][i] + " .evs").val(
					(set.evs && set.evs[LEGACY_STATS[gen][i]] !== undefined) ?
						set.evs[LEGACY_STATS[gen][i]] : ($("#randoms").prop("checked") ? 84 : 0));
				pokeObj.find("." + LEGACY_STATS[gen][i] + " .ivs").val(
					(set.ivs && set.ivs[LEGACY_STATS[gen][i]] !== undefined) ? set.ivs[LEGACY_STATS[gen][i]] : 31);
				pokeObj.find("." + LEGACY_STATS[gen][i] + " .dvs").val(
					(set.dvs && set.dvs[LEGACY_STATS[gen][i]] !== undefined) ? set.dvs[LEGACY_STATS[gen][i]] : 15);
			}
			setSelectValueIfValid(pokeObj.find(".nature"), set.nature, "Hardy");
			var abilityFallback = (typeof pokemon.abilities !== "undefined") ? pokemon.abilities[0] : "";
			if ($("#randoms").prop("checked")) {
				setSelectValueIfValid(abilityObj, randset.abilities && randset.abilities[0], abilityFallback);
				setSelectValueIfValid(itemObj, randset.items && randset.items[0], "");
			} else {
				setSelectValueIfValid(abilityObj, set.ability, abilityFallback);
				setSelectValueIfValid(itemObj, set.item, "");
			}
			var setMoves = set.moves;
			if (randset) {
				if (gen < 9) {
					setMoves = randset.moves;
				} else {
					setMoves = [];
					for (var role in randset.roles) {
						for (var q = 0; q < randset.roles[role].moves.length; q++) {
							var moveName = randset.roles[role].moves[q];
							if (setMoves.indexOf(moveName) === -1) setMoves.push(moveName);
						}
					}
				}
			}
			var moves = selectMovesFromRandomOptions(setMoves);
			for (i = 0; i < 4; i++) {
				moveObj = pokeObj.find(".move" + (i + 1) + " select.move-selector");
				moveObj.attr('data-prev', moveObj.val());
				setSelectValueIfValid(moveObj, moves[i], "(No Move)");
				moveObj.change();
			}
			if (randset) {
				$(this).closest('.poke-info').find(".move-pool").show();
				$(this).closest('.poke-info').find(".extraSetMoves").html(formatMovePool(setMoves));
			}
		} else {
			pokeObj.find(".teraType").val(pokemon.types[0]);
			pokeObj.find(".level").val(100);
			pokeObj.find(".hp .evs").val(0);
			pokeObj.find(".hp .ivs").val(31);
			pokeObj.find(".hp .dvs").val(15);
			for (i = 0; i < LEGACY_STATS[gen].length; i++) {
				pokeObj.find("." + LEGACY_STATS[gen][i] + " .evs").val(0);
				pokeObj.find("." + LEGACY_STATS[gen][i] + " .ivs").val(31);
				pokeObj.find("." + LEGACY_STATS[gen][i] + " .dvs").val(15);
			}
			pokeObj.find(".nature").val("Hardy");
			setSelectValueIfValid(abilityObj, pokemon.ab, "");
			itemObj.val("");
			for (i = 0; i < 4; i++) {
				moveObj = pokeObj.find(".move" + (i + 1) + " select.move-selector");
				moveObj.attr('data-prev', moveObj.val());
				moveObj.val("(No Move)");
				moveObj.change();
			}
			if ($("#randoms").prop("checked")) {
				$(this).closest('.poke-info').find(".move-pool").hide();
			}
		}
		if (typeof getSelectedTiers === "function") { // doesn't exist when in 1vs1 mode
			var format = getSelectedTiers()[0];
			var is50lvl = startsWith(format, "VGC") || startsWith(format, "Battle Spot");
			//var isDoubles = format === 'Doubles' || has50lvl; *TODO*
			if (format === "LC") pokeObj.find(".level").val(5);
			if (is50lvl) pokeObj.find(".level").val(50);
			//if (isDoubles) field.gameType = 'Doubles'; *TODO*
		}
		var formeObj = $(this).siblings().find(".forme").parent();
		itemObj.prop("disabled", false);
		var baseForme;
		if (pokemon.baseSpecies && pokemon.baseSpecies !== pokemon.name) {
			baseForme = pokedex[pokemon.baseSpecies];
		}
		if (pokemon.otherFormes) {
			showFormes(formeObj, resolvedPokemonName, pokemon, resolvedPokemonName);
		} else if (baseForme && baseForme.otherFormes) {
			showFormes(formeObj, resolvedPokemonName, baseForme, pokemon.baseSpecies);
		} else {
			formeObj.hide();
		}
		calcHP(pokeObj);
		calcStats(pokeObj);
		abilityObj.change();
		itemObj.change();
		if (pokemon.gender === "N") {
			pokeObj.find(".gender").parent().hide();
			pokeObj.find(".gender").val("");
		} else pokeObj.find(".gender").parent().show();
		// Sets holding their Mega Stone start in the base forme (the button Mega Evolves them);
		// Wishiwashi (Lv. 20+) starts in School Forme, as it does in battle
		setMegaState(pokeObj, startsInAltForme(getMegaDataFor(getSlotBaseSpeciesName(pokeObj), pokeObj.find(".item").val(), pokeObj.find(".level").val())));
	}
	window.NO_CALC = false;
	updateDoublesControlState();
});

function formatMovePool(moves) {
	var formatted = [];
	for (var i = 0; i < moves.length; i++) {
		formatted.push(isKnownDamagingMove(moves[i]) ? moves[i] : '<i>' + moves[i] + '</i>');
	}
	return formatted.join(', ');
}

function isKnownDamagingMove(move) {
	var m = GENERATION.moves.get(calc.toID(move));
	return m && m.basePower;
}

function selectMovesFromRandomOptions(moves) {
	var selected = [];

	var nonDamaging = [];
	for (var i = 0; i < moves.length; i++) {
		if (isKnownDamagingMove(moves[i])) {
			selected.push(moves[i]);
			if (selected.length >= 4) break;
		} else {
			nonDamaging.push(moves[i]);
		}
	}

	while (selected.length < 4 && nonDamaging.length) {
		selected.push(nonDamaging.pop());
	}

	return selected;
}

function showFormes(formeObj, pokemonName, pokemon, baseFormeName) {
	var formes = pokemon.otherFormes.slice();
	formes.unshift(baseFormeName);

	var defaultForme = formes.indexOf(pokemonName);
	if (defaultForme < 0) defaultForme = 0;

	var formeOptions = getSelectOptions(formes, false, defaultForme);
	formeObj.children("select").find("option").remove().end().append(formeOptions).change();
	formeObj.show();
}

function setSelectValueIfValid(select, value, fallback) {
	select.val(!value ? fallback : select.children("option[value='" + value + "']").length ? value : fallback);
}

/* ---------- Mega Evolution toggle ----------
 * When the selected set holds the Mega Stone of its species, the panel shows a "Mega" button
 * that switches to the Mega forme; sets start in the base forme (formes with startsActive, such as
 * Wishiwashi's School Forme, start in the alternate forme).
 * The active Mega forme is stored in the poke-info "data-mega-forme" attribute, read by createPokemon.
 * Mega data (ability/types/base stats from the ROM) comes from js/data/mega_data.js. */
function getSlotBaseSpeciesName(pokeObj) {
	var fullSetName = String(pokeObj.find("input.set-selector").val() || "");
	var cut = fullSetName.indexOf(" (");
	return resolvePokedexSpeciesName(cut !== -1 ? fullSetName.substring(0, cut) : fullSetName);
}

/* Battle formes that need no item, handled with the same toggle as the Megas:
 * the button switches between the base forme and "mega" (types/base stats from the calc pokedex). */
var ITEMLESS_FORME_CHANGES = {
	"Wishiwashi-Solo": {mega: "Wishiwashi-School", ability: "Schooling", minLevel: 20, startsActive: true, rowLabel: "Forme", button: "School Forme",
		title: "Switch between Solo Forme and School Forme (Schooling: from Lv. 20, School Forme while HP is above 1/4)"}
};

function getItemlessFormeData(speciesName, level) {
	if (!speciesName || !pokedex) return null;
	for (var base in ITEMLESS_FORME_CHANGES) {
		if (toPokedexId(base) !== toPokedexId(speciesName)) continue;
		var change = ITEMLESS_FORME_CHANGES[base];
		var forme = pokedex[change.mega];
		if (!forme || (change.minLevel && ~~level < change.minLevel)) return null;
		return {base: base, mega: change.mega, ability: change.ability, types: forme.types, bs: forme.bs,
			startsActive: !!change.startsActive, rowLabel: change.rowLabel, button: change.button, title: change.title};
	}
	return null;
}

// Whether a freshly selected set starts in the alternate forme (Megas do not: they start in the base forme)
function startsInAltForme(data) {
	return !!(data && data.startsActive);
}

function getMegaDataFor(speciesName, itemName, level) {
	var itemless = getItemlessFormeData(speciesName, level);
	if (itemless) return itemless;
	if (typeof MEGA_STONE_DATA === "undefined" || !speciesName || !itemName || !pokedex) return null;
	var data = MEGA_STONE_DATA[itemName];
	if (!data || !pokedex[data.mega]) return null;
	return toPokedexId(data.base) === toPokedexId(speciesName) ? data : null;
}

function getActiveMegaForme(pokeObj) {
	return pokeObj.attr("data-mega-forme") || "";
}

function setPokemonFormeFields(pokeObj, types, bs) {
	pokeObj.find(".type1").val(types[0]);
	pokeObj.find(".type2").val(types[1] || "");
	pokeObj.find(".hp .base").val(bs.hp);
	for (var i = 0; i < LEGACY_STATS[gen].length; i++) {
		var stat = LEGACY_STATS[gen][i];
		if (bs[stat] !== undefined) pokeObj.find("." + stat + " .base").val(bs[stat]);
	}
}

function setMegaState(pokeObj, active) {
	var baseName = getSlotBaseSpeciesName(pokeObj);
	var data = getMegaDataFor(baseName, pokeObj.find(".item").val(), pokeObj.find(".level").val());
	var abilityObj = pokeObj.find(".ability");
	var wasActive = !!getActiveMegaForme(pokeObj);
	if (!data) active = false;

	if (active && !wasActive) {
		pokeObj.attr("data-mega-forme", data.mega);
		pokeObj.attr("data-base-ability", abilityObj.val() || "");
		setPokemonFormeFields(pokeObj, data.types, data.bs);
		setSelectValueIfValid(abilityObj, data.ability, abilityObj.val());
	} else if (!active && wasActive) {
		var base = pokedex[baseName];
		var baseAbility = pokeObj.attr("data-base-ability");
		pokeObj.removeAttr("data-mega-forme").removeAttr("data-base-ability");
		if (base) setPokemonFormeFields(pokeObj, base.types, base.bs);
		if (baseAbility) setSelectValueIfValid(abilityObj, baseAbility, abilityObj.val());
	}

	var megaRow = pokeObj.find(".mega-row").toggle(!!data);
	megaRow.find("label").text((data && data.rowLabel) || "Mega");
	pokeObj.find(".mega-toggle")
		.toggleClass("active", active)
		.attr("aria-pressed", active ? "true" : "false")
		.attr("title", (data && data.title) || "Switch between the base forme and the Mega forme (the set holds its Mega Stone)")
		.text(active ? data.mega + " ✓" : ((data && data.button) || "Mega Evolve"));

	if (active !== wasActive) {
		var icon = document.getElementById(pokeObj.prop("id") + "mon");
		if (icon) setPokemonSprite(icon, active ? data.mega : baseName);
		calcHP(pokeObj);
		calcStats(pokeObj);
		abilityObj.change();
		if (!window.NO_CALC) pokeObj.find(".type1").change();
	}
}

$(document).on("click", ".mega-toggle", function () {
	var pokeObj = $(this).closest(".poke-info");
	setMegaState(pokeObj, !getActiveMegaForme(pokeObj));
});

$(".forme").change(function () {
	var altForme = pokedex[$(this).val()],
		container = $(this).closest(".info-group").siblings(),
		fullSetName = container.find(".select2-chosen").first().text(),
		pokemonName = fullSetName.substring(0, fullSetName.indexOf(" (")),
		setName = fullSetName.substring(fullSetName.indexOf("(") + 1, fullSetName.lastIndexOf(")"));

	$(this).parent().siblings().find(".type1").val(altForme.types[0]);
	$(this).parent().siblings().find(".type2").val(altForme.types[1] ? altForme.types[1] : "");
	for (var i = 0; i < LEGACY_STATS[9].length; i++) {
		var baseStat = container.find("." + LEGACY_STATS[9][i]).find(".base");
		baseStat.val(altForme.bs[LEGACY_STATS[9][i]]);
		baseStat.keyup();
	}
	var isRandoms = $("#randoms").prop("checked");
	var pokemonSets = isRandoms ? randdex[pokemonName] : setdex[pokemonName];
	var chosenSet = pokemonSets && pokemonSets[setName];
	var greninjaSet = $(this).val().indexOf("Greninja") !== -1;
	var isAltForme = $(this).val() !== pokemonName;
	if (isAltForme && abilities.indexOf(altForme.ab) !== -1 && !greninjaSet) {
		container.find(".ability").val(altForme.ab);
	} else if (greninjaSet) {
		$(this).parent().find(".ability");
	} else if (chosenSet) {
		if (!isRandoms) {
			container.find(".abilities").val(chosenSet.ability);
		} else {
			container.find(".ability").val(chosenSet.abilities[0]);
		}
	}
	container.find(".ability").keyup();

	if ($(this).val().indexOf("-Mega") !== -1 && $(this).val() !== "Rayquaza-Mega") {
		container.find(".item").val("").keyup();
	} else {
		container.find(".item").prop("disabled", false);
	}
});

function correctHiddenPower(pokemon) {
	if (!pokemon || !pokemon.moves) return pokemon;

	// Convert the legacy stats table to a useful one, and also figure out if all are maxed
	var ivs = {};
	var maxed = true;
	for (var i = 0; i < LEGACY_STATS[9].length; i++) {
		var s = LEGACY_STATS[9][i];
		var iv = ivs[legacyStatToStat(s)] = (pokemon.ivs && typeof pokemon.ivs[s] !== "undefined") ? pokemon.ivs[s] : 31;
		if (iv !== 31) maxed = false;
	}

	var expected = calc.Stats.getHiddenPower(GENERATION, ivs);
	for (var i = 0; i < pokemon.moves.length; i++) {
		var m = pokemon.moves[i].match(HIDDEN_POWER_REGEX);
		if (!m) continue;
		var declaredType = m[1] ? m[1].charAt(0).toUpperCase() + m[1].slice(1).toLowerCase() : "";

		// If Hidden Power is untyped in the set, display it with the IV-derived type.
		if (!declaredType) {
			pokemon.moves[i] = "Hidden Power " + expected.type;
			continue;
		}

		// After Gen 7 bottle caps mean we should not force IV rewrites.
		if (gen >= 7) continue;

		// The Pokemon has Hidden Power and is not maxed but the types don't match we don't
		// want to attempt to reconcile the user's IVs so instead just correct the HP type
		if (!maxed && expected.type.toLowerCase() !== declaredType.toLowerCase()) {
			pokemon.moves[i] = "Hidden Power " + expected.type;
		} else {
			// Otherwise, use the default preset hidden power IVs that PS would use
			var hpIVs = calc.Stats.getHiddenPowerIVs(GENERATION, declaredType);
			if (!hpIVs) continue; // some impossible type was specified, ignore

			pokemon.ivs = pokemon.ivs || { hp: 31, at: 31, df: 31, sa: 31, sd: 31, sp: 31 };
			pokemon.dvs = pokemon.dvs || { hp: 15, at: 15, df: 15, sa: 15, sd: 15, sp: 15 };
			for (var stat in hpIVs) {
				pokemon.ivs[calc.Stats.shortForm(stat)] = hpIVs[stat];
				pokemon.dvs[calc.Stats.shortForm(stat)] = calc.Stats.IVToDV(hpIVs[stat]);
			}
			if (gen < 3) {
				pokemon.dvs.hp = calc.Stats.getHPDV({
					atk: pokemon.ivs.at,
					def: pokemon.ivs.df,
					spe: pokemon.ivs.sp,
					spc: pokemon.ivs.sa
				});
				pokemon.ivs.hp = calc.Stats.DVToIV(pokemon.dvs.hp);
			}
		}
	}
	return pokemon;
}

/* ---------- Livello dinamico degli allenatori opzionali ----------
   Nella ROM (SetTrainerLevelIfDynamic, battle_util.c) i Pokemon degli allenatori opzionali
   prendono il livello piu' alto della squadra del giocatore. Nei set del calc questi
   allenatori hanno "level": "1": lo sostituiamo con il livello massimo del Team. */
var PLAYER_TEAM_ZONES = '[data-box-role="team"], #team-poke-list';

function isDynamicLevelSet(set) {
	return !!set && !set.isCustomSet && set.index !== undefined && ~~set.level === 1;
}

function getSetFromId(setId) {
	var open = (setId || "").indexOf(" (");
	if (open < 0 || typeof setdex === "undefined") return null;
	var species = setId.substring(0, open);
	var setName = setId.substring(open + 2, setId.lastIndexOf(")"));
	return (setdex[species] && setdex[species][setName]) || null;
}

// Livello massimo della squadra del giocatore (Team); se il Team e' vuoto usa il Pokemon in #p1
function getPlayerPartyMaxLevel() {
	var max = 0;
	var seen = {};
	$(PLAYER_TEAM_ZONES).find(".trainer-pok.left-side").each(function () {
		var id = this.dataset.id;
		if (seen[id]) return; // in doppie ogni pannello ha una copia dello stesso set
		seen[id] = true;
		var set = getSetFromId(id);
		var level = set ? ~~set.level : 0;
		if (level > max) max = level;
	});
	if (!max) max = ~~$("#p1 .level").val();
	return Math.min(100, max) || 1;
}

function resolveSetLevel(set) {
	return isDynamicLevelSet(set) ? getPlayerPartyMaxLevel() : set.level;
}

// Quando la squadra cambia, aggiorna il livello dei pannelli che mostrano un opzionale
function refreshDynamicSetLevels() {
	$(".poke-info").each(function () {
		var $poke = $(this);
		var set = getSetFromId($poke.find("input.set-selector").val());
		if (!isDynamicLevelSet(set)) return;
		var level = getPlayerPartyMaxLevel();
		if (~~$poke.find(".level").val() === level) return;
		$poke.find(".level").val(level).keyup();
	});
}

$(function () {
	if (typeof MutationObserver === "undefined") return;
	var pending = null;
	new MutationObserver(function (mutations) {
		for (var i = 0; i < mutations.length; i++) {
			if ($(mutations[i].target).is(PLAYER_TEAM_ZONES)) {
				clearTimeout(pending);
				pending = setTimeout(refreshDynamicSetLevels, 50);
				return;
			}
		}
	}).observe(document.body, {childList: true, subtree: true});
});

function createPokemon(pokeInfo) {
	if (typeof pokeInfo === "string") { // in this case, pokeInfo is the id of an individual setOptions value whose moveset's tier matches the selected tier(s)
		var name = pokeInfo.substring(0, pokeInfo.indexOf(" ("));
		var setName = pokeInfo.substring(pokeInfo.indexOf("(") + 1, pokeInfo.lastIndexOf(")"));
		var isRandoms = $("#randoms").prop("checked");
		var set = isRandoms ? randdex[name] : correctHiddenPower(setdex[name][setName]);
		if (!isRandoms && isDynamicLevelSet(set)) set = $.extend({}, set, {level: resolveSetLevel(set)});

		var ivs = {};
		var evs = {};
		for (var i = 0; i < LEGACY_STATS[gen].length; i++) {
			var legacyStat = LEGACY_STATS[gen][i];
			var stat = legacyStatToStat(legacyStat);

			ivs[stat] = (gen >= 3 && set.ivs && typeof set.ivs[legacyStat] !== "undefined") ? set.ivs[legacyStat] : 31;
			evs[stat] = (set.evs && typeof set.evs[legacyStat] !== "undefined") ? set.evs[legacyStat] : 0;
		}
		var moveNames = set.moves;
		if (isRandoms && gen >= 9) {
			moveNames = [];
			for (var role in set.roles) {
				for (var q = 0; q < set.roles[role].moves.length; q++) {
					var moveName = set.roles[role].moves[q];
					if (moveNames.indexOf(moveName) === -1) moveNames.push(moveName);
				}
			}
		}

		var pokemonMoves = [];
		for (var i = 0; i < 4; i++) {
			var moveName = moveNames[i];
			var isCrit = $('.move-crit')[i].checked || romGuaranteedCrit(name, set.ability, set.item, moveName);
			pokemonMoves.push(new calc.Move(gen, moves[moveName] ? moveName : "(No Move)", { ability: ability, item: item, isCrit: isCrit, }));
		}

		if (isRandoms) {
			pokemonMoves = pokemonMoves.filter(function (move) {
				return move.category !== "Status";
			});
		}

		// Sets are calculated in their base forme, like the panel default (Megas are not Mega Evolved);
		// formes that start active (Wishiwashi School) use the alternate forme's ability/types/stats
		var mega = !isRandoms ? getMegaDataFor(resolvePokedexSpeciesName(name), set.item, set.level) : null;
		var keepsMegaStone = !!mega;
		if (!startsInAltForme(mega)) mega = null;
		var megaOverrides;
		if (mega) {
			megaOverrides = {
				types: mega.types,
				baseStats: {hp: mega.bs.hp, atk: mega.bs.at, def: mega.bs.df, spa: mega.bs.sa, spd: mega.bs.sd, spe: mega.bs.sp}
			};
		}
		var setItem = set.item || "";
		// other Mega Stones are inert on this species; items unknown to the calc would break Knock Off
		if (!keepsMegaStone && typeof MEGA_STONE_DATA !== "undefined" && MEGA_STONE_DATA[setItem]) setItem = "";
		if (setItem && !GENERATION.items.get(calc.toID(setItem))) setItem = "";
		return new calc.Pokemon(gen, mega ? mega.mega : name, {
			level: set.level,
			ability: mega ? mega.ability : set.ability,
			abilityOn: true,
			item: setItem,
			nature: set.nature,
			ivs: ivs,
			evs: evs,
			moves: pokemonMoves,
			overrides: megaOverrides
		});
	} else {
		var setName = pokeInfo.find("input.set-selector").val();
		var name;
		if (setName.indexOf("(") === -1) {
			name = setName;
		} else {
			var pokemonName = setName.substring(0, setName.indexOf(" ("));
			var resolvedPokemonName = resolvePokedexSpeciesName(pokemonName);
			var species = pokedex[resolvedPokemonName];
			name = (species && (species.otherFormes || (species.baseSpecies && species.baseSpecies !== resolvedPokemonName))) ? pokeInfo.find(".forme").val() : resolvedPokemonName;
		}
		name = getActiveMegaForme(pokeInfo) || name;

		var baseStats = {};
		var ivs = {};
		var evs = {};
		var boosts = {};
		for (var i = 0; i < LEGACY_STATS[gen].length; i++) {
			var stat = legacyStatToStat(LEGACY_STATS[gen][i]);
			baseStats[stat === 'spc' ? 'spa' : stat] = ~~pokeInfo.find("." + LEGACY_STATS[gen][i] + " .base").val();
			ivs[stat] = gen > 2 ? ~~pokeInfo.find("." + LEGACY_STATS[gen][i] + " .ivs").val() : ~~pokeInfo.find("." + LEGACY_STATS[gen][i] + " .dvs").val() * 2 + 1;
			evs[stat] = ~~pokeInfo.find("." + LEGACY_STATS[gen][i] + " .evs").val();
			boosts[stat] = ~~pokeInfo.find("." + LEGACY_STATS[gen][i] + " .boost").val();
		}
		if (gen === 1) baseStats.spd = baseStats.spa;

		var ability = pokeInfo.find(".ability").val();
		var item = pokeInfo.find(".item").val();
		var isDynamaxed = pokeInfo.find(".max").prop("checked");
		var teraType = pokeInfo.find(".teraToggle").is(":checked") ? pokeInfo.find(".teraType").val() : undefined;
		pokeInfo.isDynamaxed = isDynamaxed;
		calcHP(pokeInfo);
		var curHP = ~~pokeInfo.find(".current-hp").val();
		// FIXME the Pokemon constructor expects non-dynamaxed HP
		if (isDynamaxed) curHP = Math.floor(curHP / 2);
		var types = [pokeInfo.find(".type1").val(), pokeInfo.find(".type2").val()];
		return new calc.Pokemon(gen, name, {
			level: ~~pokeInfo.find(".level").val(),
			ability: ability,
			abilityOn: pokeInfo.find(".abilityToggle").is(":checked") || isPlusMinusActive(pokeInfo, ability),
			item: item,
			gender: pokeInfo.find(".gender").is(":visible") ? getGender(pokeInfo.find(".gender").val()) : "N",
			nature: pokeInfo.find(".nature").val(),
			ivs: ivs,
			evs: evs,
			isDynamaxed: isDynamaxed,
			isSaltCure: pokeInfo.find(".saltcure").is(":checked"),
			alliesFainted: parseInt(pokeInfo.find(".alliesFainted").val()),
			boostedStat: pokeInfo.find(".boostedStat").val() || undefined,
			teraType: teraType,
			boosts: boosts,
			curHP: curHP,
			status: CALC_STATUS[pokeInfo.find(".status").val()],
			toxicCounter: status === 'Badly Poisoned' ? ~~pokeInfo.find(".toxic-counter").val() : 0,
			moves: [
				getMoveDetails(pokeInfo.find(".move1"), name, ability, item, isDynamaxed),
				getMoveDetails(pokeInfo.find(".move2"), name, ability, item, isDynamaxed),
				getMoveDetails(pokeInfo.find(".move3"), name, ability, item, isDynamaxed),
				getMoveDetails(pokeInfo.find(".move4"), name, ability, item, isDynamaxed)
			],
			overrides: {
				baseStats: baseStats,
				types: types
			}
		});
	}
}

function getGender(gender) {
	if (!gender || gender === 'genderless' || gender === 'N') return 'N';
	if (gender.toLowerCase() === 'male' || gender === 'M') return 'M';
	return 'F';
}

// Smeragis: CalcCritChanceStage della ROM (src/battle_script_commands.c), con lo stadio di brutto
// colpo e il flag alwaysCriticalHit delle mosse presi da moves_info.h (js/data/ai_moves.js).
// Focus Energy, Dragon Cheer, Laser Focus e Lucky Chant non sono noti al calc (contano come assenti).
var ROM_CRIT_ODDS = [24, 8, 2, 1, 1]; // sGen7CriticalHitOdds (B_CRIT_CHANCE = GEN_LATEST)
var ROM_CRIT_BLOCKED = -1;
var ROM_CRIT_ALWAYS = -2;

function romCritId(text) {
	return String(text || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function romCritMoveData(moveName) {
	var data = typeof window !== "undefined" ? window.AI_MOVE_DATA : null;
	var key = romCritId(moveName);
	if (!data || !key) return null;
	return data[key] || (/^hiddenpower/.test(key) ? data.hiddenpower : null) || null;
}

// attacker: {species, ability, item}; defender: {ability, status} oppure null (in quel caso il
// bersaglio non e considerato: Merciless e Battle Armor & co. li gestisce gia il calc).
// magicRoom: Magic Room annulla lo strumento (GetBattlerHoldEffect / AI_DecideHoldEffectForTurn).
// Restituisce lo stadio (0-4), ROM_CRIT_ALWAYS o ROM_CRIT_BLOCKED; null se la mossa non e nota.
function romCritStage(attacker, defender, moveName, magicRoom) {
	var rom = romCritMoveData(moveName);
	if (!rom) return null;
	var atkAbility = romCritId(attacker.ability);
	var stage;
	if ((rom.f && rom.f.indexOf("alwaysCrit") >= 0) ||
		(defender && atkAbility === "merciless" && (defender.status === "psn" || defender.status === "tox"))) {
		stage = ROM_CRIT_ALWAYS;
	} else {
		var species = romCritId(attacker.species);
		var item = (magicRoom || atkAbility === "klutz") ? "" : romCritId(attacker.item);
		stage = (rom.crit || 0) + (atkAbility === "superluck" ? 1 : 0);
		if (item === "scopelens" || item === "razorclaw") stage += 1;
		else if (item === "luckypunch" && species === "chansey") stage += 2;
		else if ((item === "leek" || item === "stick") && (/^farfetchd/.test(species) || species === "sirfetchd")) stage += 2;
		if (stage > ROM_CRIT_ODDS.length - 1) stage = ROM_CRIT_ODDS.length - 1;
	}
	if (defender && ["battlearmor", "shellarmor", "magmaarmor"].indexOf(romCritId(defender.ability)) >= 0) {
		return ROM_CRIT_BLOCKED;
	}
	return stage;
}

// Brutto colpo certo: sempre critico o probabilita 1/1 (stadio >= 3 con le probabilita Gen 7+).
function romCritIsGuaranteed(stage) {
	return stage === ROM_CRIT_ALWAYS || (stage !== null && stage >= 0 && ROM_CRIT_ODDS[stage] === 1);
}

// Danno mostrato dal calc: come nel gioco, un brutto colpo certo e sempre applicato.
function romGuaranteedCrit(species, ability, item, moveName) {
	return romCritIsGuaranteed(romCritStage({species: species, ability: ability, item: item}, null, moveName,
		$("#magicroom").prop("checked")));
}

// ShouldCalcCritDamage (src/battle_ai_util.c): l'AI calcola il danno come critico solo se il brutto
// colpo e certo (AI_FLAG_RISKY non e usato dagli allenatori). Abilita e strumenti sono quelli che
// l'AI conosce (aiData->abilities / holdEffects), senza Mold Breaker sul controllo di Battle Armor.
function romAiShouldCalcCrit(attacker, defender, moveName, magicRoom) {
	return romCritIsGuaranteed(romCritStage(
		{species: attacker.name, ability: attacker.ability, item: attacker.item},
		{ability: defender.ability, status: defender.status},
		moveName, magicRoom));
}

// Il calc con l'isCrit deciso dall'AI: ignora la spunta "Crit" della UI. isCrit e impostato dopo la
// costruzione perche il costruttore di Move lo forza a true per le mosse willCrit.
function romAiCalculate(attacker, defender, move, field) {
	var formation = false;
	if (move && move.name && move.name !== "(No Move)") {
		move = move.clone();
		move.isCrit = romAiShouldCalcCrit(attacker, defender, move.originalName || move.name, field && field.isMagicRoom);
		// Formation: l'AI della ROM stima un colpo pieno x1.8/x3/x3.8 (min/mediano/max), non i colpi scelti nella UI
		formation = romAiFormationMove(attacker, move, field);
		if (formation) move.hits = 1;
	}
	var result = calc.calculate(gen, attacker, defender, move, field);
	if (formation) result.romFormation = true;
	return result;
}

// AI_CalcDamage: Formation vale per le mosse di IsMoveAffectedByParentalBond, tranne Counter / Mirror Coat / Metal Burst.
function romAiFormationMove(attacker, move, field) {
	if (!attacker.hasAbility("Formation") || move.category === "Status" || !move.bp) return false;
	var rom = (window.AI_MOVE_DATA || {})[(move.originalName || move.name).toLowerCase().replace(/[^a-z0-9]/g, "")];
	if (!rom || rom.c === "S" || rom.strikes > 1 || (rom.f && rom.f.indexOf("noPB") >= 0)) return false;
	var excluded = ["MULTI_HIT", "OHKO", "COUNTER", "MIRROR_COAT", "METAL_BURST", "TWO_TURNS_ATTACK", "SOLAR_BEAM", "SEMI_INVULNERABLE", "GEOMANCY", "SKY_DROP"];
	if (excluded.indexOf(rom.e) >= 0) return false;
	// In doppio una mossa ad area colpisce una volta sola (si assume che i bersagli siano due)
	if (field && field.gameType === "Doubles" && (rom.t === "BOTH" || rom.t === "FOES_AND_ALLY")) return false;
	return true;
}

function getMoveDetails(moveInfo, species, ability, item, useMax) {
	var moveName = moveInfo.find("select.move-selector").val();
	var isZMove = gen > 6 && moveInfo.find("input.move-z").prop("checked");
	var isCrit = moveInfo.find(".move-crit").prop("checked") || romGuaranteedCrit(species, ability, item, moveName);
	var hits = +moveInfo.find(".move-hits").val();
	var timesUsed = +moveInfo.find(".stat-drops").val();
	var timesUsedWithMetronome = moveInfo.find(".metronome").is(':visible') ? +moveInfo.find(".metronome").val() : 1;
	var overrides = {
		basePower: +moveInfo.find(".move-bp").val(),
		type: moveInfo.find(".move-type").val()
	};
	if (gen >= 4) overrides.category = moveInfo.find(".move-cat").val();
	// Retaliate (EFFECT_RETALIATE): potenza x2 se un alleato e andato KO nel turno precedente.
	// Per l'AI (P2/P4), "First turn on field" = e entrato dopo il KO di un compagno.
	if (moveName === "Retaliate" && $("#aiFirstTurn").prop("checked")) {
		var slotId = moveInfo.closest(".poke-info").attr("id");
		if (slotId === "p2" || slotId === "p4") overrides.basePower *= 2;
	}
	// Fury Cutter (CalcFuryCutterBasePower): potenza x2 per ogni uso consecutivo dopo il primo,
	// contatore massimo 3 (B_UPDATED_MOVE_DATA >= GEN_6) -> 40 / 80 / 160
	if (moveName === "Fury Cutter") {
		var furyUses = Math.min(Math.max(+moveInfo.find(".fury-cutter").val() || 1, 1), 3);
		overrides.basePower *= Math.pow(2, furyUses - 1);
	}

	return new calc.Move(gen, moveName, {
		ability: ability, item: item, useZ: isZMove, species: species, isCrit: isCrit, hits: hits,
		timesUsed: timesUsed, timesUsedWithMetronome: timesUsedWithMetronome, overrides: overrides, useMax: useMax
	});
}

function getAllySlotId(slotId) {
	switch (slotId) {
		case "p1": return document.getElementById("p3") ? "p3" : null;
		case "p2": return document.getElementById("p4") ? "p4" : null;
		case "p3": return document.getElementById("p1") ? "p1" : null;
		case "p4": return document.getElementById("p2") ? "p2" : null;
		default: return null;
	}
}

// Plus / Minus (CalcAttackStat, B_PLUS_MINUS_INTERACTION = Gen 5+): x1.5 Sp. Atk on special moves
// when the ally on the field is alive and has Plus or Minus. In doubles it turns on by itself, without the toggle.
function isPlusMinusActive(pokeInfo, ability) {
	if ((ability !== "Plus" && ability !== "Minus") || !pokeInfo || typeof pokeInfo.attr !== "function") {
		return false;
	}
	if ($("input:radio[name='format']:checked").val() !== "Doubles") {
		return false;
	}
	var allySlotId = getAllySlotId(pokeInfo.attr("id"));
	if (!allySlotId) {
		return false;
	}
	var $ally = $("#" + allySlotId);
	var allyAbility = String($ally.find(".ability").val() || "").trim();
	return (allyAbility === "Plus" || allyAbility === "Minus") && ~~$ally.find(".current-hp").val() > 0;
}

function getAutoAllySupport(slotId, gameType, weather) {
	var support = {
		isFlowerGift: false,
		isFriendGuard: false,
		isBattery: false,
		isPowerSpot: false
	};
	if (gameType !== "Doubles") {
		return support;
	}
	var allySlotId = getAllySlotId(slotId);
	if (!allySlotId) {
		return support;
	}
	var ability = String($("#" + allySlotId + " .ability").val() || "").trim();
	support.isFlowerGift = ability === "Flower Gift" && (weather === "Sun" || weather === "Harsh Sunshine");
	support.isFriendGuard = ability === "Friend Guard";
	support.isBattery = ability === "Battery";
	support.isPowerSpot = ability === "Power Spot";
	return support;
}

// Custom: Damp on the field weakens Fire like Water Sport (battle_util.c); the button follows Damp entering or leaving the field
var lastDampOnField = false;
var waterSportBeforeDamp = false;
function isDampOnField() {
	var ids = $("input:radio[name='format']:checked").val() === "Doubles" ? ["p1", "p2", "p3", "p4"] : ["p1", "p2"];
	return ids.some(function (id) { return $("#" + id + " .ability").val() === "Damp"; });
}
function syncWaterSportWithDamp() {
	var damp = isDampOnField();
	if (damp === lastDampOnField) return;
	if (damp) {
		waterSportBeforeDamp = $("#watersport").prop("checked");
		$("#watersport").prop("checked", true);
	} else {
		$("#watersport").prop("checked", waterSportBeforeDamp);
	}
	lastDampOnField = damp;
}

function createField() {
	var gameType = $("input:radio[name='format']:checked").val();
	syncWaterSportWithDamp();
	var calcPair = getActiveCalcPairIds();
	var isBeadsOfRuin = $("#beads").prop("checked");
	var isTabletsOfRuin = $("#tablets").prop("checked");
	var isSwordOfRuin = $("#sword").prop("checked");
	var isVesselOfRuin = $("#vessel").prop("checked");
	var isMagicRoom = $("#magicroom").prop("checked");
	var isWonderRoom = $("#wonderroom").prop("checked");
	var isGravity = $("#gravity").prop("checked");
	var isInverse = $("#inverse").prop("checked");
	var isTrickRoom = $("#trickroom").prop("checked");
	var isWaterSport = $("#watersport").prop("checked");
	var isMudSport = $("#mudsport").prop("checked");
	var isSR = [$("#srL").prop("checked"), $("#srR").prop("checked")];
	var weather;
	var spikes;
	if (gen === 2) {
		spikes = [$("#gscSpikesL").prop("checked") ? 1 : 0, $("#gscSpikesR").prop("checked") ? 1 : 0];
		weather = $("input:radio[name='gscWeather']:checked").val();
	} else {
		weather = $("input:radio[name='weather']:checked").val();
		spikes = [~~$("input:radio[name='spikesL']:checked").val(), ~~$("input:radio[name='spikesR']:checked").val()];
	}
	var toxicSpikes = gen >= 4 ? [~~$("input:radio[name='toxicSpikesL']:checked").val(), ~~$("input:radio[name='toxicSpikesR']:checked").val()] : [0, 0];
	var isStickyWeb = gen >= 6 ? [$("#stickyWebL").prop("checked"), $("#stickyWebR").prop("checked")] : [false, false];
	var steelsurge = [$("#steelsurgeL").prop("checked"), $("#steelsurgeR").prop("checked")];
	var vinelash = [$("#vinelashL").prop("checked"), $("#vinelashR").prop("checked")];
	var wildfire = [$("#wildfireL").prop("checked"), $("#wildfireR").prop("checked")];
	var cannonade = [$("#cannonadeL").prop("checked"), $("#cannonadeR").prop("checked")];
	var volcalith = [$("#volcalithL").prop("checked"), $("#volcalithR").prop("checked")];
	var terrain = ($("input:checkbox[name='terrain']:checked").val()) ? $("input:checkbox[name='terrain']:checked").val() : "";
	var isReflect = [$("#reflectL").prop("checked"), $("#reflectR").prop("checked")];
	var isLightScreen = [$("#lightScreenL").prop("checked"), $("#lightScreenR").prop("checked")];
	var isProtected = [$("#protectL").prop("checked"), $("#protectR").prop("checked")];
	var isSeeded = [$("#leechSeedL").prop("checked"), $("#leechSeedR").prop("checked")];
	var isAquaRing = [$("#aquaRingL").prop("checked"), $("#aquaRingR").prop("checked")];
	var isSubstitute = [$("#substituteL").prop("checked"), $("#substituteR").prop("checked")];
	var isForesight = [$("#foresightL").prop("checked"), $("#foresightR").prop("checked")];
	var isHelpingHand = [$("#helpingHandL").prop("checked"), $("#helpingHandR").prop("checked")];
	var isTailwind = [$("#tailwindL").prop("checked"), $("#tailwindR").prop("checked")];
	var isFlowerGift = [$("#flowerGiftL").prop("checked"), $("#flowerGiftR").prop("checked")];
	var isFriendGuard = [$("#friendGuardL").prop("checked"), $("#friendGuardR").prop("checked")];
	var isAuroraVeil = [$("#auroraVeilL").prop("checked"), $("#auroraVeilR").prop("checked")];
	var isBattery = [$("#batteryL").prop("checked"), $("#batteryR").prop("checked")];
	var isPowerSpot = [$("#powerSpotL").prop("checked"), $("#powerSpotR").prop("checked")];
	var allySupport = [
		getAutoAllySupport(calcPair.attackerId, gameType, weather),
		getAutoAllySupport(calcPair.defenderId, gameType, weather)
	];
	// TODO: support switching in as well!
	var isSwitchingOut = [$("#switchingL").prop("checked"), $("#switchingR").prop("checked")];

	var createSide = function (i) {
		return new calc.Side({
			spikes: spikes[i], isSR: isSR[i], steelsurge: steelsurge[i],
			toxicSpikes: toxicSpikes[i], isStickyWeb: !!isStickyWeb[i],
			vinelash: vinelash[i], wildfire: wildfire[i], cannonade: cannonade[i], volcalith: volcalith[i],
			isReflect: isReflect[i], isLightScreen: isLightScreen[i],
			isProtected: isProtected[i], isSeeded: isSeeded[i], isAquaRing: isAquaRing[i], isSubstitute: isSubstitute[i], isForesight: isForesight[i],
			isTailwind: isTailwind[i], isHelpingHand: isHelpingHand[i],
			isFlowerGift: isFlowerGift[i] || allySupport[i].isFlowerGift,
			isFriendGuard: isFriendGuard[i] || allySupport[i].isFriendGuard,
			isAuroraVeil: isAuroraVeil[i],
			isBattery: isBattery[i] || allySupport[i].isBattery,
			isPowerSpot: isPowerSpot[i] || allySupport[i].isPowerSpot,
			isSwitching: isSwitchingOut[i] ? 'out' : undefined
		});
	};
	return new calc.Field({
		gameType: gameType, weather: weather, terrain: terrain,
		isMagicRoom: isMagicRoom, isWonderRoom: isWonderRoom, isGravity: isGravity, isInverse: isInverse, isTrickRoom: isTrickRoom,
		isWaterSport: isWaterSport, isMudSport: isMudSport,
		isBeadsOfRuin: isBeadsOfRuin, isTabletsOfRuin: isTabletsOfRuin,
		isSwordOfRuin: isSwordOfRuin, isVesselOfRuin: isVesselOfRuin,
		attackerSide: createSide(0), defenderSide: createSide(1)
	});
}

function calcHP(poke) {
	var total = calcStat(poke, "hp");
	var $maxHP = poke.find(".max-hp");

	var prevMaxHP = Number($maxHP.attr('data-prev')) || total;
	var $currentHP = poke.find(".current-hp");
	var prevCurrentHP = $currentHP.attr('data-set') ? Math.min(Number($currentHP.val()), prevMaxHP) : prevMaxHP;
	// NOTE: poke.find(".percent-hp").val() is a rounded value!
	var prevPercentHP = 100 * prevCurrentHP / prevMaxHP;

	$maxHP.text(total);
	$maxHP.attr('data-prev', total);

	var newCurrentHP = calcCurrentHP(poke, total, prevPercentHP);
	calcPercentHP(poke, total, newCurrentHP);

	$currentHP.attr('data-set', true);
}

function calcStat(poke, StatID) {
	var stat = poke.find("." + StatID);
	var base = ~~stat.find(".base").val();
	var level = ~~poke.find(".level").val();
	var nature, ivs, evs;
	if (gen < 3) {
		ivs = ~~stat.find(".dvs").val() * 2;
		evs = 252;
	} else {
		ivs = ~~stat.find(".ivs").val();
		evs = ~~stat.find(".evs").val();
		if (StatID !== "hp") nature = poke.find(".nature").val();
	}
	// Shedinja still has 1 max HP during the effect even if its Dynamax Level is maxed (DaWoblefet)
	var total = calc.calcStat(gen, legacyStatToStat(StatID), base, ivs, evs, level, nature);
	if (gen > 7 && StatID === "hp" && poke.isDynamaxed && total !== 1) {
		total *= 2;
	}
	stat.find(".total").text(total);
	return total;
}

var GENERATION = {
	'1': 1, 'rb': 1, 'rby': 1,
	'2': 2, 'gs': 2, 'gsc': 2,
	'3': 3, 'rs': 3, 'rse': 3, 'frlg': 3, 'adv': 3,
	'4': 4, 'dp': 4, 'dpp': 4, 'hgss': 4,
	'5': 5, 'bw': 5, 'bw2': 5, 'b2w2': 5,
	'6': 6, 'xy': 6, 'oras': 6,
	'7': 7, 'sm': 7, 'usm': 7, 'usum': 7,
	'8': 8, 'ss': 8,
	'9': 9, 'sv': 9
};

var SETDEX = [
	{},
	typeof SETDEX_RBY === 'undefined' ? {} : SETDEX_RBY,
	typeof SETDEX_GSC === 'undefined' ? {} : SETDEX_GSC,
	typeof SETDEX_ADV === 'undefined' ? {} : SETDEX_ADV,
	typeof SETDEX_DPP === 'undefined' ? {} : SETDEX_DPP,
	typeof SETDEX_BW === 'undefined' ? {} : SETDEX_BW,
	typeof SETDEX_XY === 'undefined' ? {} : SETDEX_XY,
	typeof SETDEX_SM === 'undefined' ? {} : SETDEX_SM,
	typeof SETDEX_SS === 'undefined' ? {} : SETDEX_SS,
	typeof SETDEX_SV === 'undefined' ? {} : SETDEX_SV,
];
var RANDDEX = [
	{},
	typeof GEN1RANDOMBATTLE === 'undefined' ? {} : GEN1RANDOMBATTLE,
	typeof GEN2RANDOMBATTLE === 'undefined' ? {} : GEN2RANDOMBATTLE,
	typeof GEN3RANDOMBATTLE === 'undefined' ? {} : GEN3RANDOMBATTLE,
	typeof GEN4RANDOMBATTLE === 'undefined' ? {} : GEN4RANDOMBATTLE,
	typeof GEN5RANDOMBATTLE === 'undefined' ? {} : GEN5RANDOMBATTLE,
	typeof GEN6RANDOMBATTLE === 'undefined' ? {} : GEN6RANDOMBATTLE,
	typeof GEN7RANDOMBATTLE === 'undefined' ? {} : GEN7RANDOMBATTLE,
	typeof GEN8RANDOMBATTLE === 'undefined' ? {} : GEN8RANDOMBATTLE,
	typeof GEN9RANDOMBATTLE === 'undefined' ? {} : GEN9RANDOMBATTLE,
];
var gen, genWasChanged, notation, pokedex, setdex, randdex, typeChart, moves, abilities, items, calcHP, calcStat, GENERATION;

TR_NAMES = get_trainer_names()
populatePartnerSelect();

$(".gen").change(function () {
	/*eslint-disable */
	gen = ~~$(this).val() || 9;
	GENERATION = calc.Generations.get(gen);
	var params = new URLSearchParams(window.location.search);
	if (gen === 9) {
		params.delete('gen');
		params = '' + params;
		if (window.history && window.history.replaceState) {
			window.history.replaceState({}, document.title, window.location.pathname + (params.length ? '?' + params : ''));
		}
	} else {
		//params.set('gen', gen);
		if (window.history && window.history.pushState) {
			params.sort();
			var path = window.location.pathname + params; //removed questionmark here
			window.history.pushState({}, document.title, path);
			gtag('config', 'UA-26211653-3', { 'page_path': path });
		}
	}
	genWasChanged = true;
	/* eslint-enable */
	// declaring these variables with var here makes z moves not work; TODO
	pokedex = calc.SPECIES[gen];
	setdex = SETDEX[gen];
	randdex = RANDDEX[gen];
	typeChart = calc.TYPE_CHART[gen];
	moves = calc.MOVES[gen];
	items = calc.ITEMS[gen];
	abilities = calc.ABILITIES[gen];
	clearField();
	$("#importedSets").prop("checked", false);
	loadDefaultLists();
	$(".gen-specific.g" + gen).show();
	$(".gen-specific").not(".g" + gen).hide();
	var typeOptions = getSelectOptions(Object.keys(typeChart));
	$("select.type1, select.move-type").find("option").remove().end().append(typeOptions);
	$("select.teraType").find("option").remove().end().append(getSelectOptions(Object.keys(typeChart).slice(1)));
	$("select.type2").find("option").remove().end().append("<option value=\"\">(none)</option>" + typeOptions);
	var moveOptions = getSelectOptions(Object.keys(moves), true);
	$("select.move-selector").find("option").remove().end().append(moveOptions);
	var abilityOptions = getSelectOptions(abilities, true);
	$("select.ability").find("option").remove().end().append("<option value=\"\">(other)</option>" + abilityOptions);
	var itemOptions = getSelectOptions(items, true);
	$("select.item").find("option").remove().end().append("<option value=\"\">(none)</option>" + itemOptions);

	$(".set-selector").val(getFirstValidSetOption().id);
	$(".set-selector").change();
});

function getFirstValidSetOption() {
	var sets = getSetOptions();
	// NB: The first set is never valid, so we start searching after it.
	for (var i = 1; i < sets.length; i++) {
		if (sets[i].id && sets[i].id.indexOf('(Blank Set)') === -1) return sets[i];
	}
	return undefined;
}

$(".notation").change(function () {
	notation = $(this).val();
});

function clearField() {
	$("#singles-format").prop("checked", true);
	$("#clear").prop("checked", true);
	$("#gscClear").prop("checked", true);
	$("#gravity").prop("checked", false);
	$("#trickroom").prop("checked", false);
	$("#watersport").prop("checked", false);
	$("#mudsport").prop("checked", false);
	waterSportBeforeDamp = false;
	lastDampOnField = false;
	$("#srL").prop("checked", false);
	$("#srR").prop("checked", false);
	$("#spikesL0").prop("checked", true);
	$("#spikesR0").prop("checked", true);
	$("#gscSpikesL").prop("checked", false);
	$("#gscSpikesR").prop("checked", false);
	$("#toxicSpikesL0").prop("checked", true);
	$("#toxicSpikesR0").prop("checked", true);
	$("#stickyWebL").prop("checked", false);
	$("#stickyWebR").prop("checked", false);
	$("#steelsurgeL").prop("checked", false);
	$("#steelsurgeR").prop("checked", false);
	$("#vinelashL").prop("checked", false);
	$("#vinelashR").prop("checked", false);
	$("#wildfireL").prop("checked", false);
	$("#wildfireR").prop("checked", false);
	$("#cannonadeL").prop("checked", false);
	$("#cannonadeR").prop("checked", false);
	$("#volcalithL").prop("checked", false);
	$("#volcalithR").prop("checked", false);
	$("#reflectL").prop("checked", false);
	$("#reflectR").prop("checked", false);
	$("#lightScreenL").prop("checked", false);
	$("#lightScreenR").prop("checked", false);
	$("#protectL").prop("checked", false);
	$("#protectR").prop("checked", false);
	$("#leechSeedL").prop("checked", false);
	$("#leechSeedR").prop("checked", false);
	$("#aquaRingL").prop("checked", false);
	$("#aquaRingR").prop("checked", false);
	$("#substituteL").prop("checked", false);
	$("#substituteR").prop("checked", false);
	$("#foresightL").prop("checked", false);
	$("#foresightR").prop("checked", false);
	$("#helpingHandL").prop("checked", false);
	$("#helpingHandR").prop("checked", false);
	$("#tailwindL").prop("checked", false);
	$("#tailwindR").prop("checked", false);
	$("#friendGuardL").prop("checked", false);
	$("#friendGuardR").prop("checked", false);
	$("#auroraVeilL").prop("checked", false);
	$("#auroraVeilR").prop("checked", false);
	$("#batteryL").prop("checked", false);
	$("#batteryR").prop("checked", false);
	$("#switchingL").prop("checked", false);
	$("#switchingR").prop("checked", false);
	$("input:checkbox[name='terrain']").prop("checked", false);
}

function getSetOptions(sets) {
	var setsHolder = sets;
	if (setsHolder === undefined) {
		setsHolder = pokedex;
	}
	var pokeNames = Object.keys(setsHolder);
	pokeNames.sort();
	var setOptions = [];
	for (var i = 0; i < pokeNames.length; i++) {
		var pokeName = pokeNames[i];
		setOptions.push({
			pokemon: pokeName,
			text: pokeName
		});
		if ($("#randoms").prop("checked")) {
			if (pokeName in randdex) {
				setOptions.push({
					pokemon: pokeName,
					set: 'Randoms Set',
					text: pokeName + " (Randoms)",
					id: pokeName + " (Randoms)"
				});
			}
		} else {
			if (pokeName in setdex) {
				var setNames = Object.keys(setdex[pokeName]);
				for (var j = 0; j < setNames.length; j++) {
					var setName = setNames[j];
					setOptions.push({
						pokemon: pokeName,
						set: setName,
						text: pokeName + " (" + setName + ")",
						id: pokeName + " (" + setName + ")",
						isCustom: setdex[pokeName][setName].isCustomSet,
						nickname: setdex[pokeName][setName].nickname || ""
					});
				}
			}
			setOptions.push({
				pokemon: pokeName,
				set: "Blank Set",
				text: pokeName + " (Blank Set)",
				id: pokeName + " (Blank Set)"
			});
		}
	}
	return setOptions;
}

function getSelectOptions(arr, sort, defaultOption) {
	if (sort) {
		arr.sort();
	}
	var r = '';
	for (var i = 0; i < arr.length; i++) {
		r += '<option value="' + arr[i] + '" ' + (defaultOption === i ? 'selected' : '') + '>' + arr[i] + '</option>';
	}
	return r;
}

function normalizeSetSearchValue(value) {
	return String(value || "").toUpperCase();
}

function optionMatchesSetSearch(option, searchTerm) {
	if (!searchTerm) {
		return true;
	}
	var terms = normalizeSetSearchValue(searchTerm).split(/\s+/).filter(Boolean);
	var haystacks = [
		normalizeSetSearchValue(option.pokemon),
		normalizeSetSearchValue(option.set),
		normalizeSetSearchValue(option.text),
		normalizeSetSearchValue(option.id)
	];
	return terms.every(function (term) {
		for (var i = 0; i < haystacks.length; i++) {
			if (haystacks[i].indexOf(term) !== -1) {
				return true;
			}
		}
		return false;
	});
}

function formatDefaultSetResult(option) {
	if ($("#randoms").prop("checked")) {
		return option.pokemon;
	}
	if (option.isTrainerOption) {
		return "<b>Trainer</b> " + option.text;
	}
	if (!option.set) {
		return "<b>" + option.text + "</b>";
	}
	return "&nbsp;&nbsp;&nbsp;" + option.set + " <small>(" + option.pokemon + ")</small>";
}

var stickyMoves = (function () {
	var lastClicked = 'resultMoveL1';
	$(".result-move").click(function () {
		if (this.id === lastClicked) {
			$(this).toggleClass("locked-move");
		} else {
			$('.locked-move').removeClass('locked-move');
		}
		lastClicked = this.id;
	});

	return {
		clearStickyMove: function () {
			lastClicked = null;
			$('.locked-move').removeClass('locked-move');
		},
		setSelectedMove: function (slot) {
			lastClicked = slot;
		},
		getSelectedSide: function () {
			if (lastClicked) {
				if (lastClicked.indexOf('resultMoveL') !== -1) {
					return 'p1';
				} else if (lastClicked.indexOf('resultMoveR') !== -1) {
					return 'p2';
				}
			}
			return null;
		}
	};
})();

function isPokeInfoGrounded(pokeInfo) {
	var teraType = pokeInfo.find(".teraToggle").is(":checked") ? pokeInfo.find(".teraType").val() : undefined;
	return $("#gravity").prop("checked") || (
		teraType ? teraType !== "Flying" : pokeInfo.find(".type1").val() !== "Flying" &&
			teraType ? teraType !== "Flying" : pokeInfo.find(".type2").val() !== "Flying" &&
			pokeInfo.find(".ability").val() !== "Levitate" &&
		pokeInfo.find(".item").val() !== "Air Balloon"
	);
}

function getTerrainEffects() {
	var slotIds = getBattleSlotIds();
	function applyTerrainState($slot, terrainValue) {
		if (terrainValue === "Electric") {
			$slot.find(".status").prop("disabled", false);
			$slot.find("[value='Asleep']").prop("disabled", isPokeInfoGrounded($slot));
		} else if (terrainValue === "Misty") {
			$slot.find(".status").prop("disabled", isPokeInfoGrounded($slot));
		} else {
			$slot.find("[value='Asleep']").prop("disabled", false);
			$slot.find(".status").prop("disabled", false);
		}
	}

	var className = $(this).prop("className");
	className = className.substring(0, className.indexOf(" "));
	switch (className) {
		case "type1":
		case "type2":
		case "teraType":
		case "teraToggle":
		case "item":
			var id = $(this).closest(".poke-info").prop("id");
			var terrainValue = $("input:checkbox[name='terrain']:checked").val();
			if (terrainValue === "Electric") {
				$("#" + id).find("[value='Asleep']").prop("disabled", isPokeInfoGrounded($("#" + id)));
			} else if (terrainValue === "Misty") {
				$("#" + id).find(".status").prop("disabled", isPokeInfoGrounded($("#" + id)));
			}
			break;
		case "ability":
			// with autoset, ability change may cause terrain change, need to consider both sides
			var terrainValue = $("input:checkbox[name='terrain']:checked").val();
			for (var i = 0; i < slotIds.length; i++) {
				applyTerrainState($("#" + slotIds[i]), terrainValue);
			}
			break;
		default:
			$("input:checkbox[name='terrain']").not(this).prop("checked", false);
			var selectedTerrain = ($(this).prop("checked")) ? $(this).val() : "";
			for (var j = 0; j < slotIds.length; j++) {
				applyTerrainState($("#" + slotIds[j]), selectedTerrain);
			}
			break;
	}
}

function loadDefaultLists() {
	$(".set-selector").select2({
		formatResult: function (object) {
			return formatDefaultSetResult(object);
		},
		query: function (query) {
			var pageSize = 30;
			var results = [];
			var trainerResults = [];
			if (!$("#randoms").prop("checked")) {
				var trainerOptions = getTrainerSearchOptions();
				for (var t = 0; t < trainerOptions.length; t++) {
					if (optionMatchesSetSearch(trainerOptions[t], query.term)) {
						trainerResults.push(trainerOptions[t]);
					}
				}
			}
			if (trainerResults.length) {
				query.callback({
					results: trainerResults.slice((query.page - 1) * pageSize, query.page * pageSize),
					more: trainerResults.length >= query.page * pageSize
				});
				return;
			}
			var options = getSetOptions();
			for (var i = 0; i < options.length; i++) {
				var option = options[i];
				if (optionMatchesSetSearch(option, query.term)) {
					if ($("#randoms").prop("checked")) {
						if (option.id) results.push(option);
					} else {
						results.push(option);
					}
				}
			}
			query.callback({
				results: results.slice((query.page - 1) * pageSize, query.page * pageSize),
				more: results.length >= query.page * pageSize
			});
		},
		initSelection: function (element, callback) {
			callback(getFirstValidSetOption());
		}
	});
	updateDoublesControlState();
}

function allPokemon(selector) {
	var slotIds = getBattleSlotIds();
	var pieces = [];
	for (var i = 0; i < slotIds.length; i++) {
		pieces.push("#" + slotIds[i] + " " + selector);
	}
	return pieces.join(", ");
}

function loadCustomList(id) {
	$("#" + id + " .set-selector").select2({
		formatResult: function (set) {
			return (set.nickname ? set.pokemon + " (" + set.nickname + ")" : set.id);
		},
		query: function (query) {
			var pageSize = 30;
			var results = [];
			var options = getSetOptions();
			for (var i = 0; i < options.length; i++) {
				var option = options[i];
				var pokeName = option.pokemon.toUpperCase();
				var setName = option.set ? option.set.toUpperCase() : option.set;
				if (option.isCustom && option.set && (!query.term || query.term.toUpperCase().split(" ").every(function (term) {
					return pokeName.indexOf(term) === 0 || pokeName.indexOf("-" + term) >= 0 || pokeName.indexOf(" " + term) >= 0 || setName.indexOf(term) === 0 || setName.indexOf("-" + term) >= 0 || setName.indexOf(" " + term) >= 0;
				}))) {
					results.push(option);
				}
			}
			query.callback({
				results: results.slice((query.page - 1) * pageSize, query.page * pageSize),
				more: results.length >= query.page * pageSize
			});
		},
		initSelection: function (element, callback) {
			var data = "";
			callback(data);
		}
	});
}

function get_trainer_names() {
	var all_poks = SETDEX_SV
	var trainer_names = []

	for (const [pok_name, poks] of Object.entries(all_poks)) {
		var pok_tr_names = Object.keys(poks)
		for (i in pok_tr_names) {
			var setData = poks[pok_tr_names[i]] || {}
			var index = Number(setData["index"])
			var slot = Number(setData["slot"])
			if (!isFinite(index)) {
				index = 999999
			}
			if (!isFinite(slot)) {
				slot = 999999
			}
			var trainer_name = pok_tr_names[i]
			trainer_names.push(`[${index}|${slot}]${pok_name} (${trainer_name})`)
		}
	}
	return trainer_names
}

function getAllyBoxTargets() {
	var $targets = $('.ally-slot-list[data-box-role="box1"]');
	if (!$targets.length && $('#box-poke-list').length) {
		$('#box-poke-list').attr("data-target-slot", "p1").attr("data-box-role", "box1").addClass("ally-slot-list");
		$targets = $('#box-poke-list');
	}
	return $targets;
}

function addBoxed(poke) {
	var setId = `${poke.name} (${poke.nameProp})`;
	getAllyBoxTargets().each(function () {
		var slotId = $(this).attr("data-target-slot") || "p1";
		var nodeId = `${poke.name}${poke.nameProp}-${slotId}`;
		if (document.getElementById(nodeId)) {
			return;
		}
		var newPoke = document.createElement("img");
		newPoke.id = nodeId;
		newPoke.className = "trainer-pok left-side";
		newPoke.dataset.id = setId;
		newPoke.dataset.targetSlot = slotId;
		setPokemonSprite(newPoke, poke.name);
		newPoke.addEventListener("dragstart", dragstart_handler);
		this.appendChild(newPoke);
	});
	scheduleAllyBoxMarks();
}

var SPRITE_NAME_ALIASES = {
	"Zygarde-10%": "Zygarde-10%25",
	"Tauros-Paldea-Water": "Tauros-Paldea-Aqua",
	"Tauros-Paldea-Fire": "Tauros-Paldea-Blaze",
	"Tauros-Paldea": "Tauros-Paldea-Combat",
	"Pumpkaboo-Super": "Pumpkaboo",
	"Aegislash-Shield": "Aegislash"
};

var SHOWDOWN_SPRITE_ALIASES = {
	"porygon-z": "porygonz",
	"mr-mime": "mrmime",
	"mr-mime-galar": "mrmime-galar",
	"mime-jr": "mimejr",
	"type-null": "typenull",
	"jangmo-o": "jangmoo",
	"hakamo-o": "hakamoo",
	"kommo-o": "kommoo",
	"nidoran-f": "nidoranf",
	"nidoran-m": "nidoranm",
	"oricorio-pom-pom": "oricorio-pompom",
	"tauros-paldea-combat": "taurospaldeacombat",
	"tauros-paldea-aqua": "taurospaldeaaqua",
	"tauros-paldea-blaze": "taurospaldeablaze"
};

// Nomi dei set (stile Showdown) -> chiave del pokedex del calc, che usa i nomi
// generati dalle costanti SPECIES_* della ROM (forme base esplicite).
var POKEDEX_FORM_ALIASES = {
	"Morpeko": "Morpeko-Full-Belly",
	"Toxtricity": "Toxtricity-Amped",
	"Basculegion": "Basculegion-Male",
	"Basculegion-F": "Basculegion-Female",
	"Basculin": "Basculin-Red-Striped",
	"Castform": "Castform-Normal",
	"Cherrim": "Cherrim-Overcast",
	"Darmanitan": "Darmanitan-Standard-Mode",
	"Dudunsparce": "Dudunsparce-Two-Segment",
	"Deerling": "Deerling-Spring",
	"Sawsbuck": "Sawsbuck-Spring",
	"Eiscue": "Eiscue-Ice",
	"Florges": "Florges-Red",
	"Furfrou": "Furfrou-Natural",
	"Furfrou-Diamond-Trim": "Furfrou-Diamond",
	"Gastrodon": "Gastrodon-West-Sea",
	"Gastrodon-East": "Gastrodon-East-Sea",
	"Shellos": "Shellos-West-Sea",
	"Shellos-East": "Shellos-East-Sea",
	"Indeedee": "Indeedee-M",
	"Indeedee-F": "Indeedee-F",
	"Lycanroc": "Lycanroc-Midday",
	"Meloetta": "Meloetta-Aria",
	"Meowstic": "Meowstic-Male",
	"Meowstic-F": "Meowstic-Female",
	"Mimikyu": "Mimikyu-Disguised",
	"Oricorio": "Oricorio-Baile",
	"Palafin": "Palafin-Zero",
	"Poltchageist": "Poltchageist-Counterfeit",
	"Squawkabilly": "Squawkabilly-Green",
	"Wishiwashi": "Wishiwashi-Solo"
};

// Indice id normalizzato -> chiave del pokedex, per i nomi che differiscono solo
// per spazi/punteggiatura (es. "Iron Bundle" -> "Iron-Bundle", "Sirfetch'd" -> "Sirfetchd").
var pokedexIdIndex = null;
var pokedexIdIndexSource = null;

function toPokedexId(name) {
	var s = String(name || "");
	if (s.normalize) {
		s = s.normalize("NFKD");
	}
	return s.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function lookupPokedexById(speciesName) {
	if (pokedexIdIndexSource !== pokedex) {
		pokedexIdIndex = {};
		for (var key in pokedex) {
			var id = toPokedexId(key);
			if (!(id in pokedexIdIndex)) {
				pokedexIdIndex[id] = key;
			}
		}
		pokedexIdIndexSource = pokedex;
	}
	return pokedexIdIndex[toPokedexId(speciesName)];
}

function resolvePokedexSpeciesName(speciesName) {
	if (!speciesName || !pokedex) {
		return speciesName;
	}
	if (pokedex[speciesName]) {
		return speciesName;
	}
	var aliased = POKEDEX_FORM_ALIASES[speciesName];
	if (aliased && pokedex[aliased]) {
		return aliased;
	}
	return lookupPokedexById(speciesName) || speciesName;
}

function getSpriteBaseSpecies(speciesName) {
	var resolvedSpeciesName = resolvePokedexSpeciesName(speciesName);
	var species = calc.SPECIES[9] && calc.SPECIES[9][resolvedSpeciesName];
	if (species && species.baseSpecies) {
		return species.baseSpecies;
	}
	return resolvedSpeciesName.indexOf("-") !== -1 ? resolvedSpeciesName.split("-")[0] : resolvedSpeciesName;
}

function toSpriteFileName(speciesName) {
	return SPRITE_NAME_ALIASES[speciesName] || speciesName;
}

function pushSpriteCandidate(candidates, candidate) {
	if (!candidate || candidates.indexOf(candidate) !== -1) {
		return;
	}
	candidates.push(candidate);
}

function toShowdownSpriteId(speciesName) {
	var name = toSpriteFileName(speciesName || "");
	name = name.replace(/\s*\((?:M|F|Male|Female)\)\s*$/i, "");
	if (name.normalize) {
		name = name.normalize("NFKD");
	}
	name = name.toLowerCase().trim();
	name = name.replace(/[.'’_:]/g, "");
	name = name.replace(/\s+/g, "");
	return SHOWDOWN_SPRITE_ALIASES[name] || name;
}

function addSpriteNameVariants(candidates, speciesName) {
	if (!speciesName) {
		return;
	}
	var aliased = toSpriteFileName(speciesName);
	var compact = speciesName
		.replace(/[%':.]/g, "")
		.replace(/\s+/g, "%20");
	var compactAliased = aliased
		.replace(/[%':.]/g, "")
		.replace(/\s+/g, "%20");
	pushSpriteCandidate(candidates, aliased);
	pushSpriteCandidate(candidates, speciesName);
	pushSpriteCandidate(candidates, compact);
	pushSpriteCandidate(candidates, compactAliased);
}

function getSpriteCandidates(speciesName) {
	var baseSpecies = getSpriteBaseSpecies(speciesName);
	var candidates = [];
	addSpriteNameVariants(candidates, speciesName);
	addSpriteNameVariants(candidates, baseSpecies);
	return candidates;
}

function getSrcImgPokemon(poke) {
	if (!poke) {
		return;
	}
	return `https://play.pokemonshowdown.com/sprites/gen5/${toShowdownSpriteId(poke.name)}.png`
}

function setPokemonSprite(node, speciesName) {
	if (!node || !speciesName) {
		return;
	}
	var candidates = getSpriteCandidates(speciesName);
	var urls = [];
	var showdownId = toShowdownSpriteId(speciesName);
	if (showdownId) {
		urls.push(`https://play.pokemonshowdown.com/sprites/gen5/${showdownId}.png`);
	}
	for (var i = 0; i < candidates.length; i++) {
		urls.push(`https://raw.githubusercontent.com/May8th1995/sprites/master/${candidates[i]}.png`);
	}
	var showdownBaseId = toShowdownSpriteId(getSpriteBaseSpecies(speciesName));
	if (showdownBaseId && showdownBaseId !== showdownId) {
		urls.push(`https://play.pokemonshowdown.com/sprites/gen5/${showdownBaseId}.png`);
	}
	var uniqueUrls = [];
	for (var j = 0; j < urls.length; j++) {
		if (uniqueUrls.indexOf(urls[j]) === -1) {
			uniqueUrls.push(urls[j]);
		}
	}
	var currentIndex = 0;
	node.onerror = function () {
		currentIndex++;
		if (currentIndex < uniqueUrls.length) {
			node.src = uniqueUrls[currentIndex];
		} else {
			node.onerror = null;
		}
	};
	node.src = uniqueUrls[0];
}

function get_trainer_poks(trainer_name) {
	window.CURRENT_TRAINER = extractTrainerNameFromSet(trainer_name);
	var matches = []
	var trainerToken = `(${window.CURRENT_TRAINER})`
	for (i in TR_NAMES) {
		if (TR_NAMES[i].endsWith(trainerToken)) {
			matches.push(TR_NAMES[i])
		}
	}
	return matches.sort(sortmons)
}

// ---------------------------------------------------------------------------
// Partner delle lotte in multi: la squadra del partner va nello slot P3.
// I set "Partner ..." arrivano da battle_partners.party; i set degli avversari
// in multi hanno il campo "partners" con le etichette dei loro partner.
// ---------------------------------------------------------------------------

function getPartnerTeams() {
	if (PARTNER_TEAMS) {
		return PARTNER_TEAMS;
	}
	var byLabel = Object.create(null);
	var order = [];
	for (var i = 0; i < TR_NAMES.length; i++) {
		var setId = extractSetIdFromTrainerEntry(TR_NAMES[i]);
		var label = extractTrainerNameFromSet(setId);
		if (!startsWith(label, PARTNER_LABEL_PREFIX)) {
			continue;
		}
		if (!byLabel[label]) {
			byLabel[label] = { label: label, trainerIndex: parseTrainerSortKey(TR_NAMES[i]).trainerIndex, entries: [] };
			order.push(byLabel[label]);
		}
		byLabel[label].entries.push(TR_NAMES[i]);
	}
	order.sort(function (a, b) {
		return a.trainerIndex - b.trainerIndex;
	});
	for (var j = 0; j < order.length; j++) {
		order[j].entries.sort(sortmons);
	}
	PARTNER_TEAMS = { byLabel: byLabel, order: order };
	return PARTNER_TEAMS;
}

function populatePartnerSelect() {
	var $select = $(".partner-select");
	if (!$select.length || $select.data("populated")) {
		return;
	}
	var teams = getPartnerTeams().order;
	var options = ['<option value="">No partner</option>'];
	for (var i = 0; i < teams.length; i++) {
		var label = teams[i].label;
		var text = label.slice(PARTNER_LABEL_PREFIX.length);
		options.push('<option value="' + $("<div>").text(label).html().replace(/"/g, "&quot;") + '">' + $("<div>").text(text).html() + '</option>');
	}
	$select.html(options.join("")).data("populated", true);
}

function getPartnerSetIds(label) {
	var team = getPartnerTeams().byLabel[label];
	if (!team) {
		return [];
	}
	return team.entries.map(extractSetIdFromTrainerEntry);
}

function updatePartnerStripActive() {
	var currentSet = String($("#p3 .set-selector").val() || "");
	$(".partner-pok").each(function () {
		$(this).toggleClass("trainer-pok-active", $(this).attr("data-id") === currentSet);
	});
}

function renderPartnerStrip(label) {
	var $strip = $(".partner-pok-list");
	if (!$strip.length) {
		return;
	}
	var setIds = getPartnerSetIds(label);
	var nodes = [];
	for (var i = 0; i < setIds.length; i++) {
		var speciesName = setIds[i].split(" (")[0];
		var safeId = $("<div>").text(setIds[i]).html().replace(/"/g, "&quot;");
		nodes.push('<img class="trainer-pok partner-pok" data-id="' + safeId + '" data-species="' + $("<div>").text(speciesName).html().replace(/"/g, "&quot;") + '" data-target-slot="p3" title="' + safeId + '">');
	}
	$strip.html(nodes.join(""));
	$strip.find("img").each(function () {
		setPokemonSprite(this, this.dataset.species);
	});
	updatePartnerStripActive();
}

function selectPartner(label, loadLead) {
	populatePartnerSelect();
	label = getPartnerTeams().byLabel[label] ? label : "";
	$(".partner-select").val(label);
	renderPartnerStrip(label);
	if (!label || !loadLead || !document.getElementById("p3")) {
		return;
	}
	var setIds = getPartnerSetIds(label);
	var currentSet = String($("#p3 .set-selector").val() || "");
	if (setIds.length && setIds.indexOf(currentSet) === -1) {
		setSlotSet("p3", setIds[0]);
	}
}

function getSetPartners(fullSetName) {
	var text = String(fullSetName || "");
	var speciesName = text.substring(0, text.indexOf(" ("));
	var label = extractTrainerNameFromSet(text);
	var sets = (typeof SETDEX_SV !== "undefined" && SETDEX_SV[speciesName]) || null;
	var partners = sets && sets[label] && sets[label].partners;
	return Array.isArray(partners) ? partners : [];
}

// Avversario con partner: carica la squadra del partner e il suo primo Pokemon in P3
// (a meno che P3 sia gia' un Pokemon di uno dei partner possibili).
function syncPartnerForOpposingSet(fullSetName) {
	var partners = getSetPartners(fullSetName);
	if (!partners.length) {
		return;
	}
	var currentSet = String($("#p3 .set-selector").val() || "");
	var currentLabel = extractTrainerNameFromSet(currentSet);
	var keepCurrent = partners.indexOf(currentLabel) !== -1;
	setTimeout(function () {
		selectPartner(keepCurrent ? currentLabel : partners[0], !keepCurrent);
	}, 0);
}

$(document).on("change", ".partner-select", function () {
	selectPartner($(this).val(), true);
});

$(document).on("click", ".partner-pok", function () {
	setSlotSet("p3", $(this).attr("data-id"));
});

function topPokemonIcon(fullname, node) {
	var mon = { name: fullname.split(" (")[0] };
	setPokemonSprite(node, mon.name);
}

$(document).on('click', '.right-side', function () {
	var set = $(this).attr('data-id');
	var slotId = normalizeEnemySlot($(this).attr("data-target-slot"));
	setSlotSet(slotId, set);
});

$(document).on('click', '.left-side', function (ev) {
	var set = $(this).attr('data-id');
	var slotId = $(this).attr("data-target-slot") || "p1";
	// Doubles: the shared box loads into the selected ally slot (Shift+click = the other one)
	if (isSharedAllyBoxActive() && $(this).closest('.ally-list-region[data-target-slot="p1"]').length) {
		slotId = ALLY_BOX_TARGET;
		if (ev.shiftKey) slotId = slotId === "p1" ? "p3" : "p1";
	}
	if (slotId !== "p1" && slotId !== "p3") {
		slotId = "p1";
	}
	setSlotSet(slotId, set);
});


//select first mon of the box when loading
function selectFirstMon() {
	var p1Mon = document.querySelector('.trainer-pok.left-side[data-target-slot="p1"]');
	if (!p1Mon) {
		return;
	}
	setSlotSet("p1", p1Mon.getAttribute("data-id"));
	if (document.getElementById("p3")) {
		var p3Mon = document.querySelector('.trainer-pok.left-side[data-target-slot="p3"]') || p1Mon;
		if (p3Mon) {
			setSlotSet("p3", p3Mon.getAttribute("data-id"));
		}
	}
}

function selectTrainer(value, slotId) {
	slotId = normalizeEnemySlot(slotId);
	localStorage.setItem("lasttimetrainer:" + slotId, value);
	var bestSet = getBestSetForTrainerIndex(value);
	if (bestSet) {
		setOpposingSet(bestSet, slotId);
	}
}

function nextTrainer(slotId) {
	slotId = normalizeEnemySlot(slotId);
	var currentIndex = getCurrentTrainerIndex(slotId);
	var trainerIndices = getTrainerIndices();
	for (var i = 0; i < trainerIndices.length; i++) {
		if (currentIndex === null || trainerIndices[i] > currentIndex) {
			selectTrainer(trainerIndices[i], slotId)
			return
		}
	}
}

function previousTrainer(slotId) {
	slotId = normalizeEnemySlot(slotId);
	var currentIndex = getCurrentTrainerIndex(slotId);
	var trainerIndices = getTrainerIndices();
	for (var i = trainerIndices.length - 1; i >= 0; i--) {
		if (currentIndex !== null && trainerIndices[i] < currentIndex) {
			selectTrainer(trainerIndices[i], slotId)
			return
		}
	}
}

function resetTrainer() {
	if (confirm(`Are you sure you want to reset? This will clear all imported sets and change your current trainer back to the first trainer. This cannot be undone.`)){
		// Indici in ordine di progressione (splits.txt): il primo e' il primo fight del gioco.
		var firstTrainer = getTrainerIndices()[0] || 1;
		selectTrainer(firstTrainer, "p2");
		if (document.getElementById("p4")) {
			selectTrainer(firstTrainer, "p4");
		}
		localStorage.removeItem("customsets");
		$(allPokemon("#importedSetsOptions")).hide();
		loadDefaultLists();
		for (let zone of document.getElementsByClassName("dropzone")){
			zone.innerHTML="";
		}
	}
	
}


function HideShowCCSettings(){
	$('#show-cc')[0].toggleAttribute("hidden");
	$('#hide-cc')[0].toggleAttribute("hidden");
	$('#refr-cc')[0].toggleAttribute("hidden");
	$('#info-cc')[0].toggleAttribute("hidden");
	$('#cc-sets')[0].toggleAttribute("hidden");
}

function colorCodeUpdate(){
	var speCheck = document.getElementById("cc-spe-border").checked;
	var ohkoCheck = document.getElementById("cc-ohko-color").checked;
	if (!speCheck && !ohkoCheck){
		return
	}
	var pMons = document.getElementsByClassName("trainer-pok left-side");
	// i calc here to alleviate some calculation
	var calcPair = getActiveCalcPairIds();
	var p2info = $("#" + calcPair.defenderId);
	var p2 = createPokemon(p2info);
	for (let i = 0; i < pMons.length; i++) {
		let set = pMons[i].getAttribute("data-id");
		let idColor = calculationsColors(set, p2);
		if (speCheck && ohkoCheck){
			pMons[i].className = `trainer-pok left-side mon-speed-${idColor.speed} mon-dmg-${idColor.code}`;
		}
		else if (speCheck){
			pMons[i].className = `trainer-pok left-side mon-speed-${idColor.speed}`;
		}
		else if (ohkoCheck){
			pMons[i].className = `trainer-pok left-side mon-dmg-${idColor.code}`;
		}
		
		
	}
}
function showColorCodes(){
	colorCodeUpdate();
	HideShowCCSettings();
}

function refreshColorCode(){
	colorCodeUpdate();
}

function hideColorCodes(){
	var pMons = document.getElementsByClassName("trainer-pok left-side");
	for (let i = 0; i < pMons.length; i++) {
		pMons[i].className = "trainer-pok left-side";
	}
	document.getElementById("cc-auto-refr").checked = false;
	HideShowCCSettings();
}

function toggleInfoColorCode(){
	document.getElementById("info-cc-field").toggleAttribute("hidden");
}

function TrashPokemon() {
	var maybeMultiple = document.getElementById("trash-box").getElementsByClassName("trainer-pok");
	if (maybeMultiple.length == 0){
		return; //nothing to delete
	}
	var numberPKM = maybeMultiple.length > 1 ? `${maybeMultiple.length} Pokemon(s)` : "this Pokemon"; 
	var yes = confirm(`do you really want to remove ${numberPKM}?`);
	if (!yes) {
		return;
	}
	var customSets = JSON.parse(localStorage.customsets);
	var length= maybeMultiple.length;
	for( let i = 0; i<length; i++){
		var pokeTrashed = maybeMultiple[i];
		var name = pokeTrashed.getAttribute("data-id").split(" (")[0];
		delete customSets[name];
	}
	document.getElementById("trash-box").innerHTML="";
	localStorage.setItem("customsets", JSON.stringify(customSets));
	$('#box-poke-list')[0].click();
	//switch to the next pokemon automatically
	
}
function RemoveAllPokemon() {
	document.getEle
}
function allowDrop(ev) {
	ev.preventDefault();
}

var pokeDragged = null;
function dragstart_handler(ev) {
	pokeDragged = ev.target;
}

function drop(ev) {
	ev.preventDefault();
	if (ev.target.classList.contains("dropzone")) {
		pokeDragged.parentNode.removeChild(pokeDragged);
		ev.target.appendChild(pokeDragged);	
	}
	// if it's a pokemon
	else if(ev.target.classList.contains("left-side")) {
		//And if a sibling switch them
		if(ev.target.parentNode == pokeDragged.parentNode){
			let prev1 = ev.target.previousSibling || ev.target;
			let prev2 = pokeDragged.previousSibling || pokeDragged;

			prev1.after(pokeDragged);
			prev2.after(ev.target);
		}
		//if not just append to the box it belongs
		else{
			let prev1 = ev.target.previousSibling || ev.target;
			prev1.after(pokeDragged);
		}
	}
	ev.target.classList.remove('over');
}

function handleDragEnter(ev) {
	ev.target.classList.add('over');
}

function handleDragLeave(ev) {
	ev.target.classList.remove('over');
}

function SpeedBorderSetsChange(ev){
	var monImgs = document.getElementsByClassName("left-side");
	if (ev.target.checked){
		for (let monImg of monImgs){
			monImg.classList.remove("mon-speed-none")
		}
	}else{
		for (let monImg of monImgs){
			monImg.classList.add("mon-speed-none")
		}
	}
}

function ColorCodeSetsChange(ev){
	var monImgs = document.getElementsByClassName("left-side");
	if (ev.target.checked){
		for (let monImg of monImgs){
			monImg.classList.remove("mon-dmg-none")
		}
	}else{
		for (let monImg of monImgs){
			monImg.classList.add("mon-dmg-none")
		}
	}
}
function setupSideCollapsers(){
	var applyF = (btns) => {
		for (var i = 0; i < btns.length; i++) {
			let btn = btns[i];
			btn.cum = btn.offsetHeight;
			btn.sisterEl = document.getElementsByClassName(btn.getAttribute("data-set"))[0];
			btn.prevEl = btns[i-1] || null;
			if (btn.prevEl){
				btn.cum += btn.prevEl.cum
			}else{
				btn.cum = 0;
			}
			btn.nextEl = btns[i+1] || null;
			btn.onclick = sideCollapsersCorrection
		}
	}
	var leftBtns = document.getElementsByClassName("l-side-button");
	var rigtBtns = document.getElementsByClassName("r-side-button");
	applyF(leftBtns);
	applyF(rigtBtns);
	/*
		readjust the left buttons
		Because i couldn't find a proper way to do it with css
	*/
	for(let btn of leftBtns){
		btn.style.left = "-" + btn.offsetWidth + "px";
	}
	leftBtns[0].onclick();
	rigtBtns[0].onclick();
}
function sideCollapsersCorrection(ev){
	if (ev){
		var arrow = ev.target.children[0] || ev.target.parentNode.children[0];
		collapseArrow(arrow);
	}
	var node = this;
	if (node.tagName != "BUTTON"){
		node = this.target.parentNode;
	}
	var prev = node.prevEl;
	var offset = node.sisterEl.offsetTop;
	var relativeHeight = node.parentNode.offsetTop;
	if(prev){
		//since the position is absolute, this will prevent from eating fellows.
		var prevLowPos = prev.offsetTop + prev.offsetHeight; - relativeHeight ;
		if(offset==0){// collapsed
			offset = prevLowPos;
		}else{// standing
			offset = offset - relativeHeight;
			if (offset < prevLowPos){
				offset = prevLowPos;
			}
		}
	}else{
		if(offset==0){// collapsed
			offset = node.offsetTop;
		}else{// standing
			offset = offset - relativeHeight;
		}
	}
	node.style.top = offset + "px"
	//propagate to next buttons
	if(node.nextEl){
		node.nextEl.onclick()
	}
}
function collapseArrow(arrow){
	var arrBtn = arrow.parentNode;
	var target = arrBtn.getAttribute("data-set");
	for (let div of document.getElementsByClassName(target)){
		div.toggleAttribute("hidden");
	}
	if (arrBtn.classList.contains("l-side-button")){
		if (arrow.classList.contains("arrowdown")){
			arrow.classList.remove("arrowdown");
			arrow.classList.add("arrowright");
		}else{
			arrow.classList.remove("arrowright");
			arrow.classList.add("arrowdown");
		}
	}
	else if (arrBtn.classList.contains("r-side-button")){
		if (arrow.classList.contains("arrowdown")){
			arrow.classList.remove("arrowdown");
			arrow.classList.add("arrowleft");
		}else{
			arrow.classList.remove("arrowleft");
			arrow.classList.add("arrowdown");
		}
	}
}

/* although those two function could be factorised in one, i may think about more in depth 
functionality laters that may involve two separate functions, i will remove this comment if i do*/
function switchIconSingle(){
	document.getElementById("monDouble").toggleAttribute("hidden")
}

function switchIconDouble(){
	document.getElementById("monDouble").toggleAttribute("hidden")
}

$(document).ready(function () {
	var params = new URLSearchParams(window.location.search);
	var g = GENERATION[params.get('gen')] || 9;
	$("#gen" + g).prop("checked", true);
	$("#gen" + g).change();
	$("#percentage").prop("checked", true);
	$("#percentage").change();
	$("#singles-format").prop("checked", true);
	$("#singles-format").change();
	loadDefaultLists();
	$(".move-selector").select2({
		dropdownAutoWidth: true,
		matcher: function (term, text) {
			// 2nd condition is for Hidden Power
			return text.toUpperCase().indexOf(term.toUpperCase()) === 0 || text.toUpperCase().indexOf(" " + term.toUpperCase()) >= 0;
		}
	});
	$(".set-selector").val(getFirstValidSetOption().id);
	$(".set-selector").change();
	$(".terrain-trigger").bind("change keyup", getTerrainEffects);
	$(document).on("click", ".trainer-nav-btn", function () {
		var action = $(this).attr("data-trainer-nav");
		var slotId = normalizeEnemySlot($(this).attr("data-target-slot"));
		if (action === "previous") {
			previousTrainer(slotId);
		} else if (action === "next") {
			nextTrainer(slotId);
		} else if (action === "reset") {
			resetTrainer();
		}
	});
	$('#show-cc').click(showColorCodes);
	$('#hide-cc').click(hideColorCodes);
	$('#refr-cc').click(refreshColorCode);
	$('#info-cc').click(toggleInfoColorCode);
	$('#trash-pok').click(TrashPokemon);
	$('#cc-spe-border').change(SpeedBorderSetsChange);
	$('#cc-ohko-color').change(ColorCodeSetsChange);
	$('#cc-spe-border')[0].checked=true;
	$('#cc-ohko-color')[0].checked=true;
	$('#singles-format').click(switchIconDouble);
	$('#doubles-format').click(switchIconSingle);
	$('.doubles-matchup-btn').click(function () {
		var attacker = $(this).attr("data-attacker-slot");
		var defender = $(this).attr("data-defender-slot");
		setActiveCalcPair(attacker, defender, false);
	});
	updateDoublesControlState();
	for (let dropzone of document.getElementsByClassName("dropzone")){
		dropzone.ondragenter=handleDragEnter;
		dropzone.ondragleave=handleDragLeave;
		dropzone.ondrop=drop;
		dropzone.ondragover=allowDrop;
	}
	//select last trainer
	let lastP2 = localStorage.getItem("lasttimetrainer:p2");
	if (!lastP2) {
		lastP2 = localStorage.getItem("lasttimetrainer");
	}
	if (lastP2) {
		selectTrainer(parseInt(lastP2, 10), "p2");
	}
	if (document.getElementById("p4")) {
		let lastP4 = localStorage.getItem("lasttimetrainer:p4");
		if (lastP4) {
			selectTrainer(parseInt(lastP4, 10), "p4");
		}
	}
	// Rimandato dopo TUTTI gli handler di ready: moveset_import.js chiama
	// loadDefaultLists()/selectFirstMon() nel suo ready, che reinizializza i
	// selettori e cancellerebbe l'allenatore scelto dal link dello sheet.
	setTimeout(function () {
		autoFieldReady = true;
		var linked = applyCalculatorDeepLinkParams(params);
		// Aperto da "Open Calculator": meteo/campo solo dei Pokemon caricati dal link.
		if (linked.p2) {
			autosetWeather($("#p2 .ability").val(), 1);
			autosetTerrain($("#p2 .ability").val(), 1);
		}
		if (linked.p4) {
			autosetWeather($("#p4 .ability").val(), 1);
			// same side as P2: a P4 without a terrain ability must not clear P2's terrain
			var p2Terrain = $("input:checkbox[name='terrain']:checked").val();
			autosetTerrain($("#p4 .ability").val(), 1);
			if (p2Terrain && !lastAutoTerrain[1]) {
				$("input:checkbox[name='terrain']:checked").prop("checked", false);
				$("input:checkbox[name='terrain'][value='" + p2Terrain + "']").prop("checked", true);
				lastAutoTerrain[1] = p2Terrain;
			}
		}
		if (linked.p1) {
			autosetWeather($("#p1 .ability").val(), 0);
			autosetTerrain($("#p1 .ability").val(), 0);
		}
		if ((linked.p1 || linked.p2) && typeof performCalculations === "function") {
			performCalculations();
		}
	}, 0);
});

/* Click-to-copy function */
$("#mainResult").click(function () {
	navigator.clipboard.writeText($("#mainResult").text()).then(function () {
		document.getElementById('tooltipText').style.visibility = 'visible';
		setTimeout(function () {
			document.getElementById('tooltipText').style.visibility = 'hidden';
		}, 2000);
	});
});
