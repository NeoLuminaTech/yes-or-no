import fs from 'node:fs';
import path from 'node:path';
import { google } from 'googleapis';

const ROOT = process.cwd();
const PACKAGE_NAME = 'com.decideyesorno.app';
const DEFAULT_AAB = path.join(ROOT, 'android/app/build/outputs/bundle/release/app-release.aab');

function parseArgs(argv) {
  const opts = {
    tracks: ['internal'],
    status: 'completed',
    aab: DEFAULT_AAB,
    versionCode: '',
    keyFile: process.env.GOOGLE_PLAY_KEY_FILE || '',
    notes: 'Added first-launch nickname onboarding, legal consent timestamp, and Settings links for Terms & Privacy Policy.',
    dryRun: false
  };

  for (const arg of argv) {
    if (arg === '--dry-run') {
      opts.dryRun = true;
    } else if (arg.startsWith('--tracks=')) {
      opts.tracks = arg
        .slice('--tracks='.length)
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
    } else if (arg.startsWith('--track=')) {
      opts.tracks = [arg.slice('--track='.length).trim()];
    } else if (arg.startsWith('--status=')) {
      opts.status = arg.slice('--status='.length);
    } else if (arg.startsWith('--version-code=')) {
      opts.versionCode = arg.slice('--version-code='.length).trim();
    } else if (arg.startsWith('--aab=')) {
      opts.aab = path.resolve(ROOT, arg.slice('--aab='.length));
    } else if (arg.startsWith('--key=')) {
      opts.keyFile = path.resolve(ROOT, arg.slice('--key='.length));
    } else if (arg.startsWith('--notes=')) {
      opts.notes = arg.slice('--notes='.length);
    }
  }
  return opts;
}

function findServiceAccountKey(explicitPath) {
  if (explicitPath) {
    if (!fs.existsSync(explicitPath)) {
      throw new Error(`Service account key file not found: ${explicitPath}`);
    }
    return explicitPath;
  }

  const assetsDir = path.join(ROOT, 'playstore-assets');
  if (fs.existsSync(assetsDir)) {
    const matches = fs
      .readdirSync(assetsDir)
      .filter((f) => f.startsWith('service-account') && f.endsWith('.json'))
      .sort();
    if (matches.length > 0) {
      return path.join(assetsDir, matches[0]);
    }
  }

  throw new Error(
    'No service account JSON key found. Place it in playstore-assets/service-account*.json or pass --key=path/to/key.json'
  );
}

async function listTracks(androidpublisher, editId) {
  const tracksRes = await androidpublisher.edits.tracks.list({
    packageName: PACKAGE_NAME,
    editId
  });
  return tracksRes.data.tracks || [];
}

