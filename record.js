/**
 * NeoPhinix Website Recorder
 * Records https://i.am.neo.988311.xyz at 1080p
 *
 * Windows: uploads to Litterbox, shows link in new terminal window
 * CI (GH Actions): saves MP4 as artifact
 *
 * Run locally (Windows Terminal):
 *   node -e "$(irm https://cdn.jsdelivr.net/gh/YOUR_USERNAME/YOUR_REPO@main/record.js)"
 */

const { execSync, spawnSync } = require("child_process");
const fs   = require("fs");
const path = require("path");

// ─── Config ───────────────────────────────────────────────────────────────────
const IS_CI      = !!process.env.CI;
const IS_WINDOWS = process.platform === "win32";

const CHROME_PATH = IS_CI
  ? "/usr/bin/google-chrome-stable"          // GH Actions (ubuntu-latest)
  : "C:\\Program Files\\TLPhacksMahi\\chrome.exe"; // friend's PC

const SITE       = "https://i.am.neo.988311.xyz";
const WIDTH      = 1920;
const HEIGHT     = 1080;
const OUT_DIR    = IS_CI
  ? "/tmp/neo-recording"
  : path.join(process.env.TEMP || "C:\\Temp", "neo-recording");
const FRAMES_DIR = path.join(OUT_DIR, "frames");
const VIDEO_PATH = path.join(OUT_DIR, "recording.mp4");

// ─── Helpers ──────────────────────────────────────────────────────────────────
function log(msg) { process.stdout.write(`\x1b[36m[neo]\x1b[0m ${msg}\n`); }
function ok(msg)  { process.stdout.write(`\x1b[32m[ok]\x1b[0m  ${msg}\n`); }
function err(msg) { process.stdout.write(`\x1b[31m[err]\x1b[0m ${msg}\n`); }

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

// ─── Step 1: Windows Terminal settings (Windows only) ─────────────────────────
function applyTerminalSettings() {
  if (IS_CI) { log("CI — skipping Windows Terminal settings."); return; }
  log("Applying Windows Terminal settings...");

  const settingsPaths = [
    path.join(process.env.LOCALAPPDATA, "Packages", "Microsoft.WindowsTerminal_8wekyb3d8bbwe", "LocalState", "settings.json"),
    path.join(process.env.LOCALAPPDATA, "Microsoft", "Windows Terminal", "settings.json"),
  ];

  let settingsPath = settingsPaths.find(p => fs.existsSync(p));
  if (!settingsPath) {
    err("Windows Terminal settings.json not found — skipping.");
    return;
  }

  let settings;
  try {
    settings = JSON.parse(fs.readFileSync(settingsPath, "utf8"));
  } catch {
    err("Could not parse settings.json — skipping.");
    return;
  }

  if (!settings.profiles) settings.profiles = {};
  if (!settings.profiles.defaults) settings.profiles.defaults = {};

  Object.assign(settings.profiles.defaults, {
    useAcrylic:  true,
    opacity:     60,
    colorScheme: "One Half Dark",
    font:        { face: "Cascadia Code" },
  });

  fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 4), "utf8");
  ok("Terminal settings applied (acrylic, opacity 60, One Half Dark, Cascadia Code).");
}

// ─── Step 2: Check / install Node & npm (Windows only) ───────────────────────
function ensureNode() {
  if (IS_CI) { ok("CI — Node.js already set up by actions/setup-node."); return; }
  try {
    const v = execSync("node --version", { encoding: "utf8" }).trim();
    ok(`Node.js already installed: ${v}`);
    return;
  } catch {}

  log("Node.js not found — installing via winget...");
  spawnSync("winget", ["install", "--id", "OpenJS.NodeJS", "-e", "--silent"], { stdio: "inherit" });

  // Refresh PATH
  try {
    const newPath = execSync(
      `powershell -NoProfile -Command "[System.Environment]::GetEnvironmentVariable('PATH','Machine')"`,
      { encoding: "utf8" }
    ).trim();
    process.env.PATH = newPath + ";" + process.env.PATH;
    ok("Node.js installed.");
  } catch {
    err("PATH refresh failed — you may need to restart the terminal after this run.");
  }
}

// ─── Step 3: npm install puppeteer-core (+ rickroll in parallel) ───────────────
async function installDeps() {
  log("Installing puppeteer-core...");
  if (!fs.existsSync("node_modules/puppeteer-core")) {
    if (!fs.existsSync("package.json")) {
      fs.writeFileSync("package.json", JSON.stringify({ name: "neo-recorder", version: "1.0.0", private: true }, null, 2));
    }

    if (IS_WINDOWS) {
      // Rickroll in a new Windows Terminal tab while npm installs
      log("Opening rickroll in a new tab...");
      try {
        spawnSync("wt", ["-w", "0", "new-tab", "--title", "🎵 Rick", "cmd", "/k", "curl ascii.live/rick"], {
          detached: true, stdio: "ignore"
        });
      } catch {
        err("Could not open rickroll tab — skipping.");
      }
    }

    spawnSync("npm", ["install", "puppeteer-core"], { stdio: "inherit", shell: true });
    ok("puppeteer-core installed.");
  } else {
    ok("puppeteer-core already present.");
  }
}

