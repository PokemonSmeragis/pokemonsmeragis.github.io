/* Live .sav file: keeps a handle to the save file (File System Access API, Chrome / Edge)
 * and reloads it whenever the emulator writes it again. Browsers without the API
 * (Firefox, Safari) just read the file once.
 *
 * Shared by porydex (site/js/live-save-file.js) and the calc (src/js/live_save_file.js):
 * keep the two copies identical.
 *
 *   var live = LiveSaveFile.create({
 *     storageKey: 'my-save-handle',          // IndexedDB key, to resume after a reload
 *     onData: function (bytes, fileName, isUpdate) {},   // throw to reject the data
 *     onError: function (error, isUpdate) {},
 *     onStatus: function (status) {}         // 'off' | 'live' | 'paused'
 *   });
 */
(function () {
	'use strict';

	var DB_NAME = 'live-save-file';
	var STORE = 'handles';
	var POLL_MS = 2500;
	var ACCEPT = ['.sav', '.srm', '.sa1', '.sa2', '.sa3'];

	function openDb() {
		return new Promise(function (resolve, reject) {
			var req = indexedDB.open(DB_NAME, 1);
			req.onupgradeneeded = function () { req.result.createObjectStore(STORE); };
			req.onsuccess = function () { resolve(req.result); };
			req.onerror = function () { reject(req.error); };
		});
	}

	function dbCall(mode, fn) {
		return openDb().then(function (db) {
			return new Promise(function (resolve, reject) {
				var tx = db.transaction(STORE, mode);
				var req = fn(tx.objectStore(STORE));
				tx.oncomplete = function () { db.close(); resolve(req && req.result); };
				tx.onerror = function () { db.close(); reject(tx.error); };
			});
		});
	}

	function create(opts) {
		var supported = typeof window.showOpenFilePicker === 'function' && typeof indexedDB !== 'undefined';
		var handle = null;
		var lastModified = 0;
		var lastSize = -1;
		var status = 'off';
		var timer = null;
		var busy = false;
		var failures = 0;

		function setStatus(next) {
			if (status === next) return;
			status = next;
			if (timer) { clearInterval(timer); timer = null; }
			if (status === 'live') timer = setInterval(check, POLL_MS);
			if (opts.onStatus) opts.onStatus(status);
		}

		function remember() {
			if (!supported || !handle) return Promise.resolve();
			return dbCall('readwrite', function (store) {
				return store.put({handle: handle, lastModified: lastModified, size: lastSize}, opts.storageKey);
			}).catch(function () {});
		}

		function forget() {
			handle = null;
			setStatus('off');
			if (!supported) return;
			dbCall('readwrite', function (store) { return store.delete(opts.storageKey); }).catch(function () {});
		}

		function deliver(file, isUpdate) {
			return file.arrayBuffer().then(function (buf) {
				opts.onData(new Uint8Array(buf), file.name, isUpdate);
				lastModified = file.lastModified;
				lastSize = file.size;
				failures = 0;
			});
		}

		// Poll: reload when the file changed on disk
		function check(force) {
			if (!handle || busy || status !== 'live') return;
			busy = true;
			handle.getFile().then(function (file) {
				if (!force && file.lastModified === lastModified && file.size === lastSize) return;
				return deliver(file, true).then(remember, function (err) {
					// The emulator may still be writing: retry on the next tick, report if it keeps failing
					failures++;
					if (failures === 3 && opts.onError) opts.onError(err, true);
				});
			}).catch(function (err) {
				if (err && (err.name === 'NotAllowedError' || err.name === 'SecurityError')) setStatus('paused');
				else if (err && err.name === 'NotFoundError') forget();
			}).then(function () { busy = false; });
		}

		// fallbackFile: the dropped File, used if the browser does not let us read the handle
		function useHandle(h, fallbackFile) {
			return h.getFile().then(function (file) {
				return deliver(file, false).then(function () {
					handle = h;
					setStatus('live');
					remember();
				}, function (err) {
					if (opts.onError) opts.onError(err, false);
				});
			}, function (err) {
				if (fallbackFile) loadPlainFile(fallbackFile);
				else if (opts.onError) opts.onError(err, false);
			});
		}

		function loadPlainFile(file) {
			if (!file) return;
			forget();
			deliver(file, false).catch(function (err) { if (opts.onError) opts.onError(err, false); });
		}

		document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
		window.addEventListener('focus', function () { check(); });

		return {
			supported: supported,
			status: function () { return status; },

			/** Open the file picker. Returns false when the caller should use an <input type=file>. */
			pick: function () {
				if (!supported) return false;
				window.showOpenFilePicker({
					multiple: false,
					types: [{description: 'Save file', accept: {'application/octet-stream': ACCEPT}}]
				}).then(function (handles) {
					if (handles && handles[0]) useHandle(handles[0]);
				}, function () { /* cancelled */ });
				return true;
			},

			/** Call synchronously from a drop event. */
			drop: function (event) {
				var dt = event.dataTransfer;
				var file = dt && dt.files && dt.files[0];
				var item = dt && dt.items && dt.items[0];
				if (supported && item && typeof item.getAsFileSystemHandle === 'function') {
					item.getAsFileSystemHandle().then(function (h) {
						if (h && h.kind === 'file') useHandle(h, file);
						else loadPlainFile(file);
					}, function () { loadPlainFile(file); });
					return;
				}
				loadPlainFile(file);
			},

			/** A File from an <input type=file>: read once, no live updates. */
			loadFile: loadPlainFile,

			/** After a page reload: the browser asks again for permission (needs a click). */
			resume: function () {
				if (!handle) return;
				handle.requestPermission({mode: 'read'}).then(function (perm) {
					if (perm === 'granted') {
						setStatus('live');
						check();
					}
				}, function () {});
			},

			stop: forget,

			/** Look for the handle saved by a previous visit. */
			restore: function () {
				if (!supported) return;
				dbCall('readonly', function (store) { return store.get(opts.storageKey); }).then(function (saved) {
					if (!saved || !saved.handle) return;
					handle = saved.handle;
					lastModified = saved.lastModified || 0;
					lastSize = saved.size == null ? -1 : saved.size;
					return handle.queryPermission({mode: 'read'}).then(function (perm) {
						setStatus(perm === 'granted' ? 'live' : 'paused');
						if (perm === 'granted') check();
					});
				}).catch(function () {});
			}
		};
	}

	window.LiveSaveFile = {create: create};
})();