function printTracks(label, tracks) {
  console.log(`\n${label}:`);
  if (tracks.length === 0) {
    console.log('  (no tracks found yet)');
    return;
  }
  for (const t of tracks) {
    const summary = (t.releases || [])
      .map((r) => `${r.name || 'unnamed'} [codes: ${(r.versionCodes || []).join(',')}, status: ${r.status}]`)
      .join(' | ');
    console.log(`  - ${t.track}: ${summary || 'empty'}`);
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const keyFile = findServiceAccountKey(opts.keyFile);

  console.log(`Package:       ${PACKAGE_NAME}`);
  console.log(`Key file:      ${path.relative(ROOT, keyFile)}`);
  console.log(`Target tracks: ${opts.tracks.join(', ')} (status: ${opts.status})`);

  const auth = new google.auth.GoogleAuth({
    keyFile,
    scopes: ['https://www.googleapis.com/auth/androidpublisher']
  });

  const androidpublisher = google.androidpublisher({
    version: 'v3',
    auth
  });

  // 1. Open an edit transaction
  const editRes = await androidpublisher.edits.insert({
    packageName: PACKAGE_NAME
  });
  const editId = editRes.data.id;
  console.log(`Opened Play Console edit: ${editId}`);

  // 2. Inspect existing tracks
  const existingTracks = await listTracks(androidpublisher, editId);
  printTracks('Current tracks on Google Play', existingTracks);

  if (opts.dryRun) {
    await androidpublisher.edits.delete({ packageName: PACKAGE_NAME, editId });
    console.log('\nDry run complete (edit discarded cleanly).');
    return;
  }

  let versionCode = opts.versionCode;

  // 3. Upload the signed .aab unless promoting an already-uploaded versionCode
  if (!versionCode) {
    if (!fs.existsSync(opts.aab)) {
      await androidpublisher.edits.delete({ packageName: PACKAGE_NAME, editId });
      throw new Error(`AAB file not found: ${opts.aab}`);
    }

    const sizeMb = (fs.statSync(opts.aab).size / (1024 * 1024)).toFixed(2);
    console.log(`\nUploading AAB: ${path.relative(ROOT, opts.aab)} (${sizeMb} MB)...`);

    const uploadRes = await androidpublisher.edits.bundles.upload({
      packageName: PACKAGE_NAME,
      editId,
      media: {
        mimeType: 'application/octet-stream',
        body: fs.createReadStream(opts.aab)
      }
    });

    versionCode = String(uploadRes.data.versionCode);
    console.log(`Uploaded bundle successfully! Assigned versionCode: ${versionCode}`);
  } else {
    console.log(`\nPromoting existing versionCode ${versionCode} across tracks: ${opts.tracks.join(', ')}...`);
  }

  // 4. Assign bundle to all requested tracks (fallback to draft if Play Console requires draft)
  const updateAllTracks = async (status) => {
    for (const track of opts.tracks) {
      await androidpublisher.edits.tracks.update({
        packageName: PACKAGE_NAME,
        editId,
        track,
        requestBody: {
          track,
          releases: [
            {
              versionCodes: [String(versionCode)],
              status,
              releaseNotes: [
                {
                  language: 'en-US',
                  text: opts.notes
                }
              ]
            }
          ]
        }
      });
      console.log(`  ✔ Updated track "${track}" -> versionCode ${versionCode} (${status})`);
    }
  };

  let finalStatus = opts.status;
  try {
    await updateAllTracks(finalStatus);
  } catch (err) {
    const msg = err?.message || '';
    if (finalStatus !== 'draft' && msg.toLowerCase().includes('draft')) {
      console.log('App is currently in draft state — retrying all tracks with status="draft"...');
      finalStatus = 'draft';
      await updateAllTracks('draft');
    } else {
      await androidpublisher.edits.delete({ packageName: PACKAGE_NAME, editId }).catch(() => {});
      throw err;
    }
  }

  // 5. Commit the edit
  try {
    await androidpublisher.edits.commit({
      packageName: PACKAGE_NAME,
      editId
    });
  } catch (err) {
    const msg = err?.message || '';
    if (finalStatus !== 'draft' && msg.toLowerCase().includes('draft')) {
      console.log('Commit requires draft status — updating all tracks to status="draft" and committing...');
      finalStatus = 'draft';
      await updateAllTracks('draft');
      await androidpublisher.edits.commit({
        packageName: PACKAGE_NAME,
        editId
      });
    } else {
      throw err;
    }
  }

  // Verify committed state cleanly via a quick read-only edit
  const verifyEdit = (await androidpublisher.edits.insert({ packageName: PACKAGE_NAME })).data.id;
  const updatedTracks = await listTracks(androidpublisher, verifyEdit);
  await androidpublisher.edits.delete({ packageName: PACKAGE_NAME, editId: verifyEdit });
  printTracks('Verified tracks on Google Play after commit', updatedTracks);

  console.log(`\nSUCCESS! versionCode ${versionCode} is live on: ${opts.tracks.join(', ')} (status: ${finalStatus}).`);
}

main().catch((err) => {
  console.error('\nGoogle Play upload failed:', err?.message || err);
  if (err?.response?.data) {
    console.error('API details:', JSON.stringify(err.response.data, null, 2));
  }
  process.exit(1);
});
