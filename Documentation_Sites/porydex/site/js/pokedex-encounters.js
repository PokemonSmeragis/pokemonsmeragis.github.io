/* Porydex Encounters panels (Lucid-style, file:// friendly)
 * Provides:
 *  - PokedexEncountersMainPanel (list of locations + encounter table)
 *  - PokedexEncountersPanel     (detail panel; reused by router for /encounters/:location)
 *
 * Assumes globals exist: Panels, _, Dex, toID, BattleLocationdex, BattlePokedex, BattleSearch, BattleLocationIdMap (we build it), etc.
 */

var DASH_RE = /[\u2010-\u2015\u2212\uFE58\uFE63\uFF0D]/g;

function __porydexDumpOrdering(tag, items, groups) {
    try {
        var orderList = (window.PorydexLocationOrder || []);
        var orderIndex = Object.create(null);

        function porydexNormOrderKey(s) {
            return String(s || '')
                .toLowerCase()
                .replace(DASH_RE, '-')
                .replace(/[.]/g, '')
                .replace(/[^a-z0-9]+/g, ' ')
                .trim()
                .replace(/\s+/g, ' ');
        }

        function porydexOrderKey(name) {
            var n = String(name || '').trim();

            // Keep individual Routes as singles
            if (/^Route\s+\d+/i.test(n)) return n.replace(/\s+/g, ' ');

            // Group all underwater-route entries under the base label used in location-order.js
            if (/^Underwater\s*[-\u2012\u2013\u2014\u2212]\s*Route\s+\d+/i.test(n)) return 'Underwater - Route';

            // Dash-sub-areas: order by base
            var parts = n.split(/\s*[-\u2012\u2013\u2014\u2212]\s*/);
            if (parts.length > 1 && parts[0]) return parts[0].trim();

            // Numbered variants: order by base
            var m = n.match(/^(.+?)\s+\d+$/);
            if (m) {
                var base = m[1].trim();
                if (/^Route$/i.test(base)) return n.replace(/\s+/g, ' ');
                return base;
            }

            return n;
        }

        // Build orderIndex locally
        for (var oi = 0; oi < orderList.length; oi++) {
            var kk = porydexNormOrderKey(porydexOrderKey(orderList[oi]));
            // first wins (keep canonical order)
            if (!(kk in orderIndex)) orderIndex[kk] = oi;
        }

        function rank(name) {
            var k = porydexNormOrderKey(porydexOrderKey(name));
            return (k in orderIndex) ? orderIndex[k] : 1e15;
        }

        console.group("PORYDEX ORDER DUMP:", tag);
        console.log("PorydexLocationOrder length =", orderList.length);
        console.log("items length =", items ? items.length : null, "groups length =", groups ? groups.length : null);

        // 1) Check items inversions
        if (items && items.length) {
            var inv = [];
            for (var i = 1; i < items.length; i++) {
                var a = items[i - 1], b = items[i];
                var ra = rank(a.name), rb = rank(b.name);
                if (rb < ra) {
                    inv.push({ i: i, prev: a.name, prevRank: ra, curr: b.name, currRank: rb });
                    if (inv.length >= 10) break;
                }
            }
            console.log("First rank inversions in items (should be empty):", inv);
            console.log("items [0..80] name->rank:", items.slice(0, 81).map(function (x) { return [x.name, rank(x.name)]; }));
        }

        // 2) Check groups inversions (flat)
        if (groups && groups.length) {
            var flat = [];
            for (var g = 0; g < groups.length; g++) {
                var gr = groups[g];
                if (gr.type === "single") flat.push({ kind: "SINGLE", label: gr.item.name, rank: rank(gr.item.name) });
                else flat.push({ kind: "GROUP", label: gr.base, rank: rank(gr.base), kids: gr.children.length });
            }

            var invg = [];
            for (var j = 1; j < flat.length; j++) {
                if (flat[j].rank < flat[j - 1].rank) {
                    invg.push({ j: j, prev: flat[j - 1], curr: flat[j] });
                    if (invg.length >= 10) break;
                }
            }
            console.log("First rank inversions in groups flat (should be empty):", invg);
            console.log("groups flat [0..80]:", flat.slice(0, 81));

            ["Granite Cave", "Meteor Falls", "Abandoned Ship"].forEach(function (t) {
                var pos = flat.findIndex(function (x) { return x.label === t; });
                console.log("flat index of", t, "=", pos, "rank", rank(t));
            });
        }

        // 3) DOM snapshot
        var dom = Array.prototype.slice
            .call(document.querySelectorAll(".enc-list-ul .enc-loc-summary, .enc-list-ul .enc-loc-link"), 0, 90)
            .map(function (x) { return x.textContent.trim(); });

        console.log("DOM first 90 (label->rank):", dom.map(function (t) { return [t, rank(t)]; }));

        console.groupEnd();
    } catch (e) {
        console.error("PORYDEX ORDER DUMP failed:", e);
    }
}



// Map from toID(location display name) -> key in BattleLocationdex
var BattleLocationIdMap = {};
if (typeof BattleLocationdex !== 'undefined') {
    for (var locKey in BattleLocationdex) {
        if (!BattleLocationdex.hasOwnProperty(locKey)) continue;
        if (locKey === 'rates') continue;
        var loc = BattleLocationdex[locKey] || {};
        var name = loc.name || locKey;
        var nameId = toID(name);
        if (!nameId) continue;
        // first wins; avoids weird duplicates
        if (!(nameId in BattleLocationIdMap)) BattleLocationIdMap[nameId] = locKey;
    }
}

function cleanLocationName(name) {
    name = String(name || '');
    // Drop time-of-day suffixes
    name = name.replace(/\s*-\s*(Morning|Day|Night|Evening|Dawn|Dusk)\s*$/i, '');
    // Strip the "Unused Ruby Sapphire Map X" noise
    name = name.replace(/\s*-\s*Unused\s+Ruby\s+Sapphire\s+Map\s*\d+\s*/ig, '');
    // Common cosmetic trims
    name = name.replace(/\s*-\s*Corridors?\b/ig, ''); // "Hidden Floor Corridors" -> "Hidden Floor"
    name = name.replace(/\s+/g, ' ').trim();
    // Normalize title casing lightly (keep existing case if already good)
    // Keep exact wording but fix "Of" casing often seen in generated names
    name = name.replace(/\bOf\b/g, 'of');
    return name;
}