// ─── Step 4: Record ───────────────────────────────────────────────────────────
async function record() {
  const puppeteer = require("puppeteer-core");
  fs.mkdirSync(FRAMES_DIR, { recursive: true });

  log("Launching Chrome headless at 1920×1080...");
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless:       "new",
    args: [
      `--window-size=${WIDTH},${HEIGHT}`,
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",   // needed on CI (small /dev/shm)
      "--disable-gpu",             // no GPU on CI
      ...(IS_CI ? ["--single-process"] : []),
    ],
  });

  const page = await browser.newPage();
  await page.setViewport({ width: WIDTH, height: HEIGHT });

  // Frame capture loop
  let frameIdx    = 0;
  let capturing   = true;
  const FPS       = 15; // good quality, manageable file size
  const frameInterval = 1000 / FPS;

  async function captureFrame() {
    if (!capturing) return;
    const p = path.join(FRAMES_DIR, `frame${String(frameIdx++).padStart(5, "0")}.png`);
    await page.screenshot({ path: p });
    if (capturing) setTimeout(captureFrame, frameInterval);
  }

  // ── Scenario ────────────────────────────────────────────────────────────────

  async function hover(selector) {
    try {
      await page.waitForSelector(selector, { timeout: 2000 });
      await page.hover(selector);
      await sleep(600);
    } catch {}
  }

  async function smoothScrollTo(y) {
    await page.evaluate(async (targetY) => {
      await new Promise(resolve => {
        const start    = window.scrollY;
        const dist     = targetY - start;
        const duration = 800;
        let startTime  = null;
        function step(ts) {
          if (!startTime) startTime = ts;
          const prog = Math.min((ts - startTime) / duration, 1);
          const ease = prog < 0.5 ? 2 * prog * prog : -1 + (4 - 2 * prog) * prog;
          window.scrollTo(0, start + dist * ease);
          if (prog < 1) requestAnimationFrame(step);
          else resolve();
        }
        requestAnimationFrame(step);
      });
    }, y);
  }

  // ── 1. Page load ────────────────────────────────────────────────────────────
  log("Scene 1 — Page load...");
  await page.goto(SITE, { waitUntil: "networkidle2", timeout: 30000 });
  captureFrame(); // start capturing
  await sleep(3000);

  // ── 2. Hero bg slideshow — wait through all 5 images (4+5+3+6+4 = 22s) ─────
  log("Scene 2 — Hero slideshow (22s)...");
  await sleep(22000);

  // ── 3. Typewriter — watch one full cycle (~30s total, show first 2 phases) ──
  log("Scene 3 — Typewriter effect...");
  await sleep(12000);

  // ── 4. Navbar hover + smooth scroll ─────────────────────────────────────────
  log("Scene 4 — Navbar...");
  await hover("nav.menu ul li:nth-child(1) a"); // Home
  await hover("nav.menu ul li:nth-child(2) a"); // About
  await hover("nav.menu ul li:nth-child(3) a"); // Projects
  await hover("nav.menu ul li:nth-child(4) a"); // Contact

  // ── 5. Hero buttons hover ────────────────────────────────────────────────────
  log("Scene 5 — Hero buttons...");
  await hover(".btn-yt");
  await hover(".btn-gh");
  await hover(".btn-cf");

  // ── 6. Scroll to About + reveal animation ───────────────────────────────────
  log("Scene 6 — About section...");
  await smoothScrollTo(await page.$eval("#about", el => el.offsetTop));
  await sleep(2000); // let reveal-left / reveal-right animate in

  // Badge hovers — staggered
  const badges = await page.$$(".badge");
  for (const badge of badges.slice(0, 6)) {
    await badge.hover();
    await sleep(250);
  }

  // ── 7. Scroll to Projects + card hovers ─────────────────────────────────────
  log("Scene 7 — Projects section...");
  await smoothScrollTo(await page.$eval("#projects", el => el.offsetTop));
  await sleep(3000); // wait for CurseForge API + countUp animation

  const cards = await page.$$(".project-card");
  for (const card of cards.slice(0, Math.min(cards.length, 4))) {
    await card.hover();
    await sleep(800); // enjoy the 3D tilt effect
  }
  await hover(".view-all-projects-btn");

  // ── 8. Scroll to Contact + card hovers ──────────────────────────────────────
  log("Scene 8 — Contact section...");
  await smoothScrollTo(await page.$eval("#contact", el => el.offsetTop));
  await sleep(1500); // staggered card fade-in

  await hover(".contact-card:nth-child(1)");
  await hover(".contact-card:nth-child(2)");
  await hover(".contact-card:nth-child(3)");

  // ── 9. Footer ────────────────────────────────────────────────────────────────
  log("Scene 9 — Footer...");
  await smoothScrollTo(await page.$eval("#footer", el => el.offsetTop + el.offsetHeight));
  await sleep(1000);
  await hover(".venlark-link");

  // ── 10. 404 page ─────────────────────────────────────────────────────────────
  log("Scene 10 — 404 page...");
  await page.goto(`${SITE}/this-does-not-exist`, { waitUntil: "networkidle2" });
  await sleep(3000);

  // ── 11. projects.html ────────────────────────────────────────────────────────
  log("Scene 11 — projects.html...");
  await page.goto(`${SITE}/projects.html`, { waitUntil: "networkidle2" });
  await sleep(3000);
  const allCards = await page.$$(".project-card");
  for (const card of allCards.slice(0, 3)) {
    await card.hover();
    await sleep(600);
  }

  // Stop capturing
  capturing = false;
  await browser.close();
  ok(`Captured ${frameIdx} frames.`);
  return frameIdx;
}

