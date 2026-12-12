export const APP_VERSION = '1.5.3';
export const REPO_URL = 'https://github.com/ShantingLiu/pugs-balancer-app';
export const RELEASE_TAG_URL = `${REPO_URL}/releases/tag/v${APP_VERSION}`;
export const RELEASES_URL = `${REPO_URL}/releases`;
const DL_BASE = `${REPO_URL}/releases/download/v${APP_VERSION}`;

export const DOWNLOADS = {
  windowsExe: {
    label: 'Windows installer (.exe)',
    shortLabel: 'Download for Windows',
    meta: 'Windows 10/11 64-bit NSIS setup',
    href: `${DL_BASE}/Swoos.PUGs.Balancer_${APP_VERSION}_x64-setup.exe`,
  },
  windowsMsi: {
    label: 'Windows MSI (.msi)',
    meta: 'Windows 64-bit MSI package',
    href: `${DL_BASE}/Swoos.PUGs.Balancer_${APP_VERSION}_x64_en-US.msi`,
  },
  macArm: {
    label: 'macOS Apple Silicon (.dmg)',
    meta: 'M1, M2, M3, M4 Macs',
    href: `${DL_BASE}/Swoos.PUGs.Balancer_${APP_VERSION}_aarch64.dmg`,
  },
  macIntel: {
    label: 'macOS Intel (.dmg)',
    meta: 'Intel x64 Macs',
    href: `${DL_BASE}/Swoos.PUGs.Balancer_${APP_VERSION}_x64.dmg`,
  },
  linuxDeb: {
    label: 'Linux Debian/Ubuntu (.deb)',
    meta: 'amd64 package',
    href: `${DL_BASE}/Swoos.PUGs.Balancer_${APP_VERSION}_amd64.deb`,
  },
  linuxRpm: {
    label: 'Linux Fedora/RHEL (.rpm)',
    meta: 'x86_64 package',
    href: `${DL_BASE}/Swoos.PUGs.Balancer-${APP_VERSION}-1.x86_64.rpm`,
  },
  linuxAppImage: {
    label: 'Linux AppImage',
    meta: 'Portable amd64 binary',
    href: `${DL_BASE}/Swoos.PUGs.Balancer_${APP_VERSION}_amd64.AppImage`,
  },
} as const;

export const GAME_MODES = [
  {
    mode: 'Stadium 5v5',
    ranks: 'Rookie to Legend',
    heroes: '31 heroes',
    composition: '1T / 2D / 2S',
    checks: 'Flyer vs hitscan parity, one-trick warnings',
  },
  {
    mode: 'Regular 5v5',
    ranks: 'Bronze to Champion',
    heroes: '55 heroes',
    composition: '1T / 2D / 2S',
    checks: 'Role parity, auto Workshop win sync',
  },
  {
    mode: 'Regular 6v6',
    ranks: 'Bronze to Champion',
    heroes: '55 heroes',
    composition: '2T / 2D / 2S',
    checks: 'Role Lock on/off, auto Workshop win sync',
  },
] as const;

export const WORKSHOP_CODES = [
  { mode: 'Regular 5v5', code: 'KS6KEJ' },
  { mode: 'Regular 6v6', code: 'NQ4XK' },
] as const;
