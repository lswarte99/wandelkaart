(() => {
  const cfg = window.WANDELKAART_CONFIG || {};
  const gpxFile = cfg.gpxFile || 'route.gpx';
  const defaultLineColor = cfg.lineColor || '#c2410c';
  const startCenter = cfg.center || [50.795, 5.765];
  const startZoom = cfg.zoom || 11;

  // Hoe hoger het getal, hoe verder je moet inzoomen voor het icoon verschijnt.
  const POI_MIN_ZOOM = {
    'signpost': 9,
    'train-front': 9,
    'landmark': 10,
    'binoculars': 12,
    'bus': 12,
    'bed-double': 12,
    'restaurant': 13,
    'utensils': 13,
    'coffee': 13,
    'church': 13,
    'trees': 13,
    'circle-parking': 13,
    'plug-charging': 14,
    'armchair': 15
  };

  const hudText = document.getElementById('hudText');
  const hudWarn = document.getElementById('hudWarn');
  const rotateBtn = document.getElementById('rotateBtn');
  const gpsBtn = document.getElementById('gpsBtn');

  const map = L.map('map', {
    center: startCenter,
    zoom: startZoom,
    rotate: true,
    rotateControl: false,
    bearing: 0
  });

  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap'
  }).addTo(map);

  const trackGroup = L.layerGroup().addTo(map);
  const poiGroup = L.layerGroup().addTo(map);
  let allPois = [];
  let routeBounds = L.latLngBounds();

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getMinZoom(sym) {
    const key = String(sym || '').trim().toLowerCase();
    if (cfg.poiMinZoom && Object.prototype.hasOwnProperty.call(cfg.poiMinZoom, key)) {
      return cfg.poiMinZoom[key];
    }
    return POI_MIN_ZOOM[key] ?? 13;
  }

  function makeIcon(sym) {
    const iconName = (sym || 'map-pin').trim().toLowerCase();
    const html = `<div class="poi-pin"><i data-lucide="${escapeHtml(iconName)}"></i></div>`;
    return L.divIcon({
      className: 'poi-div-icon',
      html,
      iconSize: [28, 28],
      iconAnchor: [14, 14],
      popupAnchor: [0, -14]
    });
  }

  function updatePoiVisibility() {
    const zoom = map.getZoom();
    poiGroup.clearLayers();

    let visibleCount = 0;
    for (const item of allPois) {
      if (zoom >= item.minZoom) {
        poiGroup.addLayer(item.marker);
        visibleCount += 1;
      }
    }

    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }

    return visibleCount;
  }

  function haversineMeters(a, b) {
    const R = 6371000;
    const toRad = (d) => (d * Math.PI) / 180;
    const dLat = toRad(b[0] - a[0]);
    const dLon = toRad(b[1] - a[1]);
    const lat1 = toRad(a[0]);
    const lat2 = toRad(b[0]);
    const h =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }

  async function loadGpx() {
    try {
      const res = await fetch(gpxFile, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const xmlText = await res.text();
      const doc = new DOMParser().parseFromString(xmlText, 'application/xml');

      if (doc.querySelector('parsererror')) {
        throw new Error('Ongeldige XML in GPX-bestand');
      }

      const tracks = [...doc.querySelectorAll('trk')];
      let totalMeters = 0;

      for (const trk of tracks) {
        const typeColor = trk.querySelector('type')?.textContent?.trim();
        const styleColor = trk.querySelector('extensions gpx_style\\:color, color')?.textContent?.trim();
        const color = typeColor || styleColor || defaultLineColor;

        for (const seg of trk.querySelectorAll('trkseg')) {
          const pts = [...seg.querySelectorAll('trkpt')]
            .map((pt) => [Number(pt.getAttribute('lat')), Number(pt.getAttribute('lon'))])
            .filter(([lat, lon]) => Number.isFinite(lat) && Number.isFinite(lon));

          if (pts.length < 2) continue;

          for (let i = 1; i < pts.length; i += 1) {
            totalMeters += haversineMeters(pts[i - 1], pts[i]);
          }

          const line = L.polyline(pts, {
            color,
            weight: 4,
            opacity: 0.85
          }).addTo(trackGroup);

          routeBounds.extend(line.getBounds());
        }
      }

      const wpts = [...doc.querySelectorAll('wpt')];
      allPois = wpts
        .map((wpt) => {
          const lat = Number(wpt.getAttribute('lat'));
          const lon = Number(wpt.getAttribute('lon'));
          if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;

          const name = wpt.querySelector('name')?.textContent?.trim() || 'POI';
          const desc = wpt.querySelector('desc')?.textContent?.trim() || '';
          const sym = wpt.querySelector('sym')?.textContent?.trim() || 'map-pin';
          const minZoom = getMinZoom(sym);

          const marker = L.marker([lat, lon], { icon: makeIcon(sym) });
          const popupHtml = desc
            ? `<strong>${escapeHtml(name)}</strong><br>${escapeHtml(desc).replace(/\n/g, '<br>')}`
            : `<strong>${escapeHtml(name)}</strong>`;
          marker.bindPopup(popupHtml);

          return { lat, lon, name, sym, minZoom, marker };
        })
        .filter(Boolean);

      const km = (totalMeters / 1000).toFixed(1).replace('.', ',');
      if (hudText) {
        hudText.textContent = `${tracks.length} etappes (${km} km)`;
      }

      if (routeBounds.isValid()) {
        map.fitBounds(routeBounds.pad(0.05));
      }

      updatePoiVisibility();
    } catch (err) {
      if (hudText) hudText.textContent = 'Fout bij laden van route';
      if (hudWarn) hudWarn.textContent = err.message;
      console.error(err);
    }
  }

  map.on('zoomend', updatePoiVisibility);

  let rotateEnabled = true;
  if (rotateBtn) {
    rotateBtn.addEventListener('click', () => {
      rotateEnabled = !rotateEnabled;
      rotateBtn.classList.toggle('active', rotateEnabled);
      if (!rotateEnabled && typeof map.setBearing === 'function') {
        map.setBearing(0);
      }
    });
  }

  let gpsWatchId = null;
  let gpsMarker = null;
  let lastCoords = null;

  if (gpsBtn) {
    gpsBtn.addEventListener('click', () => {
      if (gpsWatchId !== null) {
        navigator.geolocation.clearWatch(gpsWatchId);
        gpsWatchId = null;
        gpsBtn.classList.remove('active');
        if (hudWarn) hudWarn.textContent = '';
        return;
      }

      if (!navigator.geolocation) {
        if (hudWarn) hudWarn.textContent = 'Geen GPS beschikbaar';
        return;
      }

      gpsBtn.classList.add('active');
      gpsWatchId = navigator.geolocation.watchPosition(
        (pos) => {
          const { latitude, longitude, heading } = pos.coords;
          const coords = [latitude, longitude];

          if (!gpsMarker) {
            gpsMarker = L.circleMarker(coords, { radius: 7, weight: 2, fillOpacity: 0.9 }).addTo(map);
          } else {
            gpsMarker.setLatLng(coords);
          }

          if (rotateEnabled && typeof map.setBearing === 'function') {
            let bearing = Number.isFinite(heading) ? heading : null;
            if (bearing === null && lastCoords) {
              const dLon = ((longitude - lastCoords[1]) * Math.PI) / 180;
              const y = Math.sin(dLon) * Math.cos((latitude * Math.PI) / 180);
              const x =
                Math.cos((lastCoords[0] * Math.PI) / 180) * Math.sin((latitude * Math.PI) / 180) -
                Math.sin((lastCoords[0] * Math.PI) / 180) *
                  Math.cos((latitude * Math.PI) / 180) *
                  Math.cos(dLon);
              bearing = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
            }
            if (bearing !== null) {
              map.setBearing(-bearing);
            }
          }

          lastCoords = coords;
          map.panTo(coords);
          if (hudWarn) hudWarn.textContent = '';
        },
        (err) => {
          if (hudWarn) hudWarn.textContent = `GPS: ${err.message}`;
        },
        { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
      );
    });
  }

  loadGpx();
})();
