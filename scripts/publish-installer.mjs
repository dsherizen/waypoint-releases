/**
 * Copies the freshly built installer to one obvious place.
 *
 * Tauri writes to `apps/waypoint/src-tauri/target/release/bundle/nsis/` under a
 * versioned filename, which is correct for a build system and useless for a
 * person: six folders deep, and the name changes every time the version does.
 * This drops it at `installer/Waypoint-Setup.exe` — stable name, one folder, and
 * inside the project rather than off in a corner of the C: drive with nothing to
 * say what put it there.
 *
 * `installer/` is gitignored. The exe is build output, it is 2 MB, and a new one
 * lands on every release; none of that belongs in history.
 *
 * NOT the Desktop, and not any folder inside it: that Desktop is
 * a synced OneDrive folder, and the same folder holds the sync passphrase in
 * clear, so no build artifact of this app goes there.
 *
 * Override the destination with WAYPOINT_RELEASE_DIR.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const BUNDLE = join('apps', 'waypoint', 'src-tauri', 'target', 'release', 'bundle');
// Relative to the repository root, which is where npm runs its scripts from —
// the same assumption BUNDLE above already makes.
const DEST_DIR = process.env['WAYPOINT_RELEASE_DIR'] ?? 'installer';
const DEST_NAME = 'Waypoint-Setup.exe';

/** Every installer Tauri produced, newest first. Both nsis and msi count. */
function builtInstallers() {
  const found = [];
  for (const kind of ['nsis', 'msi']) {
    const dir = join(BUNDLE, kind);
    if (!existsSync(dir)) continue;
    for (const name of readdirSync(dir)) {
      if (!/\.(exe|msi)$/i.test(name)) continue;
      const path = join(dir, name);
      found.push({ path, mtime: statSync(path).mtimeMs });
    }
  }
  return found.sort((a, b) => b.mtime - a.mtime);
}

const installers = builtInstallers();
if (installers.length === 0) {
  console.error(
    `No installer found under ${BUNDLE}.\n` +
      'Run `npm run waypoint:build` first, or use `npm run waypoint:release` which does both.',
  );
  process.exit(1);
}

const newest = installers[0];
mkdirSync(DEST_DIR, { recursive: true });
const destination = join(DEST_DIR, DEST_NAME);
copyFileSync(newest.path, destination);

const mb = (statSync(destination).size / 1024 / 1024).toFixed(1);
console.log(`Installer ready:  ${destination}  (${mb} MB)`);
console.log(`Copied from:      ${newest.path}`);
console.log('Run it to install over whatever version this machine has; your records in');
console.log('%APPDATA%\\app.waypoint.checklist are left where they are.');
