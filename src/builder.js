import { writeFileSync, copyFileSync, chmodSync, unlinkSync } from 'fs';
import { resolve } from 'path';
import { execSync } from 'child_process';
import { PLATFORMS, getCurrentPlatform, getNodeUrl, getBinaryPathInArchive } from './platforms';
import { downloadNodeBinary } from './downloader';
import assets from './assets';

const SENTINEL_FUSE = 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2';   // <- turn the  a magic string on, when node sees it, it goes blob mode(reading a special created section)


function getNodeVersion(versionOverride) {
    if (versionOverride) return versionOverride;
    return process.version.substring(1); // Remove 'v' prefix
}


// function generateConfig(options) {
//     const config = {
//         main: options.main,
//         output: options.blobOutput || 'sea-prep.blob',
//         disableExperimentalSEAWarning: true,
//     };

//     if (options.assets) config.assets = options.assets;

//     // IMPORTANT: For cross-platform builds, disable snapshot and code cache
//     // These are platform-specific and won't work across platforms
//     if (options.crossPlatform) {
//         config.useSnapshot = false;
//         config.useCodeCache = false;
//     } else {
//         if (options.useSnapshot) config.useSnapshot = true;
//         if (options.useCodeCache) config.useCodeCache = true;
//     }

//     const configPath = path.join(options.workDir || '.', 'sea-config.json');
//     fs.writeFileSync(configPath, JSON.stringify(config, null, 2));

//     return configPath;
// }


// per platform config
function generateConfig(options, platformKey, workDir = '.') {
    const blobName = `sea-prep-${platformKey}.blob`;
    const config = {
        main: options.main,
        output: options.blobOutput || blobName,
        disableExperimentalSEAWarning: true,
    };

    // attach assets if provided (assets is an object of key -> absolute path)
    if (options.assets && Object.keys(options.assets).length) {
        config.assets = {};
        for (const [k, v] of Object.entries(options.assets)) {
            // sea-config expects the asset *source path* - we provide absolute paths
            config.assets[k] = v;
        }
    }

    // decide snapshot/codeCache based on whether this platform is the same as build host
    const currentPlatform = getCurrentPlatform();
    const isCross = platformKey !== currentPlatform;

    if (isCross) {
        // cross-platform blob: disable snapshot and code cache (not portable)
        config.useSnapshot = false;
        config.useCodeCache = false;
    } else {
        if (options.useSnapshot) config.useSnapshot = true;
        if (options.useCodeCache) config.useCodeCache = true;
    }

    // write to per-platform config file inside workDir
    const configName = `sea-config-${platformKey}.json`;
    const configPath = resolve(workDir, configName);
    writeFileSync(configPath, JSON.stringify(config, null, 2));
    return { configPath, blobName };
}


function generateBlob(configPath, workDir = '.') {
    console.log('→ Generating blob...');
    execSync(`node --experimental-sea-config ${configPath}`, {
        cwd: workDir,
        stdio: 'inherit'
    });
}


async function getNodeBinaryForPlatform(platformKey, version) {
    const currentPlatform = getCurrentPlatform();

    // if building for current platform, use local binary
    if (platformKey === currentPlatform) {
        console.log('→ Using local Node binary (same platform)');
        return process.execPath;
    }

    // cross-platform: download the target binary
    console.log(`→ Cross-compiling for ${platformKey}`);
    const url = getNodeUrl(version, platformKey);
    const binaryPath = getBinaryPathInArchive(version, platformKey);

    return await downloadNodeBinary(version, platformKey, url, binaryPath);
}


function injectBlob(binaryPath, blobPath, platformKey, workDir = '.') {
    console.log('→ Injecting blob...');

    const platformInfo = PLATFORMS[platformKey];

    let cmd = `npx postject "${binaryPath}" NODE_SEA_BLOB "${blobPath}" --sentinel-fuse ${SENTINEL_FUSE}`;

    // macOS needs additional segment name
    if (platformInfo.platform === 'darwin') {
        cmd += ` --macho-segment-name ${platformInfo.machoSegment}`;
    }

    execSync(cmd, { cwd: workDir, stdio: 'inherit' });
}

/**
 * sign binary (only possible on macOS for macOS binaries)
 */
