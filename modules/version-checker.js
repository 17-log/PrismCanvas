// Version Check Module for PrismCanvas

import { t } from './i18n.js';
import { compareVersions } from './version-utils.js';

// Official GitHub repository for in-app release & update checks.
const GITHUB_REPO = '17-log/PrismCanvas';
const GITHUB_LATEST_RELEASE_URL = GITHUB_REPO
  ? `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`
  : '';
const GITHUB_RELEASES_URL = GITHUB_REPO
  ? `https://github.com/${GITHUB_REPO}/releases/latest`
  : '';

export async function loadVersionInfo() {
  try {
    const manifest = chrome.runtime.getManifest();
    return {
      version: manifest.version,
      manifest
    };
  } catch (error) {
    console.error('Error loading manifest:', error);
    return null;
  }
}

export async function fetchLatestRelease() {
  if (!GITHUB_LATEST_RELEASE_URL) {
    return null;
  }
  let isTransientFailure = true;
  try {
    const response = await fetch(GITHUB_LATEST_RELEASE_URL, {
      headers: {
        'Accept': 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28'
      }
    });
    if (!response.ok) {
      throw new Error(`GitHub fetch error: ${response.status}`);
    }
    isTransientFailure = false;
    const release = await response.json();
    const versionMatch = /^v?(\d+\.\d+\.\d+)$/.exec(release.tag_name ?? '');
    if (!versionMatch || typeof release.html_url !== 'string') {
      throw new Error('GitHub release metadata is invalid');
    }
    const version = versionMatch[1];
    const expectedAssetName = `prismcanvas-${version}-release.zip`;
    const releaseAsset = Array.isArray(release.assets)
      ? release.assets.find((asset) => asset?.name === expectedAssetName)
      : null;
    return {
      version,
      releaseUrl: release.html_url,
      downloadUrl: releaseAsset?.browser_download_url || release.html_url
    };
  } catch (error) {
    if (isTransientFailure) {
      console.warn('Error fetching latest GitHub release:', error);
    } else {
      console.error('Error fetching latest GitHub release:', error);
    }
    return null;
  }
}

export async function checkForUpdates() {
  const localInfo = await loadVersionInfo();
  if (!localInfo) {
    return {
      updateAvailable: false,
      currentVersion: null,
      latestVersion: null,
      releaseUrl: GITHUB_RELEASES_URL,
      downloadUrl: GITHUB_RELEASES_URL,
      error: t('errVersionInfoFailed')
    };
  }

  if (!GITHUB_LATEST_RELEASE_URL) {
    return {
      updateAvailable: false,
      currentVersion: localInfo.version,
      latestVersion: localInfo.version,
      releaseUrl: '',
      downloadUrl: '',
      error: null
    };
  }

  const latestRelease = await fetchLatestRelease();
  if (!latestRelease) {
    return {
      updateAvailable: false,
      currentVersion: localInfo.version,
      latestVersion: null,
      releaseUrl: GITHUB_RELEASES_URL,
      downloadUrl: GITHUB_RELEASES_URL,
      error: t('msgCheckUpdatesFailed')
    };
  }

  const comparison = compareVersions(localInfo.version, latestRelease.version);
  return {
    updateAvailable: comparison < 0,
    currentVersion: localInfo.version,
    latestVersion: latestRelease.version,
    releaseUrl: latestRelease.releaseUrl,
    downloadUrl: latestRelease.downloadUrl,
    error: null
  };
}

export function getReleasesUrl() {
  return GITHUB_RELEASES_URL;
}
