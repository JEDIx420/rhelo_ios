# Rhelo Logo Replacement Report

## 1. Master Source Path

- Supplied original: `public/nrerellogo.png`
- Durable frontend master copy: `frontend/public/nrerellogo.png`
- SHA-256 for both: `72da4c02a43f34d28b05539b8f3ecfa2e4b806242a57b885a16c9667849d9b74`
- The supplied original was not modified.

## 2. Original Dimensions And Format

- Dimensions: 1254x1254
- Format: PNG
- Colour mode: RGB
- Alpha/transparency: none
- File size: 3,042,591 bytes
- Square: yes
- External white border: no. Edge-band analysis found approximately 0.28% near-white pixels, while the corners contain the source artwork's blue/gray tones.

## 3. All Old Assets Discovered

| File/reference | Previous use | Durable/generated | Action |
|---|---|---|---|
| `frontend/public/rhelologo.png` | Sidebar and startup loading logo | Durable | Deleted |
| `frontend/src/app/favicon.ico` | App Router/browser favicon | Durable | Replaced in place |
| `frontend/src-tauri/icons/app-icon-1024.png` | Previous pass native master | Durable | Replaced in place |
| `frontend/src-tauri/icons/*.png` | Tauri desktop/Windows icon outputs | Generated source assets | Regenerated |
| `frontend/src-tauri/icons/icon.icns` | macOS icon | Generated source asset | Regenerated |
| `frontend/src-tauri/icons/icon.ico` | Windows icon | Generated source asset | Regenerated |
| `frontend/src-tauri/icons/ios/*` | Tauri iOS icon family | Generated source assets | Regenerated |
| `frontend/src-tauri/icons/android/*` | Android-ready launcher family | Generated source assets | Regenerated |
| `frontend/src-tauri/gen/apple/Assets.xcassets/AppIcon.appiconset/*` | Generated Apple project AppIcon | Generated | Replaced from new Tauri iOS output |
| `frontend/out/rhelologo.png` | Stale static-export output | Generated | Removed/rebuilt |

## 4. All Old References Discovered

- `frontend/src/components/Sidebar.tsx` referenced `/rhelologo.png`.
- `frontend/src/components/IpcGateProvider.tsx` referenced `/rhelologo.png`.
- App Router implicitly served `frontend/src/app/favicon.ico`.
- `frontend/src-tauri/tauri.conf.json` references standard generated Tauri icon filenames.
- Apple target uses `ASSETCATALOG_COMPILER_APPICON_NAME = AppIcon`.
- Apple `Contents.json` references 18 iPhone, iPad, and marketing icon files.

Final repository search finds no active `rhelologo`, `old-logo`, or `previous-logo` file/reference. The old name appears only in this report's historical inventory.

## 5. Derived Assets Created

- `frontend/public/rhelo-app-icon-1024.png`: 1024x1024 RGB PNG
- `frontend/public/rhelo-logo.png`: 1024x1024 RGB PNG
- `frontend/public/apple-touch-icon.png`: 180x180 RGB PNG
- `frontend/public/favicon-32x32.png`: 32x32 RGB PNG
- `frontend/public/favicon-16x16.png`: 16x16 RGB PNG
- `frontend/public/manifest.webmanifest`
- `frontend/public/rhelo-icon-manifest.json`
- `frontend/public/rhelo-icon-contact-sheet.png`

## 6. App-Icon Resize Method

The source was converted to RGB without cropping or compositing, then resized directly from 1254x1254 to 1024x1024 using Pillow's high-quality Lanczos resampler. No recolouring, repainting, padding, border, shadow, text, stretching, corner mask, or composition change was applied.

The validator reconstructs the expected Lanczos resize from `nrerellogo.png` and compares decoded pixels with `rhelo-app-icon-1024.png`.

## 7. Frontend Logo Replacements

- Active in-app logo URL: `/rhelo-logo.png`
- Square containers use `overflow-hidden`.
- Images use `object-cover object-center`.
- No white frame or baked corner mask is present.
- The full-bleed source remains centered and proportional.

## 8. Loading-Screen Update

