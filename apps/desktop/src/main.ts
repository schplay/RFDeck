import { app, BrowserWindow } from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import * as crypto from 'crypto';
import { spawn, exec, ChildProcess } from 'child_process';
import { promisify } from 'util';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const execAsync = promisify(exec);

let mainWindow: BrowserWindow | null = null;
let serverProcess: ChildProcess | null = null;

// ── Layout ──
//
// In development the shell runs from apps/desktop/dist and its siblings are
// reachable with relative paths. Once packaged, the frontend and server are
// copied into the app's resources directory instead (see electron-builder.yml
// extraResources), so every path has to be resolved through resourcesPath.
// Getting this wrong is silent: the window simply loads nothing.
const paths = app.isPackaged
  ? {
      webIndex:  path.join(process.resourcesPath, 'web', 'index.html'),
      // Inside app/ so the sidecar can resolve its dependencies from
      // app/node_modules — see electron-builder.yml.
      serverDir: path.join(process.resourcesPath, 'app', 'server'),
      serverJs:  path.join(process.resourcesPath, 'app', 'server', 'dist', 'server.js'),
      schema:    path.join(process.resourcesPath, 'app', 'server', 'prisma', 'schema.prisma'),
      edition:   path.join(process.resourcesPath, 'edition.json'),
    }
  : {
      webIndex:  path.join(__dirname, '../../web/dist/index.html'),
      serverDir: path.join(__dirname, '../../server'),
      serverJs:  path.join(__dirname, '../../server/dist/server.js'),
      schema:    path.join(__dirname, '../../server/prisma/schema.prisma'),
      edition:   path.join(__dirname, '../../../edition.json'),
    };

/**
 * Which edition this is (see edition.json). The window title comes from it,
 * and the server is told where it is, so an edition's name reaches every
 * place the core shows one.
 */
function readEdition(): { productName: string } {
  try {
    const edition = JSON.parse(fs.readFileSync(paths.edition, 'utf8'));
    if (typeof edition?.productName === 'string') return edition;
  } catch { /* the core's name below */ }
  return { productName: 'RFDeck' };
}

/**
 * The extensions this build carries, from its own package manifest's
 * `rfdeckExtensions`. The core's lists none. A path starting with `./` is
 * inside the app's resources (packaged) or the app's directory (development).
 */
function extensionList(): string[] {
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(app.getAppPath(), 'package.json'), 'utf8'));
    const list = manifest?.rfdeckExtensions;
    if (!Array.isArray(list)) return [];
    const base = app.isPackaged ? process.resourcesPath : app.getAppPath();
    return list
      .filter((s: unknown): s is string => typeof s === 'string')
      .map(s => (s.startsWith('./') ? path.join(base, s) : s));
  } catch {
    return [];
  }
}

// Where the bundled ffmpeg ended up.
//
// The server captures audio through ffmpeg on Windows and macOS — there is no
// arecord to fall back on — so without this the desktop build has no audio at
// all: no devices to patch and nothing to listen to. It is not on a normal
// machine's PATH, so the path is handed to the sidecar explicitly rather than
// left to a search.
//
// ffmpeg-static's own index.js rewrites the path for asar, which does not
// apply here (asar is off), so the location is resolved directly instead.
function ffmpegPath(): string | null {
  const exe = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  const candidates = app.isPackaged
    ? [
        // Where electron-builder's dependency walk puts it, ffmpeg-static
        // being a production dependency of this package.
        path.join(process.resourcesPath, 'app', 'node_modules', 'ffmpeg-static', exe),
        // Where afterPack puts it if that walk ever stops including it.
        path.join(process.resourcesPath, 'ffmpeg', exe),
      ]
    : [
        path.join(__dirname, '../node_modules/ffmpeg-static', exe),
        path.join(__dirname, '../../../node_modules/ffmpeg-static', exe),
      ];

  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  console.warn(`[Electron] Bundled ffmpeg not found (looked in ${candidates.join(', ')}); audio capture will be unavailable`);
  return null;
}

