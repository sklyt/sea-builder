
// all supported platform/architecture combinations

const PLATFORMS = {
    'linux-x64': {
        platform: 'linux',
        arch: 'x64',
        extension: 'tar.gz',
        binaryName: 'node',
        needsSign: false
    },
    'linux-arm64': {
        platform: 'linux',
        arch: 'arm64',
        extension: 'tar.gz',
        binaryName: 'node',
        needsSign: false
    },
    'darwin-x64': {
        platform: 'darwin',
        arch: 'x64',
        extension: 'tar.gz',
        binaryName: 'node',
        needsSign: true,
        needsRemoveSign: true,
        machoSegment: 'NODE_SEA'
    },
    'darwin-arm64': {
        platform: 'darwin',
        arch: 'arm64',
        extension: 'tar.gz',
        binaryName: 'node',
        needsSign: true,
        needsRemoveSign: true,
        machoSegment: 'NODE_SEA'
    },
    'win-x64': {
        platform: 'win32',
        arch: 'x64',
        extension: 'zip',
        binaryName: 'node.exe',
        needsSign: false, // Optional, skip for simplicity
        exeExtension: '.exe'
    },
    'win-x86': {
        platform: 'win32',
        arch: 'x86',
        extension: 'zip',
        binaryName: 'node.exe',
        needsSign: false,
        exeExtension: '.exe'
    }
};


function getCurrentPlatform() {
    const platform = process.platform === 'win32' ? 'win' : process.platform;
    const arch = process.arch;
    return `${platform}-${arch}`;
}


function getNodeUrl(version, platformKey) {
    const info = PLATFORMS[platformKey];
    if (!info) throw new Error(`Unknown platform: ${platformKey}`);
    
    // Convert platform key back to Node's naming
    // linux-x64 -> node-v22.11.0-linux-x64.tar.gz
    // darwin-arm64 -> node-v22.11.0-darwin-arm64.tar.gz
    // win-x64 -> node-v22.11.0-win-x64.zip
//     Examples:

// https://nodejs.org/dist/v22.11.0/node-v22.11.0-linux-x64.tar.gz
// https://nodejs.org/dist/v22.11.0/node-v22.11.0-darwin-arm64.tar.gz
// https://nodejs.org/dist/v22.11.0/node-v22.11.0-win-x64.zip
    
    const base = `https://nodejs.org/dist/v${version}`;
    const filename = `node-v${version}-${platformKey}.${info.extension}`;
    
    return `${base}/${filename}`;
}


function getBinaryPathInArchive(version, platformKey) {
    const info = PLATFORMS[platformKey];
    
    if (info.extension === 'tar.gz') {
        // tar.gz extracts to: node-v22.11.0-linux-x64/bin/node
        return `node-v${version}-${platformKey}/bin/${info.binaryName}`;
    } else {
        // zip extracts to: node-v22.11.0-win-x64/node.exe
        return `node-v${version}-${platformKey}/${info.binaryName}`;
    }
}

export  {
    PLATFORMS,
    getCurrentPlatform,
    getNodeUrl,
    getBinaryPathInArchive
};