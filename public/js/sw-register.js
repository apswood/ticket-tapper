/**
 * Registers the service worker and displays a non-intrusive update banner
 * when a newer version installs or takes control of an already-controlled tab.
 */
export function registerServiceWorker() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  const { protocol, hostname } = window.location;
  const isLocal = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
  if (protocol !== 'https:' && !isLocal) return;

  // Record before registration so first-ever install + clients.claim() never triggers a toast.
  const hadController = Boolean(navigator.serviceWorker.controller);
  let activeRegistration = null;
  let reloading = false;
  let sawUpdate = false;
  let bannerShown = false;

  const reloadNow = () => {
    if (reloading) return;
    reloading = true;
    window.location.reload();
  };

  const showUpdateBanner = () => {
    if (bannerShown || typeof document === 'undefined' || !document.body) return;
    if (document.querySelector('.sw-update-banner')) {
      bannerShown = true;
      return;
    }
    bannerShown = true;

    const banner = document.createElement('div');
    banner.className = 'sw-update-banner';
    banner.setAttribute('role', 'status');
    banner.setAttribute('aria-live', 'polite');
    banner.setAttribute('aria-atomic', 'true');

    const text = document.createElement('p');
    text.className = 'sw-update-banner-text';
    text.textContent = 'New fares & app version available.';

    const actions = document.createElement('div');
    actions.className = 'sw-update-banner-actions';

    const reloadBtn = document.createElement('button');
    reloadBtn.type = 'button';
    reloadBtn.className = 'btn primary sw-update-reload';
    reloadBtn.textContent = 'Reload';
    reloadBtn.addEventListener('click', () => {
      if (activeRegistration?.waiting) {
        navigator.serviceWorker.addEventListener('controllerchange', reloadNow, { once: true });
        activeRegistration.waiting.postMessage({ type: 'SKIP_WAITING' });
        setTimeout(reloadNow, 300);
        return;
      }
      reloadNow();
    });

    const dismissBtn = document.createElement('button');
    dismissBtn.type = 'button';
    dismissBtn.className = 'btn ghost sw-update-dismiss';
    dismissBtn.textContent = 'Dismiss';
    dismissBtn.setAttribute('aria-label', 'Dismiss update notification');
    dismissBtn.addEventListener('click', () => {
      banner.remove();
    });

    banner.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') banner.remove();
    });

    actions.append(reloadBtn, dismissBtn);
    banner.append(text, actions);
    document.body.appendChild(banner);
  };

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController && !sawUpdate) return;
    showUpdateBanner();
  });

  const register = () => {
    navigator.serviceWorker
      .register('./sw.js')
      .then((registration) => {
        if (!registration) return;
        activeRegistration = registration;
        if (registration.waiting && navigator.serviceWorker.controller) {
          sawUpdate = true;
          showUpdateBanner();
        }
        registration.addEventListener('updatefound', () => {
          const installing = registration.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              sawUpdate = true;
              showUpdateBanner();
            }
          });
        });
      })
      .catch(() => {
        // Ignore service worker registration errors
      });
  };

  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}