// The install directory is read-only under Program Files, so the database has
// to live in the per-user data directory. This is also what makes the data
// survive an app upgrade, which replaces the install directory wholesale.
//
// On first run there is no database yet, so an empty pre-migrated template is
// copied across. Every start after that, `applySchema` brings the database up to
// the schema this build ships — the template alone never upgraded anything.
function databaseUrl(): string {
  const dir = app.getPath('userData');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  const dbFile = path.join(dir, 'rfdeck.db');

  if (!fs.existsSync(dbFile)) {
    const template = app.isPackaged
      ? path.join(process.resourcesPath, 'template.db')
      : path.join(__dirname, '..', 'resources', 'template.db');

    if (fs.existsSync(template)) {
      fs.copyFileSync(template, dbFile);
      console.log(`[Electron] Initialised database at ${dbFile}`);
    } else {
      // The server will still start and Prisma will create the file, but the
      // tables will be missing — worth saying so rather than failing obscurely.
      console.error(`[Electron] No database template at ${template}; schema may be missing`);
    }
  }

  // Prisma wants a URL; backslashes in a Windows path are not valid in one.
  return `file:${dbFile.replace(/\\/g, '/')}`;
}

async function createWindow() {
  mainWindow = new BrowserWindow({
    title: readEdition().productName,
    width: 1280,
    height: 800,
    webPreferences: {
      // .cjs — Electron loads preload as CommonJS, and this package is ESM.
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  if (!fs.existsSync(paths.webIndex)) {
    // Fail loudly rather than showing an empty window, which looks like a hang.
    console.error(`[Electron] Frontend not found at ${paths.webIndex}`);
    mainWindow.loadURL(
      'data:text/html,' + encodeURIComponent(
        `<body style="font-family:system-ui;background:#131314;color:#e9e9ec;padding:40px">
         <h2>RFDeck could not start</h2>
         <p>The interface files are missing from this installation.</p>
         <p style="color:#8d8d99;font-family:monospace;font-size:12px">${paths.webIndex}</p>
         </body>`
      )
    );
    return;
  }

  mainWindow.loadFile(paths.webIndex);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

/**
 * The Prisma CLI, which this build ships so it can upgrade a user's database.
 *
 * A dependency of the desktop package for exactly this reason (see package.json):
 * electron-builder only packs runtime dependencies, and the server lists the CLI
 * as a dev dependency.
 */
function prismaCli(): string | null {
  let candidate: string | null = null;
  if (app.isPackaged) {
    candidate = path.join(process.resourcesPath, 'app', 'node_modules', 'prisma', 'build', 'index.js');
  } else {
    try {
      candidate = createRequire(import.meta.url).resolve('prisma/build/index.js', { paths: [paths.serverDir] });
    } catch { /* reported below */ }
  }
  return candidate && fs.existsSync(candidate) ? candidate : null;
}

/**
 * Bring the user's database up to the schema this build ships, on every start.
 *
 * The template is copied only when no database exists, so before this an
 * install that already had a database never received a schema change again:
 * new tables and columns simply did not exist, and the first query to touch
 * one failed. The headless updater has always run `prisma db push`; this is
 * the same thing, run by the app because there is no separate updater.
 *
 * **It can never lose data.** `db push` is run without `--accept-data-loss`
 * and without `--force-reset`, and must stay that way. Without them Prisma
 * refuses any change that would drop a column holding values, or would need
 * the database reset, and exits non-zero with nothing changed — verified
 * against a database built from the 2026-08-21 schema. A refusal is logged and
 * the server starts on the database as it is: features that need the new
 * schema will fail, and everything else works, which is the right way round.
 *
 * Never throws and never blocks for long: the server must start whatever
 * happens here.
 */
function applySchema(databaseUrl: string): Promise<void> {
  return new Promise((resolve) => {
    const cli = prismaCli();
    if (!cli) {
      console.error('[Electron] Prisma CLI not found; the database schema was not checked');
      resolve();
      return;
    }

    const child = spawn(
      process.execPath,
      [cli, 'db', 'push', '--skip-generate', '--schema', paths.schema],
      {
        cwd: paths.serverDir,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: {
          ...process.env,
          ELECTRON_RUN_AS_NODE: '1',
          DATABASE_URL: databaseUrl,
          // No update checks or banners from a venue machine that may be offline.
          CHECKPOINT_DISABLE: '1',
          PRISMA_HIDE_UPDATE_MESSAGE: '1',
        },
      },
    );

    let output = '';
    child.stdout?.on('data', (chunk) => { output += chunk; });
    child.stderr?.on('data', (chunk) => { output += chunk; });

    // A wedged schema engine must not hold the server back indefinitely.
    const timer = setTimeout(() => child.kill(), 60_000);

    child.on('error', (err) => {
      clearTimeout(timer);
      console.error(`[Electron] Could not run the schema upgrade: ${err.message}`);
      resolve();
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      if (code === 0) {
        console.log('[Electron] Database schema is up to date');
      } else {
        console.error(
          `[Electron] The database was left as it was (schema upgrade exit ${code}); ` +
          `nothing was deleted. Prisma said:\n${output.trim().slice(-2000)}`,
        );
      }
      resolve();
    });
  });
}

async function startServer() {
  if (!fs.existsSync(paths.serverJs)) {
    console.error(`[Electron] Server not found at ${paths.serverJs}`);
    return;
  }

  // Before the server opens the database, so the two never hold it at once.
  const dbUrl = databaseUrl();
  await applySchema(dbUrl);

  const ffmpeg = ffmpegPath();

  // Run the sidecar with Electron's own bundled Node rather than spawning
  // `node`, which a target machine is not required to have installed.
  // ELECTRON_RUN_AS_NODE turns this same executable into a plain Node runtime.
  // No --tls-min-v1.0 here.
  //
  // It was set for EW-DX receivers whose firmware negotiates TLS 1.0, but it is a
  // process-wide minimum - and the sidecar now serves HTTPS itself, so the flag
  // also lowered the floor for every client connecting *to* RFDeck. A desktop
  // install would have accepted TLS 1.0 inbound from anything on the venue
  // network, which is the opposite of the point of serving HTTPS at all.
  //
  // Nothing is lost by removing it: the outbound exception is already scoped to
  // the agents that need it, which set minVersion and the cipher level
  // themselves (see SSCClient).
  serverProcess = spawn(process.execPath, [paths.serverJs], {
    stdio: 'inherit',
    cwd: paths.serverDir,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      PORT: '3000',
      // The desktop edition: it links to Meros through the system browser on
      // this computer, and reports itself as the desktop app.
      RFDECK_EDITION: 'desktop',
      RFDECK_EDITION_FILE: paths.edition,
      ...(extensionList().length > 0 ? { RFDECK_EXTENSIONS: JSON.stringify(extensionList()) } : {}),
      DATABASE_URL: dbUrl,
      PRISMA_SCHEMA_PATH: paths.schema,
      // Where the built UI is, so the sidecar can serve it over HTTP.
      //
      // The window itself loads these files straight off disk, so the app
      // looks fine without this — but RFDeck is a multi-client service in both
      // deployment shapes, and anyone else on the network browsing to this
      // machine was getting "API only" and a 404. The server cannot infer the
      // location: packaged, the UI sits at resources/web while the server sits
      // at resources/app/server, and no relative walk between them is the same
      // as in a checkout.
      WEB_ROOT: path.dirname(paths.webIndex),
      // Capture backend. Absent on Linux, where the server uses ALSA directly.
      ...(ffmpeg ? { FFMPEG_PATH: ffmpeg } : {}),
      // NODE_OPTIONS is passed through untouched.
      //
      // It used to append --openssl-legacy-provider, which killed the sidecar
      // outright on every launch: Electron's Node rejects that flag in
      // NODE_OPTIONS, so the process exited with code 9 before running a line
      // of RFDeck. The app opened its window and looked alive while nothing
      // behind it was running.
      //
      // The flag cannot be moved to the argument list either — Electron builds
      // Node against BoringSSL, which has no OpenSSL provider concept, and
      // rejects it as a bad option. Old TLS is handled per-agent in SSCClient
      // and by the per-request agents in the SSC client.
      NODE_OPTIONS: process.env.NODE_OPTIONS ?? '',
    },
  });

  serverProcess.on('error', (err) => {
    console.error('[Electron] Failed to start server sidecar:', err);
  });

  serverProcess.on('exit', (code, signal) => {
    if (code !== 0 && code !== null) {
      console.error(`[Electron] Server sidecar exited with code ${code} (${signal ?? 'no signal'})`);
    }
  });
}

async function ensureWindowsFirewall(): Promise<void> {
  if (process.platform !== 'win32') return;

  // Port-specific rules (well-known ports that must be open regardless of process)
  const portRules = [
    { name: 'RFDeck mDNS Discovery',   port: '5353'  },
    { name: 'RFDeck Sennheiser G3/G4', port: '53212' },
    // Shure receivers announce themselves over SLP on multicast
    // 239.255.254.253:8427. Inbound multicast needs an explicit rule the way
    // mDNS does; without it Shure devices are simply never discovered, and
    // nothing says why.
    { name: 'RFDeck Shure Discovery',  port: '8427'  },
  ];

  for (const rule of portRules) {
    let exists = false;
    try {
      const { stdout } = await execAsync(
        `netsh advfirewall firewall show rule name="${rule.name}"`,
        { timeout: 5000 }
      );
      exists = !stdout.includes('No rules match');
    } catch { /* attempt to add regardless */ }

    if (exists) continue;

    const args = [
      'advfirewall', 'firewall', 'add', 'rule',
      `name="${rule.name}"`,
      'protocol=UDP',
      'dir=in',
      `localport=${rule.port}`,
      'action=allow',
      'enable=yes',
    ];

    try {
      await execAsync(`netsh ${args.join(' ')}`, { timeout: 8000 });
      console.log(`[Firewall] Added rule: ${rule.name} (UDP ${rule.port})`);
    } catch {
      try {
        const psArgs = args.map((a) => `'${a}'`).join(', ');
        await execAsync(
          `powershell -NonInteractive -WindowStyle Hidden -Command "Start-Process netsh -ArgumentList ${psArgs} -Verb RunAs -Wait"`,
          { timeout: 30000 }
        );
        console.log(`[Firewall] Added rule (elevated): ${rule.name} (UDP ${rule.port})`);
      } catch {
        console.warn(`[Firewall] Could not add rule ${rule.name} — some devices may not connect`);
      }
    }
  }

  // Application-level rule for the Node.js server process.
  // Sennheiser EW-DX SSCv1 telemetry responses arrive on the ephemeral source port
  // used to send the subscription — there is no fixed inbound port to allow. Bitfocus
  // Companion solves this by having Windows grant a blanket "allow all" exception to
  // the Companion executable on first launch. We replicate that by adding an explicit
  // application-level allow rule for node.exe so inbound UDP on any port is permitted
  // for the server subprocess, matching what Companion gets automatically.
  const appRuleName = 'RFDeck Node Server';
  let appRuleExists = false;
  try {
    const { stdout } = await execAsync(
      `netsh advfirewall firewall show rule name="${appRuleName}"`,
      { timeout: 5000 }
    );
    appRuleExists = !stdout.includes('No rules match');
  } catch { /* attempt to add regardless */ }

  if (!appRuleExists) {
    try {
      // Target whichever executable actually hosts the server. Packaged, that
      // is our own Electron binary running with ELECTRON_RUN_AS_NODE; in
      // development it is the system node. A rule pointing at node.exe on a
      // machine without Node installed would silently protect nothing.
      let nodePath: string;
      if (app.isPackaged) {
        nodePath = process.execPath;
      } else {
        const { stdout: nodePathRaw } = await execAsync('where node', { timeout: 5000 });
        nodePath = nodePathRaw.split(/\r?\n/)[0].trim();
      }
      if (nodePath) {
        const args = [
          'advfirewall', 'firewall', 'add', 'rule',
          `name="${appRuleName}"`,
          `program="${nodePath}"`,
          'protocol=UDP',
          'dir=in',
          'action=allow',
          'enable=yes',
        ];
        try {
          await execAsync(`netsh ${args.join(' ')}`, { timeout: 8000 });
          console.log(`[Firewall] Added application rule for ${nodePath}`);
        } catch {
          try {
            const psArgs = args.map((a) => `'${a}'`).join(', ');
            await execAsync(
              `powershell -NonInteractive -WindowStyle Hidden -Command "Start-Process netsh -ArgumentList ${psArgs} -Verb RunAs -Wait"`,
              { timeout: 30000 }
            );
            console.log(`[Firewall] Added application rule (elevated) for ${nodePath}`);
          } catch {
            console.warn('[Firewall] Could not add application rule for node.exe — EW-DX telemetry may not arrive');
          }
        }
      }
    } catch {
      console.warn('[Firewall] Could not locate node.exe — EW-DX telemetry may not arrive');
    }
  }
}


/**
 * Trust the sidecar's certificate, and only the sidecar's certificate.
 *
 * The server generates its own certificate now, so the renderer's requests to
 * https://localhost:3000 hit a signature Chromium has no reason to accept. The
 * window would simply fail to load any data.
 *
 * The lazy fix is `rejectUnauthorized: false` or returning true from this handler
 * for everything, which disables certificate checking for the whole application -
 * including the renderer's requests to meros.co. So this is pinned instead: read
 * the certificate the sidecar actually wrote to disk, and accept exactly that one,
 * on loopback only.
 *
 * Electron reports `certificate.fingerprint` as `sha256/<base64 of the DER
 * digest>`, which is a digest of the whole certificate rather than of the public
 * key. That is the right choice here even though a console pins the public key: the
 * file is read fresh on every comparison, so a reissue on an address change is
 * picked up on the next request with no pairing step - this side has the
 * certificate itself, and needs no stable identifier for it.
 */
function certFingerprintFromDisk(): string | null {
  try {
    const dir = path.dirname(databaseUrl().replace(/^file:/, ''));
    const der = new crypto.X509Certificate(
      fs.readFileSync(path.join(dir, 'rfdeck-cert.pem')),
    ).raw;
    return 'sha256/' + crypto.createHash('sha256').update(der).digest('base64');
  } catch {
    return null;
  }
}

function trustOwnSidecarCertificate(): void {
  app.on('certificate-error', (event, _webContents, url, _error, certificate, callback) => {
    let host: string;
    try { host = new URL(url).hostname; } catch { return callback(false); }

    const loopback = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
    if (!loopback) return callback(false);

    const expected = certFingerprintFromDisk();
    if (!expected) {
      console.error('[Electron] Could not read the sidecar certificate; refusing it.');
      return callback(false);
    }
    if (certificate.fingerprint !== expected) {
      // Not a transport glitch: something on loopback is presenting a different
      // certificate than the one this install generated. Say so rather than
      // failing as a blank window.
      console.error(
        `[Electron] Certificate on ${host} does not match this install's own ` +
        `(${certificate.fingerprint} vs ${expected}); refusing it.`,
      );
      return callback(false);
    }

    event.preventDefault();
    callback(true);
  });
}

app.on('ready', () => {
  trustOwnSidecarCertificate();
  // Server and window first, firewall afterwards and unawaited.
  //
  // Firewall setup shells out to netsh three times and, when a rule is missing
  // and RFDeck is not elevated, falls back to an elevated Start-Process that
  // raises a UAC dialog and waits up to thirty seconds for an answer. Awaiting
  // that before doing anything else meant the app showed no window and started
  // no server until it finished — up to two minutes of apparently dead
  // application on a first launch, and fifteen seconds of it on every launch
  // after, just to re-check rules that already existed.
  //
  // Nothing about opening a window or starting the sidecar depends on the
  // rules being in place: they matter when a receiver first tries to reach us,
  // which is later than this.
  void startServer();
  createWindow();

  ensureWindowsFirewall().catch(err => {
    console.warn('[Firewall] Setup did not complete:', err?.message ?? err);
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  if (serverProcess) {
    serverProcess.kill();
  }
});

app.on('activate', () => {
  if (mainWindow === null) {
    createWindow();
  }
});
