import rootPackage from '../../package.json';

/** Current Sensei release, read from the repository root package.json at build time. */
export const version: string = rootPackage.version;
export const tag = `v${version}`;
export const tarball = `spboyer-sensei-${version}.tgz`;
export const tarballPattern = `spboyer-sensei-${version.replaceAll('.', '\\.')}\\.tgz$`;
export const releaseDownloadBase = `https://github.com/spboyer/sensei/releases/download/${tag}`;