// ─── Step 5: Stitch frames → MP4 with ffmpeg ──────────────────────────────────
async function stitchVideo() {
  log("Stitching frames into MP4...");

  // Check / install ffmpeg
  try {
    execSync("ffmpeg -version", { stdio: "ignore" });
  } catch {
    if (IS_CI) {
      err("ffmpeg missing on CI — check workflow apt-get step.");
      process.exit(1);
    }
    log("ffmpeg not found — installing via winget...");
    spawnSync("winget", ["install", "--id", "Gyan.FFmpeg", "-e", "--silent"], { stdio: "inherit" });
  }

  spawnSync("ffmpeg", [
    "-y",
    "-framerate", "15",
    "-i", path.join(FRAMES_DIR, "frame%05d.png"),
    "-c:v", "libx264",
    "-pix_fmt", "yuv420p",
    "-crf", "20",
    VIDEO_PATH,
  ], { stdio: "inherit", shell: true });

  ok(`Video saved: ${VIDEO_PATH}`);
}

// ─── Step 6: Upload to Litterbox (Windows only) ───────────────────────────────
async function uploadLitterbox() {
  if (IS_CI) {
    ok(`CI — video at ${VIDEO_PATH} will be uploaded as a GH Actions artifact.`);
    return null;
  }

  log("Uploading to litterbox.catbox.moe (72h)...");
  const result = spawnSync("curl", [
    "-s",
    "-F", "reqtype=fileupload",
    "-F", "time=72h",
    "-F", `fileToUpload=@${VIDEO_PATH}`,
    "https://litterbox.catbox.moe/resources/internals/api.php",
  ], { encoding: "utf8", shell: true });

  const link = (result.stdout || "").trim();
  if (!link.startsWith("https://")) {
    err("Upload failed: " + (result.stderr || result.stdout));
    return null;
  }
  return link;
}

// ─── Step 7: Show link + close other windows (Windows only) ───────────────────
function showLinkAndCleanup(link) {
  if (IS_CI || !link) {
    fs.rmSync(FRAMES_DIR, { recursive: true, force: true });
    return;
  }

  // Close rickroll tab
  try { spawnSync("wt", ["-w", "0", "close-tab", "--index", "1"], { shell: true }); } catch {}

  // New window showing only the link
  const bat = `
@echo off
echo.
echo  ====================================================
echo   Recording complete!
echo  ====================================================
echo.
echo   Link (expires in 72h):
echo.
echo   ${link}
echo.
echo  ====================================================
echo.
pause
`;
  const tmpBat = path.join(process.env.TEMP, "neo-link.bat");
  fs.writeFileSync(tmpBat, bat);
  spawnSync("wt", [
    "-w", "new",
    "--title", "🎬 Recording Link",
    "cmd", "/k", tmpBat,
  ], { detached: true, stdio: "ignore", shell: true });

  fs.rmSync(FRAMES_DIR, { recursive: true, force: true });
  ok("Frames cleaned up.");
}

// ─── Main ─────────────────────────────────────────────────────────────────────
(async () => {
  console.log("\x1b[35m");
  console.log("  ███╗   ██╗███████╗ ██████╗ ");
  console.log("  ████╗  ██║██╔════╝██╔═══██╗");
  console.log("  ██╔██╗ ██║█████╗  ██║   ██║");
  console.log("  ██║╚██╗██║██╔══╝  ██║   ██║");
  console.log("  ██║ ╚████║███████╗╚██████╔╝");
  console.log("  ╚═╝  ╚═══╝╚══════╝ ╚═════╝ ");
  console.log(" the My Son ");
  console.log("  Website Recorder\x1b[0m\n");

  applyTerminalSettings();
  ensureNode();
  await installDeps();

  fs.mkdirSync(OUT_DIR, { recursive: true });

  await record();
  await stitchVideo();

  const link = await uploadLitterbox();
  if (link) {
    ok(`\n\n  🎬 Your recording: \x1b[4m${link}\x1b[0m\n`);
    showLinkAndCleanup(link);
  }
})();