`IpcGateProvider.tsx` now loads `/rhelo-logo.png` through Next Image with `priority`, 192px intrinsic dimensions, and full square cover presentation. The static export includes an image preload before React hydration, preventing the previous logo from flashing. Existing minimum display duration and fade timing were unchanged.

## 9. Sidebar Update

`Sidebar.tsx` now uses `/rhelo-logo.png` in the existing 40px square slot with CSS rounding, clipping, `object-cover`, and centered positioning. The old bordered white inner frame and `object-contain` padding were removed.

## 10. Next.js Metadata Update

`frontend/src/app/layout.tsx` now declares:

- `/manifest.webmanifest`
- `/favicon-16x16.png`
- `/favicon-32x32.png`
- `/rhelo-app-icon-1024.png`
- `/apple-touch-icon.png`

The App Router `.ico` file was also replaced from the new source. Production HTML contains the manifest, favicon, Apple touch icon, and startup-logo preload references.

## 11. Tauri Icon Regeneration Command

Installed CLI: `tauri-cli 2.11.4`

Effective official generator command:

```bash
cd frontend
npx tauri icon public/rhelo-icon-manifest.json \
  --output /tmp/rhelo-new-icons-manifest
```

The generated tree was copied into `frontend/src-tauri/icons/`, and Tauri's generated iOS PNGs were synchronized into the existing Apple AppIcon catalogue. An explicit absolute temporary output was used because a relative custom output is resolved relative to Tauri configuration and did not overwrite the intended existing directory.

`tauri.conf.json` already points to the standard regenerated files and required no configuration change.

## 12. Apple AppIcon Validation

- `Contents.json`: 18 populated slots
- Every referenced file exists at its exact required dimensions.
- Every iOS source icon is fully opaque.
- Marketing icon: 1024x1024
- iPad icons: 76px, 152px, and 167px present
- Spotlight icons: 40px and 80px present
- No rounded corners are baked into source files.
- Xcode target setting: `ASSETCATALOG_COMPILER_APPICON_NAME = AppIcon`
- Build log confirms `actool` compiled AppIcon for iPhone and iPad.
- Archive `Assets.car` contains AppIcon renditions from 20px through 1024px.
- Archived `AppIcon76x76@2x~ipad.png` is pixel-identical to the 152px source slot and fully opaque.

## 13. macOS Icon Validation

`frontend/src-tauri/icons/icon.icns` was regenerated by Tauri 2.11.4 from the new 1024px master. `tauri.conf.json` continues to reference `icons/icon.icns`.

## 14. Windows Icon Validation

`frontend/src-tauri/icons/icon.ico`, `StoreLogo.png`, and all `Square*Logo.png` Windows assets were regenerated from the new master. `tauri.conf.json` continues to reference `icons/icon.ico`.

## 15. Android Icon Status

There is no initialized `frontend/src-tauri/gen/android/` project. Android-ready durable assets exist under `frontend/src-tauri/icons/android/` and were regenerated:

- standard launcher icons;
- round launcher icons;
- adaptive foreground assets;
- adaptive background assets;
- adaptive icon XML.

The foreground uses the same source at 85% adaptive scale, keeping the cross, mountain, and water inside common mask safe areas. The adaptive background also derives from the same full artwork. The unused previous white colour resource was removed. A future Tauri Android initialization can consume this generated family without inventing a generated Android project now.

## 16. Old Files Deleted

- `frontend/public/rhelologo.png`
- stale generated `frontend/out/rhelologo.png`
- unused `frontend/src-tauri/icons/android/values/ic_launcher_background.xml`

## 17. Old Files Intentionally Retained

No old active Rhelo logo file remains.

`public/nrerellogo.png` is intentionally retained because it is the user-supplied original. `frontend/public/nrerellogo.png` is a byte-identical durable frontend master at the requested project path, not a competing design.

## 18. Image Validation Results

