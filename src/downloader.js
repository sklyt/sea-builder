import { createWriteStream, unlinkSync, mkdirSync, existsSync, chmodSync } from 'fs';
import { join, basename, extname } from 'path';
import { get } from 'https';
import { execSync } from 'child_process';
import { createHash } from 'crypto';

function downloadFile(url, dest) {
    return new Promise((resolve, reject) => {
        const file = createWriteStream(dest);
        
        get(url, (response) => {
            if (response.statusCode === 302 || response.statusCode === 301) {
                // follow redirect
                return downloadFile(response.headers.location, dest)
                    .then(resolve)
                    .catch(reject);
            }
            
            if (response.statusCode !== 200) {
                reject(new Error(`Failed to download: ${response.statusCode}`));
                return;
            }
            
            const total = parseInt(response.headers['content-length'], 10);
            let downloaded = 0;
            
            response.on('data', (chunk) => {
                downloaded += chunk.length;
                const pct = ((downloaded / total) * 100).toFixed(1);
                process.stdout.write(`\r  Downloading: ${pct}%`);
            });
            
            response.pipe(file);
            
            file.on('finish', () => {
                file.close();
                process.stdout.write('\n');
                resolve(dest);
            });
        }).on('error', (err) => {
            unlinkSync(dest);
            reject(err);
        });
    });
}


function extractTarGz(archivePath, extractDir) {
    console.log('  Extracting archive...');
    
    // create extract directory
    mkdirSync(extractDir, { recursive: true });
    
    // extract using tar
    execSync(`tar -xzf "${archivePath}" -C "${extractDir}"`, {
        stdio: 'pipe'
    });
}


function extractZip(archivePath, extractDir) {
    console.log('  Extracting archive...');
    

    mkdirSync(extractDir, { recursive: true });
    

    if (process.platform === 'win32') {
        execSync(`powershell -command "Expand-Archive -Path '${archivePath}' -DestinationPath '${extractDir}'"`, {
            stdio: 'pipe'
        });
    } else {
        // unix: use unzip
        execSync(`unzip -q "${archivePath}" -d "${extractDir}"`, {
            stdio: 'pipe'
        });
    }
}


function getCacheDir() {
    const cacheDir = join(process.cwd(), '.sea-cache');
    mkdirSync(cacheDir, { recursive: true });
    return cacheDir;
}


function getCacheKey(version, platformKey) {
    return createHash('md5')
        .update(`${version}-${platformKey}`)
        .digest('hex')
        .substring(0, 8);
}

/**
 * Download and extract Node binary for a platform
 * Returns path to the extracted node binary
 */
async function downloadNodeBinary(version, platformKey, url, binaryPathInArchive) {
    const cacheDir = getCacheDir();
    const cacheKey = getCacheKey(version, platformKey);
    
    const archiveName = basename(url);
    const archivePath = join(cacheDir, `${cacheKey}-${archiveName}`);
    const extractDir = join(cacheDir, cacheKey);
    const binaryPath = join(extractDir, binaryPathInArchive);
    

    if (existsSync(binaryPath)) {
        console.log(`  Using cached binary: ${binaryPath}`);
        return binaryPath;
    }
    

    console.log(`  Downloading: ${url}`);
    await downloadFile(url, archivePath);
    

    const ext = extname(archiveName);
    if (archiveName.endsWith('.tar.gz')) {
        extractTarGz(archivePath, extractDir);
    } else if (ext === '.zip') {
        extractZip(archivePath, extractDir);
    } else {
        throw new Error(`Unknown archive format: ${archiveName}`);
    }
    

    if (!existsSync(binaryPath)) {
        throw new Error(`Binary not found after extraction: ${binaryPath}`);
    }

    if (process.platform !== 'win32') {
        chmodSync(binaryPath, 0o755);
    }
    

    unlinkSync(archivePath);
    
    return binaryPath;
}

export  {
    downloadFile,
    extractTarGz,
    extractZip,
    downloadNodeBinary,
    getCacheDir
};