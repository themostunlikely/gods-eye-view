const TOKEN_KEY = 'odin.appleMapsToken.v1';
const tokenInput = document.querySelector('#map-token');
const saveButton = document.querySelector('#save-token');
const clearButton = document.querySelector('#clear-token');
const status = document.querySelector('#map-status');
const mapElement = document.querySelector('#apple-map');
const mapTypeButtons = [...document.querySelectorAll('[data-map-type]')];
const coordinateForm = document.querySelector('#coordinate-form');
let mapInstance = null;
let mapKitPromise = null;

function setStatus(message) {
  status.textContent = message;
}
function setControlsEnabled(enabled) {
  for (const button of mapTypeButtons) button.disabled = !enabled;
  for (const field of coordinateForm.querySelectorAll('input,button')) field.disabled = !enabled;
}
function tokenLooksLikeJwt(token) {
  return typeof token === 'string' && token.split('.').length === 3 && token.length > 80;
}
function loadMapKit() {
  if (globalThis.mapkit) return Promise.resolve(globalThis.mapkit);
  if (mapKitPromise) return mapKitPromise;
  mapKitPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://cdn.apple-mapkit.com/mk/6/mapkit.core.js';
    script.crossOrigin = 'anonymous';
    script.async = true;
    script.dataset.libraries = 'map,services';
    script.dataset.callback = 'odinAppleMapKitReady';
    script.onerror = () => reject(new Error('Could not load Apple MapKit JS. Check your connection and try again.'));
    globalThis.odinAppleMapKitReady = () => resolve(globalThis.mapkit);
    document.head.append(script);
  }).catch((error) => {
    mapKitPromise = null;
    throw error;
  });
  return mapKitPromise;
}
async function openMap(token) {
  if (!tokenLooksLikeJwt(token)) throw new Error('That token does not look like a MapKit JS token. Check that you copied the complete token.');
  setStatus('Loading Apple MapKit…');
  saveButton.disabled = true;
  try {
    const kit = await loadMapKit();
    kit.addEventListener?.('error', (event) => {
      setStatus('Apple Maps error: ' + (event?.status || 'authorization or service error'));
    });
    kit.init({
      authorizationCallback: (done) => done(token),
      language: 'en',
    });
    if (!mapInstance) {
      mapInstance = new kit.Map(mapElement, {
        mapType: kit.MapType.Standard,
        showsMapTypeControl: false,
        showsCompass: true,
        showsScale: true,
        showsZoomControl: true,
        isRotationEnabled: true,
        colorScheme: kit.ColorScheme.Dark,
      });
    }
    mapElement.querySelector('.map-placeholder')?.remove();
    setControlsEnabled(true);
    setStatus('Apple Maps connected. Reference layer only.');
  } finally {
    saveButton.disabled = false;
  }
}
saveButton.addEventListener('click', async () => {
  const token = tokenInput.value.trim();
  try {
    await openMap(token);
    localStorage.setItem(TOKEN_KEY, token);
    tokenInput.value = '';
  } catch (error) {
    setStatus(error?.message || 'Apple Maps could not be initialized.');
  }
});
clearButton.addEventListener('click', () => {
  localStorage.removeItem(TOKEN_KEY);
  tokenInput.value = '';
  mapInstance?.destroy?.();
  mapInstance = null;
  mapElement.innerHTML = '<div class="map-placeholder"><strong>Apple Maps authorization cleared</strong><span>Add a MapKit JS token above to load the reference map.</span></div>';
  setControlsEnabled(false);
  setStatus('Saved token cleared from this device.');
});
for (const button of mapTypeButtons) {
  button.addEventListener('click', () => {
    if (!mapInstance) return;
    const types = {
      standard: globalThis.mapkit.MapType.Standard,
      satellite: globalThis.mapkit.MapType.Satellite,
      hybrid: globalThis.mapkit.MapType.Hybrid,
    };
    mapInstance.mapType = types[button.dataset.mapType];
    for (const item of mapTypeButtons) item.classList.toggle('selected', item === button);
  });
}
coordinateForm.addEventListener('submit', (event) => {
  event.preventDefault();
  if (!mapInstance) return;
  const latitudeValue = document.querySelector('#latitude').value.trim();
  const longitudeValue = document.querySelector('#longitude').value.trim();
  if (!latitudeValue || !longitudeValue) {
    setStatus('Enter both latitude and longitude.');
    return;
  }
  const lat = Number(latitudeValue);
  const lon = Number(longitudeValue);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    setStatus('Enter a valid latitude (-90 to 90) and longitude (-180 to 180).');
    return;
  }
  mapInstance.region = new globalThis.mapkit.CoordinateRegion(
    new globalThis.mapkit.Coordinate(lat, lon),
    new globalThis.mapkit.CoordinateSpan(5, 5),
  );
  setStatus('Reference view centered on ' + lat.toFixed(4) + ', ' + lon.toFixed(4) + '.');
});
setControlsEnabled(false);
try {
  const saved = localStorage.getItem(TOKEN_KEY);
  if (saved) {
    tokenInput.value = saved;
    openMap(saved).catch((error) => setStatus(error?.message || 'Apple Maps could not be initialized.'));
  }
} catch {
  setStatus('Browser storage is unavailable. Paste a token to connect for this session.');
}
