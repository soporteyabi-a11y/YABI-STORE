import {registerSW} from 'virtual:pwa-register';

declare const __APP_BUILD_VERSION__: string;

const CURRENT_BUILD_VERSION =
  typeof __APP_BUILD_VERSION__ !== 'undefined' ? __APP_BUILD_VERSION__ : 'dev';

const RELOAD_GUARD_KEY = 'yabi_last_auto_update_reload';
const CHECK_THROTTLE_MS = 25_000;
const PERIODIC_CHECK_MS = 90_000;

export interface AutoUpdateOptions {
  shouldDeferReload?: () => boolean;
  onUpdateReady?: (applyNow: () => void) => void;
}

let initialized = false;
let immediateCheckRunner: ((opts?: {forceReload?: boolean}) => Promise<void>) | null = null;

export async function triggerImmediateUpdateCheck(
  options: {forceReload?: boolean} = {}
): Promise<void> {
  if (!immediateCheckRunner || typeof window === 'undefined') return;
  await immediateCheckRunner(options);
}

function canAutoReloadForVersion(targetVersion: string): boolean {
  try {
    const raw = sessionStorage.getItem(RELOAD_GUARD_KEY);
    if (!raw) return true;
    const parsed = JSON.parse(raw) as {version?: string; ts?: number};
    if (
      parsed.version === targetVersion &&
      typeof parsed.ts === 'number' &&
      Date.now() - parsed.ts < 60_000
    ) {
      return false;
    }
  } catch {
    // ignore storage errors
  }
  return true;
}

function markAutoReload(targetVersion: string): void {
  try {
    sessionStorage.setItem(
      RELOAD_GUARD_KEY,
      JSON.stringify({version: targetVersion, ts: Date.now()})
    );
  } catch {
    // ignore storage errors
  }
}

export function initAppAutoUpdate(options: AutoUpdateOptions = {}): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  if (import.meta.env.DEV) {
    return;
  }

  let swRegistration: ServiceWorkerRegistration | null = null;
  let updateExecutor: ((reloadPage?: boolean) => Promise<void>) | null = null;
  let reloadScheduled = false;
  let lastCheckAt = 0;

  const hadInitialController = Boolean(
    'serviceWorker' in navigator && navigator.serviceWorker.controller
  );

  const performReloadNow = async (targetVersion = 'sw') => {
    if (reloadScheduled) return;
    if (!canAutoReloadForVersion(targetVersion)) return;
    reloadScheduled = true;
    markAutoReload(targetVersion);

    try {
      if (updateExecutor) {
        await updateExecutor(true);
      }
    } catch {
      // fallback to standard reload below
    }
    window.location.reload();
  };

  const notifyOrApplyUpdate = (targetVersion: string, forceImmediateReload = false) => {
    if (reloadScheduled) return;
    if (!forceImmediateReload && options.shouldDeferReload?.() && options.onUpdateReady) {
      options.onUpdateReady(() => {
        void performReloadNow(targetVersion);
      });
      return;
    }
    void performReloadNow(targetVersion);
  };

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadInitialController) return;
      notifyOrApplyUpdate(`sw_${Date.now()}`);
    });

    try {
      updateExecutor = registerSW({
        immediate: true,
        onRegisteredSW(_swUrl, registration) {
          if (registration) {
            swRegistration = registration;
            registration.update().catch(() => {});
          }
        },
        onNeedRefresh() {
          notifyOrApplyUpdate(`sw_refresh_${Date.now()}`);
        },
      });
    } catch {
      // Continue with version.json polling even if SW registration fails
    }
  }

  const checkForUpdates = async (force = false, forceReloadOverride = false) => {
    if (!navigator.onLine) return;
    const now = Date.now();
    if (!force && now - lastCheckAt < CHECK_THROTTLE_MS) return;
    lastCheckAt = now;

    if (swRegistration) {
      swRegistration.update().catch(() => {});
    }

    try {
      const resp = await fetch(`/version.json?t=${now}`, {
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          Pragma: 'no-cache',
        },
      });
      if (!resp.ok) return;
      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) return;
      const data = (await resp.json()) as {
        version?: string;
        forceReload?: boolean;
        clientTag?: string;
      };
      const remoteVersion = String(data?.version || '').trim();
      const versionChanged = Boolean(
        remoteVersion &&
          remoteVersion !== 'dev' &&
          remoteVersion !== CURRENT_BUILD_VERSION
      );
      if (!versionChanged && !forceReloadOverride) {
        return;
      }

      if (swRegistration) {
        try {
          await swRegistration.update();
        } catch {
          // ignore
        }
      }

      const mustForceReload = Boolean(forceReloadOverride || data?.forceReload === true);
      notifyOrApplyUpdate(remoteVersion || `forced_${now}`, mustForceReload);
    } catch {
      // offline or transient network error
    }
  };

  immediateCheckRunner = async (opts?: {forceReload?: boolean}) => {
    await checkForUpdates(true, Boolean(opts?.forceReload));
  };

  window.setTimeout(() => {
    void checkForUpdates(true);
  }, 1500);

  const onWake = () => {
    if (document.visibilityState === 'visible') {
      void checkForUpdates(false);
    }
  };

  document.addEventListener('visibilitychange', onWake);
  window.addEventListener('focus', () => void checkForUpdates(false));
  window.addEventListener('online', () => void checkForUpdates(true));
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) {
      void checkForUpdates(true);
    }
  });
  window.setInterval(() => {
    void checkForUpdates(false);
  }, PERIODIC_CHECK_MS);
}
