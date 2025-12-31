import { existsSync, rmSync, mkdirSync, readFileSync, statSync } from 'fs';
import { resolve, basename, extname, dirname } from 'path';
import { build } from './builder';
import assetmanager from "./assets";
import { PLATFORMS, getCurrentPlatform } from './platforms';


const DEFAULTS = {
    name: null,              // Auto-detect from entry filename
    version: null,           // Optional version suffix
    platforms: 'current',    // 'current', 'all', or array
    outDir: './dist',        // Output directory
    assets: null,            // Asset dictionary
    nodeVersion: null,       // Use current Node version
    useCodeCache: false,     // Faster startup (current platform only)
    useSnapshot: false,      // Even faster startup (requires setup)
    clean: false,            // Clean outDir before build
    hooks: {}                // Build lifecycle hooks
};


function resolvePlatforms(platformSpec) {
    if (Array.isArray(platformSpec)) {
        return platformSpec;
    }
    
    if (platformSpec === 'current') {
        return [getCurrentPlatform()];
    }
    
    if (platformSpec === 'all') {
        return Object.keys(PLATFORMS);
    }
    
    throw new Error(`Invalid platform spec: ${platformSpec}`);
}


function normalizeAssets(assets, baseDir) {
    if (!assets) return null;

    const resolvedBase = resolve(baseDir || '.');

    const isPlatformMap = Object.values(assets).some(v => v && typeof v === 'object' && !Array.isArray(v));

    if (!isPlatformMap) {
        // simple flat mapping -> treat as default
        const normalized = {};
        for (const [key, assetPath] of Object.entries(assets)) {
            normalized[key] = resolve(resolvedBase, assetPath);
        }
        return { default: normalized };
    }

    // assets is a platform-map
    const normalized = {};
    for (const [maybePlatform, mapping] of Object.entries(assets)) {
        if (!mapping) continue;
        if (typeof mapping !== 'object' || Array.isArray(mapping)) {
            throw new Error(`Invalid assets mapping for key ${maybePlatform}`);
        }
        const mapOut = {};
        for (const [key, p] of Object.entries(mapping)) {
            mapOut[key] = resolve(resolvedBase, p);
        }
        normalized[maybePlatform] = mapOut;
    }

    // Ensure at least a default exists
    if (!normalized.default) normalized.default = {};

    return normalized;
}

function cleanOutDir(outDir) {
    if (existsSync(outDir)) {
        console.log(`→ Cleaning ${outDir}...`);
        rmSync(outDir, { recursive: true, force: true });
    }
    mkdirSync(outDir, { recursive: true });
}


async function sea(options) {

    const config = { ...DEFAULTS, ...options };
    

    if (!config.entry) {
        throw new Error('Missing required option: entry');
    }
    
    const entryPath = resolve(config.entry);
    if (!existsSync(entryPath)) {
        throw new Error(`Entry file not found: ${entryPath}`);
    }
    

    if (!config.name) {
        config.name = basename(config.entry, extname(config.entry));
    }
    

    const platforms = resolvePlatforms(config.platforms);
    
  
    const outDir = resolve(config.outDir);
    

    if (config.clean) {
        cleanOutDir(outDir);
    } else {
        mkdirSync(outDir, { recursive: true });
    }
    

    const assets = normalizeAssets(config.assets, dirname(entryPath));
    

    const outputName = config.version 
        ? `${config.name}-${config.version}`
        : config.name;
    

    if (config.hooks.beforeBuild) {
        await config.hooks.beforeBuild(config);
    }
    
    // Build
    console.log(`Building ${config.name}${config.version ? ` v${config.version}` : ''}\n`);
    
    const results = await build({
        main: entryPath,
        output: outputName,
        workDir: outDir,
        targets: platforms,
        assets: assets,
        nodeVersion: config.nodeVersion,
        useCodeCache: config.useCodeCache,
        useSnapshot: config.useSnapshot
    });
    

    if (config.hooks.afterBuild) {
        await config.hooks.afterBuild(results, config);
    }
    
    return results;
}


async function release(options) {
    // Try to read version from package.json
    let version = options.version;
    
    if (!version) {
        const pkgPath = resolve('package.json');
        if (existsSync(pkgPath)) {
            const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
            version = pkg.version;
        }
    }
    
    return sea({
        ...options,
        version: version,
        platforms: options.platforms || 'all',
        outDir: options.outDir || `./dist/${version}`,
        clean: true,
        hooks: {
            ...options.hooks,
            afterBuild: async (results, config) => {
      
                console.log('\nRelease Summary\n');
                
                let totalSize = 0;
                results.forEach(r => {
                    const stat = statSync(r.path);
                    const sizeMB = (stat.size / 1024 / 1024).toFixed(2);
                    totalSize += stat.size;
                    
                    console.log(`  ${r.platform.padEnd(15)} ${basename(r.path).padEnd(35)} ${sizeMB.padStart(8)} MB`);
                });
                
                const totalMB = (totalSize / 1024 / 1024).toFixed(2);
                console.log(`\n  Total size: ${totalMB} MB`);
                
                // Call user hook if provided
                if (options.hooks?.afterBuild) {
                    await options.hooks.afterBuild(results, config);
                }
            }
        }
    });
}


async function quick(entryOrOptions) {
    const options = typeof entryOrOptions === 'string'
        ? { entry: entryOrOptions }
        : entryOrOptions;
    
    return sea({
        ...options,
        platforms: 'current',
        outDir: options.outDir || '.',
        clean: false
    });
}


function listPlatforms() {
    console.log('Available platforms:\n');
    
    const current = getCurrentPlatform();
    
    Object.entries(PLATFORMS).forEach(([key, info]) => {
        const isCurrent = key === current ? ' (current)' : '';
        console.log(`  ${key.padEnd(15)} ${info.platform}/${info.arch}${isCurrent}`);
    });
    
    console.log();
}


const _sea = sea;
export { _sea as sea };
const _release = release;
export { _release as release };
const _quick = quick;
export { _quick as quick };
const _listPlatforms = listPlatforms;
export { _listPlatforms as listPlatforms };
const _PLATFORMS = PLATFORMS;
export { _PLATFORMS as PLATFORMS };
export const assets = assetmanager;