// Hide the trailing " 0" (map index) when it is the only map for that base location.
// Example: "Littleroot Town 0" -> "Littleroot Town".
function stripTrailingZeroIfSingle(cleanName, baseCounts) {
    var m = String(cleanName || '').match(/^(.*)\s0$/);
    if (!m) return cleanName;
    var base = (m[1] || '').trim();
    if (!base) return cleanName;
    // Only strip when this base appears exactly once.
    if (baseCounts && baseCounts[base] === 1) return base;
    return cleanName;
}


// -----------------------------
// Static / gift / egg / starter / overworld encounters (from js/static-encounters.js)
// -----------------------------
// Entries carry { location, area, kind, level, note }. They are attached to the location list
// entry with the same display name (sub-area first, then region section). Places that have no
// wild-encounter table (e.g. Mauville City) get a synthetic BattleLocationdex entry.
var PORYDEX_STATIC_KIND_ORDER = ['Starter', 'Gift', 'Fossil', 'Egg', 'Overworld', 'Static', 'Event'];
var PORYDEX_STATIC_KIND_LABEL = {
    Starter: 'Starter Pokémon',
    Gift: 'Gift Pokémon',
    Fossil: 'Fossil Pokémon',
    Egg: 'Gift Eggs',
    Overworld: 'Overworld Pokémon',
    Static: 'Static Encounters',
    Event: 'Event Encounters'
};
var PorydexStaticByPlace = null; // placeId -> [entry]

// Normalized id used to compare location names ("Rustboro City 0" == "Rustboro City",
// "Seaspray - Cave - B1F0" == "Seaspray Cave B1F"). Only strips a trailing 0 after a non-digit,
// so "Route 110" is untouched.
function porydexPlaceId(name) {
    return toID(cleanLocationName(name)).replace(/(\D)0$/, '$1');
}
function porydexLooseId(name) {
    return porydexPlaceId(name).replace(/s/g, '');
}
function porydexPlaceBase(name) {
    var n = String(name || '').replace(DASH_RE, '-').replace(/\s+/g, ' ').trim();
    var parts = n.split(/\s*-\s*/);
    if (parts.length > 1 && parts[0]) return parts[0].trim();
    var m = n.match(/^(.+?)\s+\d+$/);
    if (m && m[1] && !/^Route$/i.test(m[1])) return m[1].trim();
    return n;
}

function porydexLocationBaseCounts() {
    var baseCounts = Object.create(null);
    if (typeof BattleLocationdex === 'undefined') return baseCounts;
    for (var k in BattleLocationdex) {
        if (!BattleLocationdex.hasOwnProperty(k) || k === 'rates') continue;
        var clean = cleanLocationName((BattleLocationdex[k] || {}).name || k);
        if (/unused/i.test(clean)) continue;
        var m = String(clean).match(/^(.*)\s(\d+)$/);
        if (m && m[1]) baseCounts[m[1].trim()] = (baseCounts[m[1].trim()] || 0) + 1;
    }
    return baseCounts;
}

function porydexLocationDisplayName(key, baseCounts) {
    var loc = (typeof BattleLocationdex !== 'undefined' && BattleLocationdex[key]) || {};
    return stripTrailingZeroIfSingle(cleanLocationName(loc.name || key), baseCounts || porydexLocationBaseCounts());
}

function ensurePorydexStaticLocations() {
    if (PorydexStaticByPlace) return PorydexStaticByPlace;
    PorydexStaticByPlace = Object.create(null);
    var raw = window.BattleStaticEncounters || window.PorydexStaticEncounters;
    if (!raw || typeof BattleLocationdex === 'undefined') return PorydexStaticByPlace;

    // Existing (wild) location display names
    var baseCounts = porydexLocationBaseCounts();
    var exact = Object.create(null);
    var loose = Object.create(null);
    var bases = Object.create(null);
    for (var k in BattleLocationdex) {
        if (!BattleLocationdex.hasOwnProperty(k) || k === 'rates') continue;
        var disp = porydexLocationDisplayName(k, baseCounts);
        if (/unused/i.test(disp)) continue;
        var pid = porydexPlaceId(disp);
        if (!pid) continue;
        exact[pid] = true;
        var lid = porydexLooseId(disp);
        if (!(lid in loose)) loose[lid] = pid;
        bases[porydexPlaceId(porydexPlaceBase(disp))] = true;
    }

    function resolvePlace(location, area) {
        var aid = area ? porydexPlaceId(area) : '';
        var lid = porydexPlaceId(location);
        if (aid && exact[aid]) return aid;
        if (aid && loose[porydexLooseId(area)]) return loose[porydexLooseId(area)];
        if (lid && exact[lid]) return lid;
        if (lid && loose[porydexLooseId(location)]) return loose[porydexLooseId(location)];

        // No wild table here: add a synthetic location. If the region already has sub-areas in
        // the list (e.g. "Sky Pillar - 1F"), use the specific sub-area so it nests in that group.
        var name = (area && bases[lid]) ? area : location;
        var pid = porydexPlaceId(name);
        if (!pid) return '';
        if (!exact[pid]) {
            var key = 'porydexstatic' + pid;
            BattleLocationdex[key] = { name: name, staticOnly: true };
            if (!(toID(name) in BattleLocationIdMap)) BattleLocationIdMap[toID(name)] = key;
            exact[pid] = true;
            loose[porydexLooseId(name)] = pid;
        }
        return pid;
    }

    function add(speciesId, e) {
        if (!e || typeof e !== 'object' || !e.location) return; // not tied to a real map
        var place = resolvePlace(e.location, e.area || '');
        if (!place) return;
        var list = PorydexStaticByPlace[place] || (PorydexStaticByPlace[place] = []);
        list.push({
            species: toID(speciesId || e.species || ''),
            kind: e.kind || e.rate || 'Static',
            level: Number(e.level) || 0,
            location: e.location,
            area: e.area || '',
            note: e.note || '',
            group: e.group || ''
        });
    }

    if (Array.isArray(raw)) {
        for (var i = 0; i < raw.length; i++) add(raw[i] && (raw[i].species || raw[i].speciesId), raw[i]);
    } else {
        for (var sid in raw) {
            if (!raw.hasOwnProperty(sid)) continue;
            var val = raw[sid];
            var arr = Array.isArray(val) ? val : (val && Array.isArray(val.encounters) ? val.encounters : [val]);
            for (var j = 0; j < arr.length; j++) add(sid, arr[j]);
        }
    }
    return PorydexStaticByPlace;
}