function signBinary(binaryPath, platformKey) {
    const platformInfo = PLATFORMS[platformKey];
    const currentPlatform = process.platform;

    // Can only sign macOS binaries when running on macOS
    if (platformInfo.platform === 'darwin' && currentPlatform === 'darwin') {
        console.log('→ Signing binary (macOS)...');

        // Remove old signature
        try {
            execSync(`codesign --remove-signature "${binaryPath}"`, { stdio: 'pipe' });
        } catch (e) {
            // Might not have a signature, that's ok
        }

        // Add ad-hoc signature
        try {
            execSync(`codesign --sign - "${binaryPath}"`, { stdio: 'inherit' });
        } catch (e) {
            console.warn('Warning: Could not sign binary');
        }
    } else if (platformInfo.platform === 'darwin' && currentPlatform !== 'darwin') {
        console.log(' Warning: Cannot sign macOS binary on non-macOS system');
        console.log('   Users will need to run: codesign --sign - <binary>');
    }
}

/**
 * Build for a single platform
 */
async function buildForPlatform(options, platformKey) {
    const platformInfo = PLATFORMS[platformKey];
    const version = getNodeVersion(options.nodeVersion);
    const workDir = options.workDir || '.';

    console.log(`\n Building for ${platformKey}...\n`);

    // Determine output name
    let outputName = options.output;
    if (platformInfo.exeExtension && !outputName.endsWith(platformInfo.exeExtension)) {
        outputName += platformInfo.exeExtension;
    }

    const outputPath = resolve(options.workDir || '.', outputName);


    let perPlatformAssets = {};
    if (options.assets) {
        // default assets
        if (options.assets.default) perPlatformAssets = assets.merge(perPlatformAssets, options.assets.default);
        // platform-specific override/add
        if (options.assets[platformKey]) perPlatformAssets = assets.merge(perPlatformAssets, options.assets[platformKey]);
    }

    const { configPath, blobName } = generateConfig({
        main: options.main,
        blobOutput: `sea-prep-${platformKey}.blob`,
        assets: perPlatformAssets,
        useSnapshot: options.useSnapshot,
        useCodeCache: options.useCodeCache
    }, platformKey, workDir);


    generateBlob(configPath, workDir);

    // the blob should now be at workDir/sea-prep-<platform>.blob
    const blobPath = resolve(workDir, `sea-prep-${platformKey}.blob`);


    const sourceBinary = await getNodeBinaryForPlatform(platformKey, version);


    console.log(`→ Copying binary to ${outputPath}...`);
    copyFileSync(sourceBinary, outputPath);


    if (process.platform !== 'win32') {
        chmodSync(outputPath, 0o755);
    }


    injectBlob(outputPath, blobPath, platformKey, options.workDir);

    signBinary(outputPath, platformKey);

    try { unlinkSync(configPath); } catch (e) { /* ignore */ }
    try { unlinkSync(blobPath); } catch (e) { /* ignore */ }

    console.log(`Built: ${outputPath}`);

    return outputPath;
}

/**
 * main build function - supports multiple platforms
 */
async function build(options) {
    const opts = {
        main: options.main || options.script,
        output: options.output,
        workDir: options.workDir || process.cwd(),
        blobOutput: 'sea-prep.blob',
        assets: options.assets,
        useSnapshot: options.useSnapshot,
        useCodeCache: options.useCodeCache,
        nodeVersion: options.nodeVersion,
        targets: options.targets || [getCurrentPlatform()]
    };

    if (!opts.main) throw new Error('Missing required option: main');
    if (!opts.output) throw new Error('Missing required option: output');

    // // mark as cross-platform if any target differs from current
    // const currentPlatform = getCurrentPlatform();
    // opts.crossPlatform = opts.targets.some(t => t !== currentPlatform);

    // // generate config (once for all platforms)
    // console.log('→ Generating SEA config...');
    // const configPath = generateConfig(opts);

    // // generate blob (once for all platforms)
    // generateBlob(configPath, opts.workDir);

    //build for each target platform
    const results = [];
    for (const target of opts.targets) {
        const result = await buildForPlatform(opts, target);
        results.push({ platform: target, path: result });
    }


    // fs.unlinkSync(configPath);
    // fs.unlinkSync(path.resolve(opts.workDir, opts.blobOutput));

    console.log('\nAll builds complete!\n');

    return results;
}

export {
    build,
    buildForPlatform,
    PLATFORMS,
    getCurrentPlatform
};