| Asset | Dimensions | Mode | Alpha | Result |
|---|---:|---|---|---|
| `nrerellogo.png` | 1254x1254 | RGB | none | Pass |
| `rhelo-app-icon-1024.png` | 1024x1024 | RGB | none | Pass |
| `rhelo-logo.png` | 1024x1024 | RGB | none | Pass |
| `apple-touch-icon.png` | 180x180 | RGB | none | Pass |
| `favicon-32x32.png` | 32x32 | RGB | none | Pass |
| `favicon-16x16.png` | 16x16 | RGB | none | Pass |
| Apple AppIcon slots | 20px-1024px | RGBA | 255/255 opaque | Pass |

The 1024 master is square, fully opaque, full bleed, unstretched, border-free, and an exact direct resize of the source. Visual contact-sheet review confirms centered cross placement and visible mountain/water at small sizes.

## 19. Contact-Sheet Path

`/Users/vincyvincent/rhelo_ios_android/rhelo_ios/frontend/public/rhelo-icon-contact-sheet.png`

The sheet includes the 1024 master, 167px and 152px iPad icons, 80px Spotlight icon, 40px sidebar preview, simulated iPadOS rounded-square mask, adaptive circular mask, and 64px pixel preview.

## 20. Build And Test Results

- `npm run build`: passed; static `/` export generated.
- `npm run typecheck`: passed.
- `npm run lint`: passed with 94 existing warnings and zero errors.
- `npm run verify:desktop`: passed.
- `npm run test:ipad`: passed.
- `npm run verify:icons`: passed.
- `cargo fmt --check`: passed.
- `cargo check`: passed.
- `cargo test`: passed, 8 tests.
- `cargo check --target aarch64-apple-ios --release`: passed.
- Signed ARM64 iOS build/export: passed.
- `codesign --verify --deep --strict`: passed.

Production static export includes every new public branding asset and contains no old `rhelologo.png`.

## 21. Archive Path

`/Users/vincyvincent/rhelo_ios_android/rhelo_ios/frontend/src-tauri/gen/apple/build/rhelo_iOS.xcarchive`

Archive size: approximately 463 MB.

## 22. App Path

`/Users/vincyvincent/rhelo_ios_android/rhelo_ios/frontend/src-tauri/gen/apple/build/rhelo_iOS.xcarchive/Products/Applications/Rhelo.app`

Archived app size: approximately 455 MB.

Bundle identifier: `com.rhelo.app`

Architecture: ARM64

Signing: existing automatic Apple Development signing and provisioning profile.

## 23. IPA Path

`/Users/vincyvincent/rhelo_ios_android/rhelo_ios/frontend/src-tauri/gen/apple/build/arm64/Rhelo.ipa`

IPA size: 218,208,776 bytes, approximately 208 MB.

## 24. iPad Icon-Cache Instructions

### Update installation

- Install over the existing app.
- This preserves local study sessions.
- Restart the iPad after installation.
- Allow time for Home Screen/App Library icon caches to refresh.

### Clean icon verification

- Export or back up important sessions first.
- Uninstall Rhelo only after accepting that the app container and local sessions may be deleted.
- Reinstall the new build.
- Inspect Home Screen, App Library, and Spotlight.

The bundle identifier was not changed merely to force an icon refresh.

## 25. Exact Installation Command

```bash
xcrun devicectl device install app \
  --device F621F43C-205E-5E04-9F53-AFDA00D93207 \
  "/Users/vincyvincent/rhelo_ios_android/rhelo_ios/frontend/src-tauri/gen/apple/build/rhelo_iOS.xcarchive/Products/Applications/Rhelo.app"
```

## 26. Files Intentionally Left Unchanged

- The unrelated existing `README.md` modification was not edited, staged, restored, discarded, or included in a commit.
- Signing certificates, provisioning profiles, private keys, Apple account data, secrets, and bundle identifier were not changed.
- Application behavior, loading duration/fade, native features, and persistence were not changed.
- No commit or merge was created.

## Physical Acceptance Checklist

- Verify the new blue-and-white logo on Home Screen, App Library, and Spotlight.
- Verify the system rounded mask is filled without an external white border.
- Verify the cross remains centered and mountain/water are not clipped.
- Verify the loading screen and sidebar show the same new logo without stretching or flashing.
- Verify portrait and landscape layouts.
- Verify sessions survive update installation.
- Use clean reinstall only after backing up sessions if icon caching obscures the result.