// Sub-area shown next to a static entry, relative to the page title
// ("Rustboro City - Pokemon School" on "Rustboro City" -> "Pokemon School").
function porydexStaticWhere(entry, title) {
    var area = String(entry.area || '');
    if (!area) return '';
    var tid = porydexPlaceId(title);
    if (porydexPlaceId(area) === tid || porydexLooseId(area) === porydexLooseId(title)) return '';
    var parts = area.split(/\s+-\s+/);
    for (var i = parts.length - 1; i >= 1; i--) {
        var head = porydexPlaceId(parts.slice(0, i).join(' - '));
        if (head === tid || head === porydexPlaceId(entry.location)) return parts.slice(i).join(' - ');
    }
    return area;
}

// Ungrouped entries first, then "Badge N" groups by number
function porydexStaticGroupRank(group) {
    if (!group) return -1;
    var m = /(\d+)/.exec(group);
    return m ? Number(m[1]) : 1000;
}

function buildStaticEncounterRows(locationKey) {
    var byPlace = ensurePorydexStaticLocations();
    var title = porydexLocationDisplayName(locationKey);
    var entries = byPlace[porydexPlaceId(title)];
    if (!entries || !entries.length) return [];

    var byKind = Object.create(null);
    var seen = Object.create(null);
    for (var i = 0; i < entries.length; i++) {
        var e = entries[i];
        var where = porydexStaticWhere(e, title);
        var dk = [e.kind, e.species, e.level, where, e.note, e.group].join('|');
        if (seen[dk]) continue;
        seen[dk] = true;
        (byKind[e.kind] || (byKind[e.kind] = [])).push({ kind: 'static', species: e.species, level: e.level, where: where, note: e.note, group: e.group });
    }

    var kinds = PORYDEX_STATIC_KIND_ORDER.slice();
    for (var kk in byKind) if (kinds.indexOf(kk) < 0) kinds.push(kk);

    var rows = [];
    for (var ki = 0; ki < kinds.length; ki++) {
        var list = byKind[kinds[ki]];
        if (!list) continue;
        list.sort(function (a, b) {
            // Badge tiers (e.g. Game Corner eggs) get their own section, in badge order
            if (a.group !== b.group) return porydexStaticGroupRank(a.group) - porydexStaticGroupRank(b.group) || (a.group < b.group ? -1 : 1);
            if (a.where !== b.where) return a.where < b.where ? -1 : 1;
            if (a.note !== b.note) return a.note < b.note ? -1 : 1;
            return a.species < b.species ? -1 : (a.species > b.species ? 1 : 0);
        });
        var label = PORYDEX_STATIC_KIND_LABEL[kinds[ki]] || kinds[ki];
        var lastGroup = null;
        for (var li = 0; li < list.length; li++) {
            if (list[li].group !== lastGroup) {
                lastGroup = list[li].group;
                rows.push({ kind: 'section', label: lastGroup ? label + ' - ' + lastGroup : label, isStatic: true });
            }
            rows.push(list[li]);
        }
    }
    return rows;
}

// Internal links must work on file:// (no pushState). Hash links are safe everywhere.
function dexLink(path) {
    if (!path) return '#';
    if (path.charAt(0) === '/') path = path.slice(1);
    return '#' + path;
}

function getLocationKeyFromIdOrName(locationIdOrName) {
    ensurePorydexStaticLocations();
    var id = toID(locationIdOrName || '');
    if (!id) return null;
    if (typeof BattleLocationdex !== 'undefined' && BattleLocationdex[id]) return id; // already a key
    if (BattleLocationIdMap[id]) return BattleLocationIdMap[id];
    // fallback: try direct match on cleaned names
    if (typeof BattleLocationdex !== 'undefined') {
        for (var k in BattleLocationdex) {
            if (!BattleLocationdex.hasOwnProperty(k) || k === 'rates') continue;
            var loc = BattleLocationdex[k] || {};
            var nm = loc.name || k;
            if (toID(cleanLocationName(nm)) === id) return k;
        }
    }
    return null;
}

function escape(s) { return Dex && Dex.escapeHTML ? Dex.escapeHTML(String(s || '')) : _.escape(String(s || '')); }

function pokemonIconHTML(speciesId) {
    try {
        if (Dex && Dex.getPokemonIcon) {
            var sp = Dex.species && Dex.species.get ? Dex.species.get(speciesId) : null;
            var out = Dex.getPokemonIcon(sp || speciesId);

            // Some builds return a full <span ...>...</span>, others return only a CSS string like
            // "background:transparent url(...) ...". If it's CSS-only, wrap it.
            if (typeof out === 'string') {
                var s = out.trim();
                if (s && s.indexOf('<') === -1 && s.indexOf('background') !== -1) {
                    // Ensure it ends with a semicolon for CSS safety
                    if (s.slice(-1) !== ';') s += ';';
                    return '<span class="picon" style="' + escape(s) + '"></span>';
                }
            }
            return out || '';
        }
    } catch (e) {}
    return '';
}


function formatLevelRange(minLvl, maxLvl) {
    if (!minLvl && !maxLvl) return '';
    if (!maxLvl || minLvl === maxLvl) return 'L' + minLvl;
    return 'L' + minLvl + '–' + maxLvl;
}

function buildEncounterRows(locationKey) {
    var loc = BattleLocationdex && BattleLocationdex[locationKey];
    if (!loc) return [];

    var rows = [];
    function pushSection(label) { rows.push({ kind: 'section', label: label }); }
    function pushMon(rate, minLvl, maxLvl, species, extra) {
        var row = { kind: 'mon', rate: rate, min: minLvl, max: maxLvl, species: species };
        if (extra) { row.dupe = extra.dupe; row.baseRate = extra.baseRate; }
        rows.push(row);
    }

    // --- helper: normalize containers that can be arrays or {encs:[...]} ---
    function normalizeEncArray(encContainer) {
        if (!encContainer) return null;
        if (Array.isArray(encContainer)) return encContainer;
        if (typeof encContainer === 'object' && Array.isArray(encContainer.encs)) return encContainer.encs;
        return null;
    }

    // --- fallback rates by table size (when not provided) ---
    function defaultRatesForLen(n) {
        // Standard encounter slot weights often used by projects
        if (n === 12) return [20, 20, 10, 10, 10, 10, 5, 5, 4, 4, 1, 1];
        if (n === 10) return [60, 20, 10, 5, 5, 0, 0, 0, 0, 0]; // rarely used; safe-ish
        if (n === 5)  return [60, 30, 5, 4, 1];
        if (n === 3)  return [60, 30, 10];
        return null;
    }

    function normalizeRateArrayForDisplay(arr) {
        if (!Array.isArray(arr) || !arr.length) return arr;

        var numeric = [];
        var hasNumeric = false;
        var total = 0;
        for (var i = 0; i < arr.length; i++) {
            var n = Number(arr[i]);
            if (!isFinite(n) || n < 0) {
                numeric.push(arr[i]);
                continue;
            }
            hasNumeric = true;
            numeric.push(n);
            total += n;
        }

        if (!hasNumeric || total <= 0 || Math.abs(total - 100) < 0.0001) return numeric;
        return numeric.map(function (n) {
            if (!isFinite(Number(n)) || Number(n) < 0) return n;
            return (Number(n) * 100) / total;
        });
    }

    // --- format rate as "NN%" ---
    function formatRate(v) {
        if (v == null || v === '') return '';
        // if already contains %, keep it
        if (typeof v === 'string' && v.indexOf('%') >= 0) return v;
        var n = Number(v);
        if (!isFinite(n)) return String(v) + '%';
        var rounded = Math.round(n * 10) / 10;
        return (Math.abs(rounded - Math.round(rounded)) < 0.0001 ? String(Math.round(rounded)) : rounded.toFixed(1)) + '%';
    }

    function parseRateNumber(v) {
        if (v == null || v === '') return null;
        if (typeof v === 'string') {
            var cleaned = v.replace('%', '').trim();
            if (!cleaned) return null;
            var parsedString = Number(cleaned);
            return isFinite(parsedString) ? parsedString : null;
        }
        var parsed = Number(v);
        return isFinite(parsed) ? parsed : null;
    }

    function sortEncounterEntries(entries) {
        entries.sort(function (a, b) {
            var ar = a.hasRate ? Number(a.rate) : NaN;
            var br = b.hasRate ? Number(b.rate) : NaN;
            var aNum = isFinite(ar);
            var bNum = isFinite(br);
            if (aNum && bNum && br !== ar) return br - ar;
            if (aNum && !bNum) return -1;
            if (!aNum && bNum) return 1;
            return String(a.species || '').localeCompare(String(b.species || ''));
        });
    }

    // --- select rates array for a section label ---
    function getRateArrayFor(label, encLen) {
        var ratesRoot = (BattleLocationdex && BattleLocationdex.rates) || (loc && loc.rates) || {};
        var arr = null;

        if (label === 'Land') {
            arr = ratesRoot.land || null;
        } else if (label === 'Surfing') {
            arr = ratesRoot.surf || null;
        } else if (label === 'Rock Smash') {
            // support both names
            arr = ratesRoot.rockSmash || ratesRoot.rocksmash || ratesRoot.rock || null;
        } else if (label === 'Old Rod') {
            // RHH 1.12 often uses rates.fish.old
            if (ratesRoot.oldRod) arr = ratesRoot.oldRod;
            else if (ratesRoot.fish && ratesRoot.fish.old) arr = ratesRoot.fish.old;
            else arr = null;
        }

        // If found but doesn't match length, ignore and fallback
        if (arr && encLen && arr.length !== encLen) arr = null;

        if (!arr) arr = defaultRatesForLen(encLen);
        arr = normalizeRateArrayForDisplay(arr);
        return arr;
    }

    // --- helper: add a section from a container ---
    function addFromArray(label, encContainer) {
        var encArr = normalizeEncArray(encContainer);
        if (!encArr || !encArr.length) return;

        var rateArr = getRateArrayFor(label, encArr.length);
        var order = [];
        var bySpecies = Object.create(null);

        for (var i = 0; i < encArr.length; i++) {
            var enc = encArr[i] || {};
            var sid = toID(enc.species || '');
            if (!sid) continue;

            if (!bySpecies[sid]) {
                bySpecies[sid] = {
                    species: enc.species,
                    rate: 0,
                    hasRate: false,
                    min: null,
                    max: null,
                };
                order.push(sid);
            }
            var aggregate = bySpecies[sid];

            var rawRate = '';
            if (rateArr && rateArr[i] != null && rateArr[i] !== 0) {
                rawRate = rateArr[i];
            } else if (enc.rate != null) {
                rawRate = enc.rate;
            }
            var numericRate = parseRateNumber(rawRate);
            if (numericRate != null) {
                aggregate.rate += numericRate;
                aggregate.hasRate = true;
            }

            var minLvl = enc.minLvl || enc.min || enc.level || enc.minLevel;
            var maxLvl = enc.maxLvl || enc.max || enc.maxLevel;
            if (minLvl != null && (aggregate.min == null || Number(minLvl) < Number(aggregate.min))) aggregate.min = minLvl;
            if (maxLvl != null && (aggregate.max == null || Number(maxLvl) > Number(aggregate.max))) aggregate.max = maxLvl;
            if (maxLvl == null && minLvl != null && aggregate.max == null) aggregate.max = minLvl;
        }

        var entries = [];
        for (var oi = 0; oi < order.length; oi++) {
            entries.push(bySpecies[order[oi]]);
        }
        sortEncounterEntries(entries);

        // Uploaded save: dupes are skipped, the remaining rates are rescaled to 100%
        var save = window.PorydexSave && PorydexSave.active() ? PorydexSave : null;
        var freshTotal = 0;
        if (save) {
            for (var fi = 0; fi < entries.length; fi++) {
                entries[fi].dupe = save.isDupe(entries[fi].species);
                if (!entries[fi].dupe && entries[fi].hasRate) freshTotal += entries[fi].rate;
            }
        }

        pushSection(label);
        for (var ei = 0; ei < entries.length; ei++) {
            var entry = entries[ei];
            var displayRate = entry.hasRate ? formatRate(entry.rate) : '';
            if (!save) {
                pushMon(displayRate, entry.min, entry.max, entry.species);
                continue;
            }
            var updated = entry.dupe || !entry.hasRate || freshTotal <= 0 ? '' : formatRate(entry.rate * 100 / freshTotal);
            pushMon(updated, entry.min, entry.max, entry.species, { dupe: entry.dupe, baseRate: displayRate });
        }
    }

    // 1) Generic "encounters" list (compatibility)
    if (Array.isArray(loc.encounters)) {
        var byType = {};
        for (var i = 0; i < loc.encounters.length; i++) {
            var e = loc.encounters[i];
            if (!e) continue;
            var t = e.type || 'Land';
            if (!byType[t]) byType[t] = [];
            byType[t].push(e);
        }
        for (var t2 in byType) {
            var arr = byType[t2];
            var orderByType = [];
            var bySpeciesType = Object.create(null);
            for (var j = 0; j < arr.length; j++) {
                var e2 = arr[j];
                var sid2 = toID((e2 && e2.species) || '');
                if (!sid2) continue;

                if (!bySpeciesType[sid2]) {
                    bySpeciesType[sid2] = {
                        species: e2.species,
                        rate: 0,
                        hasRate: false,
                        min: null,
                        max: null,
                    };
                    orderByType.push(sid2);
                }

                var ent2 = bySpeciesType[sid2];
                var r2 = parseRateNumber(e2.rate);
                if (r2 != null) {
                    ent2.rate += r2;
                    ent2.hasRate = true;
                }
                if (e2.minLvl != null && (ent2.min == null || Number(e2.minLvl) < Number(ent2.min))) ent2.min = e2.minLvl;
                if (e2.maxLvl != null && (ent2.max == null || Number(e2.maxLvl) > Number(ent2.max))) ent2.max = e2.maxLvl;
                if (e2.maxLvl == null && e2.minLvl != null && ent2.max == null) ent2.max = e2.minLvl;
            }

            var typeEntries = [];
            for (var ok = 0; ok < orderByType.length; ok++) {
                typeEntries.push(bySpeciesType[orderByType[ok]]);
            }
            sortEncounterEntries(typeEntries);

            pushSection(t2);
            for (var te = 0; te < typeEntries.length; te++) {
                var ent = typeEntries[te];
                pushMon(ent.hasRate ? formatRate(ent.rate) : '', ent.min, ent.max, ent.species);
            }
        }
        return rows.concat(buildStaticEncounterRows(locationKey));
    }

    // 2) RHH 1.12 style
    addFromArray('Land', loc.land);
    addFromArray('Surfing', loc.surf);
    addFromArray('Rock Smash', loc.rockSmash || loc.rocksmash || loc.rock);

    // Fishing: ONLY Old Rod in your hack (loc.fish / legacy loc.fishing)
    addFromArray('Old Rod', loc.fish || loc.fishing);

    // Gifts, eggs, starters, static / overworld encounters
    return rows.concat(buildStaticEncounterRows(locationKey));
}



function renderEncounterTable(rows) {
    if (!rows || !rows.length) return '<p class="enc-empty">No encounters defined for this location.</p>';

    var buf = '';
    var inTable = false;
    var staticTable = false;

    function openTable() {
        if (inTable) return;
        inTable = true;
        if (staticTable) {
            buf += '<table class="enc-table enc-static-table"><thead><tr>';
            buf += '<th class="enc-mon-col">Pokémon</th>';
            buf += '<th class="enc-lvl-col">Level</th>';
            buf += '<th class="enc-where-col">Where</th>';
            buf += '</tr></thead><tbody>';
            return;
        }
        buf += '<table class="enc-table"><thead><tr>';
        buf += '<th class="enc-mon-col">Pokémon</th>';
        buf += '<th class="enc-rate-col">Rate</th>';
        buf += '</tr></thead><tbody>';
    }

    function closeTable() {
        if (!inTable) return;
        inTable = false;
        buf += '</tbody></table>';
    }

    for (var i = 0; i < rows.length; i++) {
        var row = rows[i];

        if (row.kind === 'section') {
            closeTable();
            staticTable = !!row.isStatic;
            buf += '<h3 class="enc-section-title">' + escape(row.label) + '</h3>';
            openTable();
            continue;
        }

        if (row.kind === 'static') {
            openTable();
            var ssid = toID(row.species || '');
            if (!ssid) continue;
            var ssp = (Dex && Dex.species && Dex.species.get) ? Dex.species.get(ssid) : null;
            var sname = (ssp && ssp.exists !== false && ssp.name) ? ssp.name : ssid;
            var sicon = pokemonIconHTML(ssid);
            buf += '<tr>';
            buf += '<td class="enc-mon"><a href="' + escape(dexLink('pokemon/' + ssid)) + '" data-target="push" class="enc-mon-link">';
            if (sicon) buf += sicon + ' ';
            buf += '<span class="enc-mon-name">' + escape(sname) + '</span></a></td>';
            buf += '<td class="enc-lvl-col">' + (row.level ? 'Lv. ' + escape(row.level) : '') + '</td>';
            buf += '<td class="enc-where-col">' + escape(row.where || '');
            if (row.note) buf += (row.where ? ' ' : '') + '<small class="enc-static-note">(' + escape(row.note) + ')</small>';
            buf += '</td>';
            buf += '</tr>';
            continue;
        }

        openTable();

        var sid = toID(row.species || '');
        if (!sid) continue;

        var sp = (Dex && Dex.species && Dex.species.get) ? Dex.species.get(sid) : null;
        var name = (sp && sp.name) ? sp.name : (row.species || sid);

        var icon = pokemonIconHTML(sid);
        var rateTxt = (row.rate != null && row.rate !== '')
            ? (String(row.rate).indexOf('%') >= 0 ? String(row.rate) : String(row.rate) + '%')
            : '';

        if (row.dupe) rateTxt = '—';
        var rateTitle = row.baseRate ? 'Base rate: ' + row.baseRate + (row.dupe ? ' (dupe)' : '') : '';

        buf += '<tr' + (row.dupe ? ' class="enc-dupe"' : '') + '>';
        buf += '<td class="enc-mon">';

        // IMPORTANT: push + hash link (file:// friendly)
        buf += '<a href="' + escape(dexLink('pokemon/' + sid)) + '" data-target="push" class="enc-mon-link">';
        if (icon) buf += icon + ' ';
        buf += '<span class="enc-mon-name">' + escape(name) + '</span>';
        buf += '</a>';

        buf += '</td>';
        buf += '<td class="enc-rate-col"' + (rateTitle ? ' title="' + escape(rateTitle) + '"' : '') + '>' + escape(rateTxt) + '</td>';
        buf += '</tr>';
    }

    closeTable();
    return buf;
}


// -----------------------------
// Main panel (Lucid-style)
// -----------------------------
var PokedexEncountersMainPanel = Panels.Panel.extend({
    initialize: function () {
        var fragment = Backbone.history && Backbone.history.getFragment ? Backbone.history.getFragment() : '';
        var buf = '';
        buf += '<div class="pfx-body pfx-encounters"><form class="pokedex">';
        buf += '<h1><a href="/" data-target="replace">Pok\u00e9dex</a></h1>';
        buf += '<h4>Modified from <a href="https://dex.pokemonshowdown.com/">Pok\u00e9mon Showdown Dex</a> for Porydex</h4>';
        if (window.PorydexSave) buf += PorydexSave.hintHTML();
        buf += '<ul class="tabbar centered" style="margin-bottom: 18px">';
        buf += '<li><button class="button nav-first" value="">Search</button></li>';
        buf += '<li><button class="button" value="pokemon/">Pok\u00e9mon</button></li>';
        buf += '<li><button class="button cur" value="encounters/">Encounters</button></li>';
        buf += '<li><button class="button nav-last" value="moves/">Moves</button></li>';
        buf += '</ul>';
        buf += '<div class="searchboxwrapper"><input class="textbox searchbox" type="search" name="q" autocomplete="off" autofocus placeholder="Search locations..." /></div>';
        buf += '</form>';

        buf += '<div class="enc-layout">';
        buf += '  <div class="enc-left">';
        if (window.PorydexSave && PorydexSave.available) {
            buf += '    <div class="enc-save"></div>';
        }
        buf += '    <div class="enc-list-title">Location</div>';
        buf += '    <div class="enc-list"><ul class="enc-list-ul"></ul></div>';
        buf += '  </div>';
        buf += '  <div class="enc-right">';
        buf += '    <div class="enc-header"><h2 class="enc-title">Select a location</h2></div>';
        buf += '    <div class="enc-content"></div>';
        buf += '  </div>';
        buf += '</div>';

        buf += '</div>';

        this.$el.html(buf);

        this.$searchbox = this.$('.searchbox');
        this.$list = this.$('.enc-list-ul');
        this.$title = this.$('.enc-title');
        this.$content = this.$('.enc-content');

        this.buildLocationList();
       
        var self = this;
        this.$searchbox.on('input', function () { self.filterLocationList(); });

        if (window.PorydexSave && PorydexSave.available) {
            PorydexSave.onChange(function () { self.refreshSave(); });
            this.updateSaveInfo();
        }

        // If we are already at /encounters/:location, show it (hash routing can do this on load)
        var frag = fragment || '';
        if (frag.indexOf('encounters/') === 0) {
            var locId = frag.slice('encounters/'.length);
            if (locId) this.showLocation(locId);
        }
    },

    events: {
        'submit form.pokedex': 'submitSearch',
        'click .tabbar button': 'clickTab',
        'click .enc-list a': 'clickLocation',
    },

    // Distinct capture areas (MAPSEC) among the listed locations
    updateSaveInfo: function () {
        var $info = this.$('.enc-save');
        var active = PorydexSave.active();
        $info.toggle(active);
        if (!active) return;
        var all = Object.create(null), done = Object.create(null);
        var items = this._allLocations || [];
        for (var i = 0; i < items.length; i++) {
            var ms = PorydexSave.locationMapsec(items[i].key, items[i].name);
            if (ms == null) continue;
            all[ms] = true;
            if (PorydexSave.isMapsecCovered(ms)) done[ms] = true;
        }
        $info.text(Object.keys(done).length + '/' + Object.keys(all).length + ' locations covered').attr('title', PorydexSave.fileName());
    },

    refreshSave: function () {
        this.updateSaveInfo();
        this.filterLocationList();
        if (this._currentKey) this.showLocation(this._currentKey);
    },

    submitSearch: function (e) {
        e.preventDefault();
        // no-op; we filter on input
    },

    clickTab: function (e) {
        e.preventDefault();
        var val = (e.currentTarget && e.currentTarget.value) || '';
        this.app.go(val, this, true);
    },


   buildLocationList: function () {
    // Adds synthetic entries for places that only have gifts/static encounters (e.g. Mauville City).
    ensurePorydexStaticLocations();
    var tmp = [];
    var baseCounts = Object.create(null);

    // helper (local): normalize RHH container
    function normalizeEncArray(encContainer) {
        if (!encContainer) return null;
        if (Array.isArray(encContainer)) return encContainer;
        if (typeof encContainer === 'object' && Array.isArray(encContainer.encs)) return encContainer.encs;
        return null;
    }

    // helper (local): does this location actually have any encounters?
    function hasAnyEncounters(loc) {
        if (!loc) return false;

        // generic shape
        if (Array.isArray(loc.encounters) && loc.encounters.length) return true;

        // RHH 1.12 shape
        var land = normalizeEncArray(loc.land);
        if (land && land.length) return true;

        var surf = normalizeEncArray(loc.surf);
        if (surf && surf.length) return true;

        var rock = normalizeEncArray(loc.rockSmash || loc.rocksmash || loc.rock);
        if (rock && rock.length) return true;

        var fish = normalizeEncArray(loc.fish || loc.fishing);
        if (fish && fish.length) return true;

        return false;
    }

    // 1) collect + baseCounts for stripping trailing " 0"
    for (var k in BattleLocationdex) {
        if (!BattleLocationdex.hasOwnProperty(k)) continue;
        if (k === 'rates') continue;

        var loc = BattleLocationdex[k] || {};
        var raw = loc.name || k;
        var clean = cleanLocationName(raw);

        // Ignore legacy / unused maps
        if (/unused/i.test(clean)) continue;

        // Count base names for trailing " <digits>" suffix
        var m = String(clean).match(/^(.*)\s(\d+)$/);
        if (m) {
            var base = (m[1] || '').trim();
            if (base) baseCounts[base] = (baseCounts[base] || 0) + 1;
        }

        tmp.push({
            key: k,
            raw: raw,
            clean: clean,
            hasEnc: hasAnyEncounters(loc)
        });
    }

    // 2) build items + dedupe by display name
    var byName = Object.create(null); // name -> item
    for (var i = 0; i < tmp.length; i++) {
        var t = tmp[i];

        var name = stripTrailingZeroIfSingle(t.clean, baseCounts);

        var item = { key: t.key, raw: t.raw, name: name, hasEnc: t.hasEnc };

        // Deduplicate: keep the one that actually has encounters.
        // If both have encounters (or both don't), keep the first one we saw.
        var prev = byName[name];
        if (!prev) {
            byName[name] = item;
        } else {
            if (!prev.hasEnc && item.hasEnc) byName[name] = item;
        }
    }

    // 3) finalize list
    var items = [];
    for (var n in byName) {
    if (!Object.prototype.hasOwnProperty.call(byName, n)) continue;
    items.push({ key: byName[n].key, raw: byName[n].raw, name: byName[n].name });
    }


    this._locationBaseCounts = baseCounts;

    // Porydex ordering (by top-level location-order.js) + stable fallback
var orderList = (typeof window !== 'undefined' && window.PorydexLocationOrder && window.PorydexLocationOrder.length)
    ? window.PorydexLocationOrder
    : (typeof window !== 'undefined' ? (window.porydexLocationOrder || []) : []);
if (!orderList || !orderList.length) {
    var self = this;
    if (!this._porydexOrderWaiting) {
        this._porydexOrderWaiting = true;
        ensurePorydexLocationOrder(function (ok) {
            self._porydexOrderWaiting = false;
            if (ok) self.buildLocationList(); // rebuild once the order list is available
        });
    }
}
var orderIndex = Object.create(null);

function porydexNormOrderKey(s) {
    return String(s || '')
        .toLowerCase()
        .replace(/[\u2010-\u2015\u2212\uFE58\uFE63\uFF0D]/g, '-')
        .replace(/[.]/g, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim()
        .replace(/\s+/g, ' ');
}

for (var oi = 0; oi < orderList.length; oi++) {
    var kk = porydexNormOrderKey(porydexOrderKey(orderList[oi]));
    if (!(kk in orderIndex)) orderIndex[kk] = oi;
}

function porydexOrderKey(name) {
    // Normalize all dash variants to '-' BEFORE any split / regex
    var n = String(name || '');
    n = n.replace(DASH_RE, '-').replace(/\s+/g, ' ').trim();

    // Routes: always order by the route number (ignore suffixes like "- Morning")
    var rm = n.match(/^Route\s+(\d+)/i);
    if (rm) return 'Route ' + rm[1];

    // Underwater routes: group under a single base label
    if (/^Underwater\s*-\s*Route\b/i.test(n)) return 'Underwater - Route';

    // Dash-sub-areas: order by base before the first dash
    var parts = n.split(/\s*-\s*/);
    if (parts.length > 1 && parts[0]) return parts[0].trim();

    // Trailing numeric variants: order by base (e.g. "Altering Cave 3" -> "Altering Cave")
    var m = n.match(/^(.+?)\s+\d+$/);
    if (m && m[1] && !/^Route$/i.test(m[1])) return m[1].trim();

    return n;
}

function porydexRank(name) {
    var k = porydexNormOrderKey(porydexOrderKey(name));
    return (k in orderIndex) ? orderIndex[k] : 1e15;
}

items.sort(function (a, b) {
    var ra = porydexRank(a.name);
    var rb = porydexRank(b.name);
    if (ra !== rb) return ra - rb;

    // stable-ish fallback: alphabetical by full name
    var an = porydexNormOrderKey(a.name);
    var bn = porydexNormOrderKey(b.name);
    if (an < bn) return -1;
    if (an > bn) return 1;
    return 0;
});

 __porydexDumpOrdering("AFTER items.sort (before renderLocationList)", items, null);

    // Split of each location: same position as in the flat order list
    var splitOfOrder = [];
    (window.PorydexLocationSplits || []).forEach(function (split) {
        split.locations.forEach(function () { splitOfOrder.push(split.name); });
    });
    for (var si = 0; si < items.length; si++) {
        items[si].split = splitOfOrder[porydexRank(items[si].name)] || 'Other';
    }

    this._allLocations = items;
    this.renderLocationList(items);
    },




    filterLocationList: function () {
        var q = toID(this.$searchbox.val() || '');
        if (!q) {
            this.renderLocationList(this._allLocations);
            return;
        }
        var out = [];
        for (var i = 0; i < this._allLocations.length; i++) {
            var it = this._allLocations[i];
            if (toID(it.name).indexOf(q) >= 0 || toID(it.raw).indexOf(q) >= 0) out.push(it);
        }
        this.renderLocationList(out);
    },

    renderLocationList: function (items) {
    // Marker to prove this function is the one rendering the list
    window.__PORYDEX_RENDER_PATCH_ACTIVE = true;

    if (!items || !items.length) {
        this.$list.html('');
        return;
    }

    

    function normalize(s) {
        return String(s || '')
            .replace(DASH_RE, '-')
            .replace(/\s+/g, ' ')
            .trim();
    }


    function baseKey(name) {
        var n = normalize(name);

        // Never group normal Routes
        if (/^Route\s+\d+/i.test(n)) return null;

        // Group underwater routes
        if (/^Underwater\s*-\s*Route\s+\d+/i.test(n)) return 'Underwater - Route';

        // Dash-sub-areas -> base before first dash
        var parts = n.split(/\s*-\s*/);
        if (parts.length > 1 && parts[0]) return parts[0].trim();

        // Trailing numeric variants -> base
        var m = n.match(/^(.+?)\s+\d+$/);
        if (m && m[1] && !/^Route$/i.test(m[1])) return m[1].trim();

        // Base location -> itself
        return n;
    }

    var save = window.PorydexSave && PorydexSave.active() ? PorydexSave : null;
    function covered(it) { return !!save && save.isCovered(it.key, it.name); }
    var CHECK = '<span class="enc-covered-mark" title="Covered">✓</span>';

    function link(it) {
        var done = covered(it);
        return '<a href="' + escape(dexLink('encounters/' + it.key)) + '" class="enc-loc-link' + (done ? ' enc-covered' : '') + '">' +
            escape(it.name) + (done ? CHECK : '') + '</a>';
    }

    // Rows of a list of locations; sub-areas of the same place share a collapsible group
    function renderRows(list) {
        // Build base -> children (order-preserving)
        var byBase = Object.create(null);
        for (var i = 0; i < list.length; i++) {
            var it = list[i];
            var base = baseKey(it.name);
            var k = base ? base : ('__single__' + it.key);
            if (!byBase[k]) byBase[k] = [];
            byBase[k].push(it);
        }

        // Emit list: group is emitted at the FIRST occurrence in the already-sorted list
        var emitted = Object.create(null);
        var html = '';
        var count = 0;

        for (var j = 0; j < list.length; j++) {
            var it2 = list[j];
            var base2 = baseKey(it2.name);
            var k2 = base2 ? base2 : ('__single__' + it2.key);

            if (emitted[k2]) continue;
            emitted[k2] = true;
            count++;

            var children = byBase[k2] || [it2];

            if (!base2 || children.length === 1) {
                html += '<li class="enc-loc-item">' + link(children[0]) + '</li>';
                continue;
            }

            html += '<li class="enc-loc-group">';
            html += '<details class="enc-loc-details">';
            var groupDone = children.some(covered);
            html += '<summary class="enc-loc-summary' + (groupDone ? ' enc-covered' : '') + '">' + escape(base2) + (groupDone ? CHECK : '') + '</summary>';
            html += '<ul class="enc-loc-sublist">';
            for (var c = 0; c < children.length; c++) {
                html += '<li class="enc-loc-subitem">' + link(children[c]) + '</li>';
            }
            html += '</ul></details></li>';
        }
        return { html: html, count: count };
    }

    if (!window.PorydexLocationSplits) {
        this.$list.html(renderRows(items).html);
        return;
    }

    // Keep the sections the user opened; while searching, show every section with a match
    var searching = !!toID((this.$searchbox && this.$searchbox.val()) || '');
    var open = this._openSplits;
    if (open && !this._splitsSearching) {
        this.$list.find('details.enc-split-details').each(function () {
            open[this.getAttribute('data-split')] = this.open;
        });
    }
    this._splitsSearching = searching;

    var names = [];
    var bySplit = Object.create(null);
    for (var s = 0; s < items.length; s++) {
        var splitName = items[s].split || 'Other';
        if (!bySplit[splitName]) {
            bySplit[splitName] = [];
            names.push(splitName);
        }
        bySplit[splitName].push(items[s]);
    }
    if (!open) {
        open = this._openSplits = Object.create(null);
        open[names[0]] = true;
    }

    var buf = '';
    for (var n = 0; n < names.length; n++) {
        var rows = renderRows(bySplit[names[n]]);
        buf += '<li class="enc-split">';
        buf += '<details class="enc-split-details" data-split="' + escape(names[n]) + '"' + (searching || open[names[n]] ? ' open' : '') + '>';
        buf += '<summary class="enc-split-summary"><span class="enc-split-name">' + escape(names[n]) + '</span>';
        buf += '<span class="enc-split-count">' + rows.count + '</span></summary>';
        buf += '<ul class="enc-split-list">' + rows.html + '</ul>';
        buf += '</details></li>';
    }

    this.$list.html(buf);
},

    // Make the selected location visible in the list (also when opened from a link)
    revealLocation: function (key) {
        var href = dexLink('encounters/' + key);
        this.$list.find('a.enc-loc-link').filter(function () {
            return this.getAttribute('href') === href;
        }).parents('details').prop('open', true);
    },



    clickLocation: function (e) {
        e.preventDefault();
        var href = e.currentTarget && e.currentTarget.getAttribute('href');
        if (!href) return;
        // href is like "#encounters/<key>" (see renderLocationList)
        var frag = href.charAt(0) === '#' ? href.slice(1) : href;
        if (frag.indexOf('encounters/') === 0) {
            var key = frag.slice('encounters/'.length);
            // Update URL and render.
            if (window.Panels && Panels.app && typeof Panels.app.navigate === 'function') {
                Panels.app.navigate('encounters/' + key, {trigger: false, replace: false});
            }
            this.showLocation(key);
        }
    },

    showLocation: function (locationIdOrKey) {
        var key = getLocationKeyFromIdOrName(locationIdOrKey);
        if (!key) return;
        this._currentKey = key;
        this.revealLocation(key);
        var loc = BattleLocationdex[key] || {};
        var title = cleanLocationName(loc.name || key);
        title = stripTrailingZeroIfSingle(title, this._locationBaseCounts);
        this.$title.text(title);

        var rows = buildEncounterRows(key);
        this.$content.html(renderEncounterTable(rows));
    }
});

// -----------------------------
// Detail panel (right-side panel)
// -----------------------------
// --- Porydex: ensure location-order.js is available ---
// Some builds load pokedex-encounters.js before location-order.js. To avoid "undefined" ordering,
// we lazily load location-order.js once and re-render when it becomes available.
function ensurePorydexLocationOrder(cb) {
	try {
		if (typeof window !== 'undefined' && window.PorydexLocationOrder && window.PorydexLocationOrder.length) {
			if (cb) cb(true);
			return;
		}
		if (typeof document === 'undefined') {
			if (cb) cb(false);
			return;
		}
		// Already loading?
		if (window.__porydexOrderLoading) {
			if (cb) window.__porydexOrderLoading.push(cb);
			return;
		}
		window.__porydexOrderLoading = cb ? [cb] : [];
		// If a script tag is already present, just wait a tick.
		var existing = document.querySelector('script[data-porydex-location-order]');
		if (existing) {
			setTimeout(function () {
				var ok = !!(window.PorydexLocationOrder && window.PorydexLocationOrder.length);
				var q = window.__porydexOrderLoading || [];
				window.__porydexOrderLoading = null;
				for (var i = 0; i < q.length; i++) try { q[i](ok); } catch (e) {}
			}, 0);
			return;
		}
		var s = document.createElement('script');
		s.setAttribute('data-porydex-location-order', '1');
		s.src = 'site/data/location-order.js';
		s.async = true;
		s.onload = function () {
			var ok = !!(window.PorydexLocationOrder && window.PorydexLocationOrder.length);
			var q = window.__porydexOrderLoading || [];
			window.__porydexOrderLoading = null;
			for (var i = 0; i < q.length; i++) try { q[i](ok); } catch (e) {}
		};
		s.onerror = function () {
			var q = window.__porydexOrderLoading || [];
			window.__porydexOrderLoading = null;
			for (var i = 0; i < q.length; i++) try { q[i](false); } catch (e) {}
		};
		(document.head || document.documentElement).appendChild(s);
	} catch (e) {
		if (cb) try { cb(false); } catch (e2) {}
	}
}

var PokedexEncountersPanel = PokedexResultPanel.extend({
    initialize: function (id) {
        this.id = id;
        this.locationKey = getLocationKeyFromIdOrName(id);
        this.render();
    },

    render: function () {
        var key = this.locationKey;
        var loc = (key && BattleLocationdex) ? BattleLocationdex[key] : null;
        var title = cleanLocationName((loc && (loc.name || key)) || this.id);
        this.shortTitle = title;

        var rows = key ? buildEncounterRows(key) : [];
        var html = '';
        html += '<div class="pfx-body pfx-encounters-detail">';
        html += '<a href="/encounters/" class="pfx-backbutton" data-target="back"><i class="fa fa-chevron-left"></i> Encounters</a>';
        html += '<h1>' + escape(title) + '</h1>';
        html += '<div class="enc-detail-content">' + renderEncounterTable(rows) + '</div>';
        html += '</div>';

        this.$el.html(html);
    }
});
