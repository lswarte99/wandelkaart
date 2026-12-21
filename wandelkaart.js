(function () {
  const config = window.WANDELKAART_CONFIG || {};
  const gpxFile = config.gpxFile || 'route.gpx';
  const defaultLineColor = config.lineColor || '#1E40AF';
  const defaultCenter = config.center || [52.1, 5.1];
  const defaultZoom = config.zoom || 15;
  const mapStyle = config.mapStyle || 'osm';

  const map = L.map('map', {
    minZoom: 8,
    maxZoom: 19,
    zoomControl: false,
    rotate: true,
    touchRotate: false,
    bearing: 0
  }).setView(defaultCenter, defaultZoom);

  if (mapStyle === 'stad') {
    L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
      maxZoom: 19,
      subdomains: 'abcd',
      attribution: '&copy; OpenStreetMap &copy; CARTO'
    }).addTo(map);
  } else {
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap'
    }).addTo(map);
  }

  // Metrische schaalbalk (100 m / 200 m) linksonder
  L.control.scale({ imperial: false, metric: true, position: 'bottomleft' }).addTo(map);

  const hudText = document.getElementById('hudText');
  const hudWarn = document.getElementById('hudWarn');

  const iconAliases = {
    'bushalte': 'bus',
    'halte': 'bus',
    'tram': 'tram-front',
    'trein': 'train-front',
    'station': 'train-front',
    'laadpaal': 'plug-charging',
    'parkeren': 'circle-parking',
    'gebouw': 'landmark',
    'architectuur': 'landmark',
    'museum': 'landmark',
    'kasteel': 'castle',
    'molen': 'fan',
    'kunst': 'palette',
    'beeld': 'palette',
    'kerk': 'church',
    'bibliotheek': 'book-open',
    'brug': 'git-commit-horizontal',
    'haven': 'anchor',
    'schip': 'ship',
    'veer': 'ship',
    'pont': 'ship',
    'hotel': 'bed-double',
    'bankje': 'armchair',
    'rustpunt': 'coffee',
    'park': 'trees',
    'natuur': 'trees',
    'uitzicht': 'binoculars',
    'vogelhut': 'binoculars',
    'foto': 'camera',
    'koffie': 'coffee',
    'horeca': 'utensils',
    'lunch': 'utensils',
    'wegwijzer': 'signpost',
    'start': 'signpost',
    'info': 'info'
  };

  const colorByIcon = {
    'bus': '#0284c7',
    'tram-front': '#0284c7',
    'train-front': '#0284c7',
    'circle-parking': '#1d4ed8',
    'plug-charging': '#059669',
    'anchor': '#0369a1',
    'ship': '#0369a1',
    'landmark': '#991b1b',
    'castle': '#991b1b',
    'fan': '#991b1b',
    'building-2': '#991b1b',
    'palette': '#991b1b',
    'church': '#991b1b',
    'bed-double': '#991b1b',
    'book-open': '#7c3aed',
    'trees': '#15803d',
    'armchair': '#15803d',
    'binoculars': '#15803d',
    'camera': '#15803d',
    'signpost': '#15803d',
    'coffee': '#92400e',
    'utensils': '#92400e',
    'info': '#d97706'
  };

  const turnSymbols = new Set([
    'left', 'right', 'straight',
    'left_slight', 'right_slight',
    'left_sharp', 'right_sharp',
    'u-turn', 'roundabout'
  ]);

  function createPoiIcon(sym) {
    const raw = (sym || '').trim().toLowerCase();
    const iconName = iconAliases[raw] || raw || 'info';
    const bgColor = colorByIcon[iconName] || '#B84A39';

    const wrapper = document.createElement('div');
    wrapper.innerHTML = `<div class="poi-marker" style="background-color: ${bgColor};"><i data-lucide="${iconName}"></i></div>`;
    if (window.lucide) {
      lucide.createIcons({ root: wrapper });
    }

    if (!wrapper.querySelector('svg')) {
      wrapper.innerHTML = `<div class="poi-marker" style="background-color: #B84A39;"><i data-lucide="info"></i></div>`;
      if (window.lucide) {
        lucide.createIcons({ root: wrapper });
      }
    }

    return L.divIcon({
      className: '',
      html: wrapper.innerHTML,
      iconSize: [32, 32],
      iconAnchor: [16, 16],
      popupAnchor: [0, -16]
    });
  }

  // Sluit elke open popup zodra je ergens op de popup-inhoud tikt
  map.on('popupopen', (e) => {
    const popupEl = e.popup.getElement();
    if (!popupEl) return;
    const wrapper = popupEl.querySelector('.leaflet-popup-content-wrapper');
    if (wrapper) {
      wrapper.onclick = () => {
        map.closePopup(e.popup);
      };
    }
  });

  function distanceMeters(lat1, lon1, lat2, lon2) {
    const R = 6371000;
    const toRad = (deg) => deg * Math.PI / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
              Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
              Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function calculateBearing(lat1, lon1, lat2, lon2) {
    const toRad = (deg) => deg * Math.PI / 180;
    const toDeg = (rad) => rad * 180 / Math.PI;
    const y = Math.sin(toRad(lon2 - lon1)) * Math.cos(toRad(lat2));
    const x = Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
              Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(toRad(lon2 - lon1));
    return (toDeg(Math.atan2(y, x)) + 360) % 360;
  }

  function formatKm(meters) {
    const km = (meters / 1000).toFixed(1).replace('.', ',');
    return `${km} km`;
  }

  let tracksData = [];
  let totalAllRoutesMeters = 0;
  let activeTrackIdx = 0;
  let lastMatchedPointIdx = 0;

  function setDefaultHudText() {
    if (!hudText || totalAllRoutesMeters <= 0) return;
    if (tracksData.length > 1) {
      hudText.textContent = `${tracksData.length} etappes (${formatKm(totalAllRoutesMeters)})`;
    } else {
      hudText.textContent = `Route: ${formatKm(totalAllRoutesMeters)}`;
    }
  }

  fetch(gpxFile)
    .then(res => res.text())
    .then(xmlText => {
      const parser = new DOMParser();
      const xmlDoc = parser.parseFromString(xmlText, 'text/xml');

      // 1. POI's (<wpt>) op de kaart zetten
      const waypoints = xmlDoc.querySelectorAll('wpt');
      waypoints.forEach(wpt => {
        const lat = parseFloat(wpt.getAttribute('lat'));
        const lon = parseFloat(wpt.getAttribute('lon'));
        const nameEl = wpt.querySelector('name');
        const descEl = wpt.querySelector('desc');
        const symEl = wpt.querySelector('sym');

        const name = nameEl ? nameEl.textContent.trim() : '';
        const desc = descEl ? descEl.textContent.trim() : '';
        const sym = symEl ? symEl.textContent.trim().toLowerCase() : '';

        if (!name || turnSymbols.has(sym) || turnSymbols.has(name.toLowerCase())) {
          return;
        }

        const marker = L.marker([lat, lon], {
          icon: createPoiIcon(sym),
          alt: ''
        }).addTo(map);

        const formattedDesc = desc.replace(/\n/g, '<br>');
        marker.bindPopup(
          `<div style="max-width: 260px; line-height: 1.45;">
            <strong style="color: #111827; font-size: 15px;">${name}</strong>
            ${formattedDesc ? `<p style="margin: 6px 0 0 0; font-size: 13.5px; color: #333;">${formattedDesc}</p>` : ''}
          </div>`,
          {
            autoPanPaddingTopLeft: [20, 76],
            autoPanPaddingBottomRight: [24, 90]
          }
        );
      });

      // 2. Alle tracks/etappes (<trk>) inlezen en tekenen in hun eigen kleur
      const trkElements = xmlDoc.querySelectorAll('trk');
      const allBounds = L.latLngBounds([]);

      trkElements.forEach((trk, idx) => {
        const nameEl = trk.querySelector('name');
        const typeEl = trk.querySelector('type');
        const trackName = nameEl ? nameEl.textContent.trim() : `Etappe ${idx + 1}`;
        const rawColor = typeEl ? typeEl.textContent.trim() : '';
        const strokeColor = /^#[0-9A-Fa-f]{6}$/.test(rawColor) ? rawColor : defaultLineColor;

        const trkpts = trk.querySelectorAll('trkpt');
        const points = Array.from(trkpts).map(pt => ({
          lat: parseFloat(pt.getAttribute('lat')),
          lon: parseFloat(pt.getAttribute('lon'))
        }));

        if (points.length > 1) {
          const latlngs = points.map(p => [p.lat, p.lon]);
          const poly = L.polyline(latlngs, {
            color: strokeColor,
            weight: 5,
            opacity: 0.85,
            lineCap: 'round'
          }).addTo(map);

          if (trkElements.length > 1) {
            poly.bindPopup(`<strong>${trackName}</strong>`, {
              autoPanPaddingTopLeft: [20, 76],
              autoPanPaddingBottomRight: [24, 90]
            });
          }

          allBounds.extend(poly.getBounds());

          const remaining = new Array(points.length).fill(0);
          let acc = 0;
          for (let i = points.length - 2; i >= 0; i--) {
            acc += distanceMeters(
              points[i].lat, points[i].lon,
              points[i + 1].lat, points[i + 1].lon
            );
            remaining[i] = acc;
          }

          tracksData.push({
            name: trackName,
            points: points,
            remaining: remaining,
            totalMeters: acc
          });
          totalAllRoutesMeters += acc;
        }
      });

      if (allBounds.isValid()) {
        map.fitBounds(allBounds, { padding: [35, 35] });
      }
      setDefaultHudText();
    });

  function updateRemainingDistance(lat, lng) {
    if (tracksData.length === 0 || !hudText) return;

    let currentTrack = tracksData[activeTrackIdx] || tracksData[0];
    let bestPtIdx = lastMatchedPointIdx;
    let bestDist = Infinity;

    const searchStart = Math.max(0, lastMatchedPointIdx - 5);
    const searchEnd = Math.min(currentTrack.points.length - 1, lastMatchedPointIdx + 45);

    for (let i = searchStart; i <= searchEnd; i++) {
      const d = distanceMeters(lat, lng, currentTrack.points[i].lat, currentTrack.points[i].lon);
      if (d < bestDist) {
        bestDist = d;
        bestPtIdx = i;
      }
    }

    if (bestDist > 250) {
      tracksData.forEach((trk, tIdx) => {
        for (let i = 0; i < trk.points.length; i++) {
          const d = distanceMeters(lat, lng, trk.points[i].lat, trk.points[i].lon);
          if (d < bestDist) {
            bestDist = d;
            bestPtIdx = i;
            activeTrackIdx = tIdx;
            currentTrack = trk;
          }
        }
      });
    }

    lastMatchedPointIdx = bestPtIdx;
    const metersLeft = currentTrack.remaining[bestPtIdx] + (bestDist > 25 ? bestDist : 0);

    if (metersLeft < 40 && bestPtIdx >= currentTrack.points.length - 3) {
      hudText.textContent = tracksData.length > 1 ? 'Einde etappe bereikt' : 'Bestemming bereikt';
    } else {
      hudText.textContent = `Nog ${formatKm(metersLeft)}`;
    }
  }

  const btn = document.getElementById('gpsBtn');
  const rotateBtn = document.getElementById('rotateBtn');
  const compassIcon = document.getElementById('compassIcon');

  // Kompasnaald opbouwen met rode noordpunt en witte zuidhelft
  if (compassIcon) {
    compassIcon.innerHTML = `
      <circle cx="12" cy="12" r="9.5" />
      <polygon points="12,3.5 15.2,12 12,12" fill="#dc2626" stroke="none" />
      <polygon points="12,3.5 8.8,12 12,12" fill="#ef4444" stroke="none" />
      <polygon points="12,20.5 15.2,12 8.8,12" fill="#ffffff" stroke="#111827" stroke-width="1" stroke-linejoin="round" />
      <circle cx="12" cy="12" r="1.4" fill="#111827" stroke="none" />
    `;
  }

  let watchId = null;
  let userMarker = null;
  let isFollowing = false;
  let headingUp = true;
  let isZooming = false;
  let lastLat = null;
  let lastLng = null;
  let lastHeading = 0;

  function applyOrientationAndPosition() {
    if (lastLat === null || lastLng === null) return;

    const arrowEl = document.getElementById('gpsArrowSvg');

    if (headingUp && isFollowing) {
      map.setBearing(-lastHeading);
      compassIcon.style.transform = `rotate(${-Math.round(lastHeading)}deg)`;
      if (arrowEl) {
        arrowEl.style.transform = 'rotate(0deg)';
      }
    } else {
      map.setBearing(0);
      compassIcon.style.transform = 'rotate(0deg)';
      if (arrowEl) {
        arrowEl.style.transform = `rotate(${Math.round(lastHeading)}deg)`;
      }
    }

    if (isFollowing && !isZooming) {
      map.setView([lastLat, lastLng], map.getZoom(), { animate: true, duration: 0.35 });
    }
  }

  function updateGps(pos) {
    const lat = pos.coords.latitude;
    const lng = pos.coords.longitude;
    const accuracy = pos.coords.accuracy || 0;

    if (hudWarn) {
      hudWarn.textContent = accuracy > 35 ? `(±${Math.round(accuracy)}m)` : '';
    }

    if (pos.coords.heading !== null && !isNaN(pos.coords.heading) && pos.coords.speed > 0.4) {
      lastHeading = pos.coords.heading;
    } else if (lastLat !== null && lastLng !== null) {
      if (distanceMeters(lastLat, lastLng, lat, lng) >= 3) {
        lastHeading = calculateBearing(lastLat, lastLng, lat, lng);
      }
    }

    lastLat = lat;
    lastLng = lng;

    if (!userMarker) {
      const arrowIcon = L.divIcon({
        className: '',
        html: `
          <div class="gps-arrow-wrapper">
            <div class="gps-ring"></div>
            <svg id="gpsArrowSvg" class="gps-arrow" viewBox="0 0 24 24">
              <polygon points="12,2 21,21 12,16.5 3,21" fill="#2563eb" stroke="#ffffff" stroke-width="2" stroke-linejoin="round"/>
            </svg>
          </div>
        `,
        iconSize: [36, 36],
        iconAnchor: [18, 18]
      });
      userMarker = L.marker([lat, lng], { icon: arrowIcon, zIndexOffset: 1000, alt: '' }).addTo(map);
    } else {
      userMarker.setLatLng([lat, lng]);
    }

    updateRemainingDistance(lat, lng);
    applyOrientationAndPosition();
  }

  map.on('zoomstart', () => {
    isZooming = true;
  });

  map.on('zoomend', () => {
    isZooming = false;
    if (watchId !== null && isFollowing && lastLat !== null) {
      map.setView([lastLat, lastLng], map.getZoom(), { animate: false });
    }
  });

  map.on('dragstart', () => {
    if (watchId !== null && isFollowing && !isZooming) {
      isFollowing = false;
      btn.classList.remove('following');
      btn.classList.add('paused');
    }
  });

  rotateBtn.addEventListener('click', () => {
    headingUp = !headingUp;
    rotateBtn.classList.toggle('active', headingUp);
    applyOrientationAndPosition();
  });

  btn.addEventListener('click', () => {
    if (watchId === null) {
      btn.classList.add('searching');
      isFollowing = true;

      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          const firstFix = btn.classList.contains('searching');
          btn.classList.remove('searching');
          if (isFollowing) {
            btn.classList.add('following');
          }
          updateGps(pos);

          if (firstFix) {
            map.setView([pos.coords.latitude, pos.coords.longitude], 16);
          }
        },
        (err) => {
          alert('Geen satelliet-GPS fix: ' + err.message);
          btn.classList.remove('searching', 'following', 'paused');
          watchId = null;
        },
        {
          enableHighAccuracy: true,
          timeout: 15000,
          maximumAge: 0
        }
      );
    } else if (!isFollowing) {
      isFollowing = true;
      btn.classList.remove('paused');
      btn.classList.add('following');
      applyOrientationAndPosition();
    } else {
      navigator.geolocation.clearWatch(watchId);
      watchId = null;
      isFollowing = false;
      btn.classList.remove('following', 'paused');
      map.setBearing(0);
      compassIcon.style.transform = 'rotate(0deg)';
      if (hudWarn) hudWarn.textContent = '';
      setDefaultHudText();
      if (userMarker) {
        map.removeLayer(userMarker);
        userMarker = null;
      }
    }
  });
})();(function () {
  const config = window.WANDELKAART_CONFIG || {};
  const gpxFile = config.gpxFile || 'route.gpx';
  const defaultLineColor = config.lineColor || '#1E40AF';
  const defaultCenter = config.center || [52.1, 5.1];
  const defaultZoom = config.zoom || 15;
  const mapStyle = config.mapStyle || 'osm';

  const map = L.map('map', {
    minZoom: 8,
    maxZoom: 19,
    zoomControl: false,
    rotate: true,
    touchRotate: false,
    bearing: 0
  }).setView(defaultCenter, defaultZoom);

  if (mapStyle === 'stad') {
    L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
      maxZoom: 19,
      subdomains: 'abcd',
      attribution: '&copy; OpenStreetMap &copy; CARTO'
    }).addTo(map);
  } else {
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap'
    }).addTo(map);
  }

  // Metrische schaalbalk (100 m / 200 m) linksonder
  L.control.scale({ imperial: false, metric: true, position: 'bottomleft' }).addTo(map);

  const hudText = document.getElementById('hudText');
  const hudWarn = document.getElementById('hudWarn');

  const iconAliases = {
    'bushalte': 'bus',
    'halte': 'bus',
    'tram': 'tram-front',
    'trein': 'train-front',
    'station': 'train-front',
    'laadpaal': 'plug-charging',
    'parkeren': 'circle-parking',
    'gebouw': 'landmark',
    'architectuur': 'landmark',
    'museum': 'landmark',
    'kasteel': 'castle',
    'molen': 'fan',
    'kunst': 'palette',
    'beeld': 'palette',
    'kerk': 'church',
    'bibliotheek': 'book-open',
    'brug': 'git-commit-horizontal',
    'haven': 'anchor',
    'schip': 'ship',
    'veer': 'ship',
    'pont': 'ship',
    'hotel': 'bed-double',
    'bankje': 'armchair',
    'rustpunt': 'coffee',
    'park': 'trees',
    'natuur': 'trees',
    'uitzicht': 'binoculars',
    'vogelhut': 'binoculars',
    'foto': 'camera',
    'koffie': 'coffee',
    'horeca': 'utensils',
    'lunch': 'utensils',
    'wegwijzer': 'signpost',
    'start': 'signpost',
    'info': 'info'
  };

  const colorByIcon = {
    'bus': '#0284c7',
    'tram-front': '#0284c7',
    'train-front': '#0284c7',
    'circle-parking': '#1d4ed8',
    'plug-charging': '#059669',
    'anchor': '#0369a1',
    'ship': '#0369a1',
    'landmark': '#991b1b',
    'castle': '#991b1b',
    'fan': '#991b1b',
    'building-2': '#991b1b',
    'palette': '#991b1b',
    'church': '#991b1b',
    'bed-double': '#991b1b',
    'book-open': '#7c3aed',
    'trees': '#15803d',
    'armchair': '#15803d',
    'binoculars': '#15803d',
    'camera': '#15803d',
    'signpost': '#15803d',
    'coffee': '#92400e',
    'utensils': '#92400e',
    'info': '#d97706'
  };

  const turnSymbols = new Set([
    'left', 'right', 'straight',
    'left_slight', 'right_slight',
    'left_sharp', 'right_sharp',
    'u-turn', 'roundabout'
  ]);

  function createPoiIcon(sym) {
    const raw = (sym || '').trim().toLowerCase();
    const iconName = iconAliases[raw] || raw || 'info';
    const bgColor = colorByIcon[iconName] || '#B84A39';

    const wrapper = document.createElement('div');
    wrapper.innerHTML = `<div class="poi-marker" style="background-color: ${bgColor};"><i data-lucide="${iconName}"></i></div>`;
    if (window.lucide) {
      lucide.createIcons({ root: wrapper });
    }

    if (!wrapper.querySelector('svg')) {
      wrapper.innerHTML = `<div class="poi-marker" style="background-color: #B84A39;"><i data-lucide="info"></i></div>`;
      if (window.lucide) {
        lucide.createIcons({ root: wrapper });
      }
    }

    return L.divIcon({
      className: '',
      html: wrapper.innerHTML,
      iconSize: [32, 32],
      iconAnchor: [16, 16],
      popupAnchor: [0, -16]
    });
  }

  // Sluit elke open popup zodra je ergens op de popup-inhoud tikt
  map.on('popupopen', (e) => {
    const popupEl = e.popup.getElement();
    if (!popupEl) return;
    const wrapper = popupEl.querySelector('.leaflet-popup-content-wrapper');
    if (wrapper) {
      wrapper.onclick = () => {
        map.closePopup(e.popup);
      };
    }
  });

  function distanceMeters(lat1, lon1, lat2, lon2) {
    const R = 6371000;
    const toRad = (deg) => deg * Math.PI / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
              Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
              Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function calculateBearing(lat1, lon1, lat2, lon2) {
    const toRad = (deg) => deg * Math.PI / 180;
    const toDeg = (rad) => rad * 180 / Math.PI;
    const y = Math.sin(toRad(lon2 - lon1)) * Math.cos(toRad(lat2));
    const x = Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
              Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(toRad(lon2 - lon1));
    return (toDeg(Math.atan2(y, x)) + 360) % 360;
  }

  function formatKm(meters) {
    const km = (meters / 1000).toFixed(1).replace('.', ',');
    return `${km} km`;
  }

  let tracksData = [];
  let totalAllRoutesMeters = 0;
  let activeTrackIdx = 0;
  let lastMatchedPointIdx = 0;

  function setDefaultHudText() {
    if (!hudText || totalAllRoutesMeters <= 0) return;
    if (tracksData.length > 1) {
      hudText.textContent = `${tracksData.length} etappes (${formatKm(totalAllRoutesMeters)})`;
    } else {
      hudText.textContent = `Route: ${formatKm(totalAllRoutesMeters)}`;
    }
  }

  fetch(gpxFile)
    .then(res => res.text())
    .then(xmlText => {
      const parser = new DOMParser();
      const xmlDoc = parser.parseFromString(xmlText, 'text/xml');

      // 1. POI's (<wpt>) op de kaart zetten
      const waypoints = xmlDoc.querySelectorAll('wpt');
      waypoints.forEach(wpt => {
        const lat = parseFloat(wpt.getAttribute('lat'));
        const lon = parseFloat(wpt.getAttribute('lon'));
        const nameEl = wpt.querySelector('name');
        const descEl = wpt.querySelector('desc');
        const symEl = wpt.querySelector('sym');

        const name = nameEl ? nameEl.textContent.trim() : '';
        const desc = descEl ? descEl.textContent.trim() : '';
        const sym = symEl ? symEl.textContent.trim().toLowerCase() : '';

        if (!name || turnSymbols.has(sym) || turnSymbols.has(name.toLowerCase())) {
          return;
        }

        const marker = L.marker([lat, lon], {
          icon: createPoiIcon(sym),
          alt: ''
        }).addTo(map);

        const formattedDesc = desc.replace(/\n/g, '<br>');
        marker.bindPopup(
          `<div style="max-width: 260px; line-height: 1.45;">
            <strong style="color: #111827; font-size: 15px;">${name}</strong>
            ${formattedDesc ? `<p style="margin: 6px 0 0 0; font-size: 13.5px; color: #333;">${formattedDesc}</p>` : ''}
          </div>`,
          {
            autoPanPaddingTopLeft: [20, 76],
            autoPanPaddingBottomRight: [24, 90]
          }
        );
      });

      // 2. Alle tracks/etappes (<trk>) inlezen en tekenen in hun eigen kleur
      const trkElements = xmlDoc.querySelectorAll('trk');
      const allBounds = L.latLngBounds([]);

      trkElements.forEach((trk, idx) => {
        const nameEl = trk.querySelector('name');
        const typeEl = trk.querySelector('type');
        const trackName = nameEl ? nameEl.textContent.trim() : `Etappe ${idx + 1}`;
        const rawColor = typeEl ? typeEl.textContent.trim() : '';
        const strokeColor = /^#[0-9A-Fa-f]{6}$/.test(rawColor) ? rawColor : defaultLineColor;

        const trkpts = trk.querySelectorAll('trkpt');
        const points = Array.from(trkpts).map(pt => ({
          lat: parseFloat(pt.getAttribute('lat')),
          lon: parseFloat(pt.getAttribute('lon'))
        }));

        if (points.length > 1) {
          const latlngs = points.map(p => [p.lat, p.lon]);
          const poly = L.polyline(latlngs, {
            color: strokeColor,
            weight: 5,
            opacity: 0.85,
            lineCap: 'round'
          }).addTo(map);

          if (trkElements.length > 1) {
            poly.bindPopup(`<strong>${trackName}</strong>`, {
              autoPanPaddingTopLeft: [20, 76],
              autoPanPaddingBottomRight: [24, 90]
            });
          }

          allBounds.extend(poly.getBounds());

          const remaining = new Array(points.length).fill(0);
          let acc = 0;
          for (let i = points.length - 2; i >= 0; i--) {
            acc += distanceMeters(
              points[i].lat, points[i].lon,
              points[i + 1].lat, points[i + 1].lon
            );
            remaining[i] = acc;
          }

          tracksData.push({
            name: trackName,
            points: points,
            remaining: remaining,
            totalMeters: acc
          });
          totalAllRoutesMeters += acc;
        }
      });

      if (allBounds.isValid()) {
        map.fitBounds(allBounds, { padding: [35, 35] });
      }
      setDefaultHudText();
    });

  function updateRemainingDistance(lat, lng) {
    if (tracksData.length === 0 || !hudText) return;

    let currentTrack = tracksData[activeTrackIdx] || tracksData[0];
    let bestPtIdx = lastMatchedPointIdx;
    let bestDist = Infinity;

    const searchStart = Math.max(0, lastMatchedPointIdx - 5);
    const searchEnd = Math.min(currentTrack.points.length - 1, lastMatchedPointIdx + 45);

    for (let i = searchStart; i <= searchEnd; i++) {
      const d = distanceMeters(lat, lng, currentTrack.points[i].lat, currentTrack.points[i].lon);
      if (d < bestDist) {
        bestDist = d;
        bestPtIdx = i;
      }
    }

    if (bestDist > 250) {
      tracksData.forEach((trk, tIdx) => {
        for (let i = 0; i < trk.points.length; i++) {
          const d = distanceMeters(lat, lng, trk.points[i].lat, trk.points[i].lon);
          if (d < bestDist) {
            bestDist = d;
            bestPtIdx = i;
            activeTrackIdx = tIdx;
            currentTrack = trk;
          }
        }
      });
    }

    lastMatchedPointIdx = bestPtIdx;
    const metersLeft = currentTrack.remaining[bestPtIdx] + (bestDist > 25 ? bestDist : 0);

    if (metersLeft < 40 && bestPtIdx >= currentTrack.points.length - 3) {
      hudText.textContent = tracksData.length > 1 ? 'Einde etappe bereikt' : 'Bestemming bereikt';
    } else {
      hudText.textContent = `Nog ${formatKm(metersLeft)}`;
    }
  }

  const btn = document.getElementById('gpsBtn');
  const rotateBtn = document.getElementById('rotateBtn');
  const compassIcon = document.getElementById('compassIcon');

  // Kompasnaald opbouwen met rode noordpunt en witte zuidhelft
  if (compassIcon) {
    compassIcon.innerHTML = `
      <circle cx="12" cy="12" r="9.5" />
      <polygon points="12,3.5 15.2,12 12,12" fill="#dc2626" stroke="none" />
      <polygon points="12,3.5 8.8,12 12,12" fill="#ef4444" stroke="none" />
      <polygon points="12,20.5 15.2,12 8.8,12" fill="#ffffff" stroke="#111827" stroke-width="1" stroke-linejoin="round" />
      <circle cx="12" cy="12" r="1.4" fill="#111827" stroke="none" />
    `;
  }

  let watchId = null;
  let userMarker = null;
  let isFollowing = false;
  let headingUp = true;
  let isZooming = false;
  let lastLat = null;
  let lastLng = null;
  let lastHeading = 0;

  function applyOrientationAndPosition() {
    if (lastLat === null || lastLng === null) return;

    const arrowEl = document.getElementById('gpsArrowSvg');

    if (headingUp && isFollowing) {
      map.setBearing(-lastHeading);
      compassIcon.style.transform = `rotate(${-Math.round(lastHeading)}deg)`;
      if (arrowEl) {
        arrowEl.style.transform = 'rotate(0deg)';
      }
    } else {
      map.setBearing(0);
      compassIcon.style.transform = 'rotate(0deg)';
      if (arrowEl) {
        arrowEl.style.transform = `rotate(${Math.round(lastHeading)}deg)`;
      }
    }

    if (isFollowing && !isZooming) {
      map.setView([lastLat, lastLng], map.getZoom(), { animate: true, duration: 0.35 });
    }
  }

  function updateGps(pos) {
    const lat = pos.coords.latitude;
    const lng = pos.coords.longitude;
    const accuracy = pos.coords.accuracy || 0;

    if (hudWarn) {
      hudWarn.textContent = accuracy > 35 ? `(±${Math.round(accuracy)}m)` : '';
    }

    if (pos.coords.heading !== null && !isNaN(pos.coords.heading) && pos.coords.speed > 0.4) {
      lastHeading = pos.coords.heading;
    } else if (lastLat !== null && lastLng !== null) {
      if (distanceMeters(lastLat, lastLng, lat, lng) >= 3) {
        lastHeading = calculateBearing(lastLat, lastLng, lat, lng);
      }
    }

    lastLat = lat;
    lastLng = lng;

    if (!userMarker) {
      const arrowIcon = L.divIcon({
        className: '',
        html: `
          <div class="gps-arrow-wrapper">
            <div class="gps-ring"></div>
            <svg id="gpsArrowSvg" class="gps-arrow" viewBox="0 0 24 24">
              <polygon points="12,2 21,21 12,16.5 3,21" fill="#2563eb" stroke="#ffffff" stroke-width="2" stroke-linejoin="round"/>
            </svg>
          </div>
        `,
        iconSize: [36, 36],
        iconAnchor: [18, 18]
      });
      userMarker = L.marker([lat, lng], { icon: arrowIcon, zIndexOffset: 1000, alt: '' }).addTo(map);
    } else {
      userMarker.setLatLng([lat, lng]);
    }

    updateRemainingDistance(lat, lng);
    applyOrientationAndPosition();
  }

  map.on('zoomstart', () => {
    isZooming = true;
  });

  map.on('zoomend', () => {
    isZooming = false;
    if (watchId !== null && isFollowing && lastLat !== null) {
      map.setView([lastLat, lastLng], map.getZoom(), { animate: false });
    }
  });

  map.on('dragstart', () => {
    if (watchId !== null && isFollowing && !isZooming) {
      isFollowing = false;
      btn.classList.remove('following');
      btn.classList.add('paused');
    }
  });

  rotateBtn.addEventListener('click', () => {
    headingUp = !headingUp;
    rotateBtn.classList.toggle('active', headingUp);
    applyOrientationAndPosition();
  });

  btn.addEventListener('click', () => {
    if (watchId === null) {
      btn.classList.add('searching');
      isFollowing = true;

      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          const firstFix = btn.classList.contains('searching');
          btn.classList.remove('searching');
          if (isFollowing) {
            btn.classList.add('following');
          }
          updateGps(pos);

          if (firstFix) {
            map.setView([pos.coords.latitude, pos.coords.longitude], 16);
          }
        },
        (err) => {
          alert('Geen satelliet-GPS fix: ' + err.message);
          btn.classList.remove('searching', 'following', 'paused');
          watchId = null;
        },
        {
          enableHighAccuracy: true,
          timeout: 15000,
          maximumAge: 0
        }
      );
    } else if (!isFollowing) {
      isFollowing = true;
      btn.classList.remove('paused');
      btn.classList.add('following');
      applyOrientationAndPosition();
    } else {
      navigator.geolocation.clearWatch(watchId);
      watchId = null;
      isFollowing = false;
      btn.classList.remove('following', 'paused');
      map.setBearing(0);
      compassIcon.style.transform = 'rotate(0deg)';
      if (hudWarn) hudWarn.textContent = '';
      setDefaultHudText();
      if (userMarker) {
        map.removeLayer(userMarker);
        userMarker = null;
      }
    }
  });
})();(function () {
  const config = window.WANDELKAART_CONFIG || {};
  const gpxFile = config.gpxFile || 'route.gpx';
  const defaultLineColor = config.lineColor || '#1E40AF';
  const defaultCenter = config.center || [52.1, 5.1];
  const defaultZoom = config.zoom || 15;
  const mapStyle = config.mapStyle || 'osm';

  const map = L.map('map', {
    minZoom: 8,
    maxZoom: 19,
    zoomControl: false,
    rotate: true,
    touchRotate: false,
    bearing: 0
  }).setView(defaultCenter, defaultZoom);

  if (mapStyle === 'stad') {
    L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
      maxZoom: 19,
      subdomains: 'abcd',
      attribution: '&copy; OpenStreetMap &copy; CARTO'
    }).addTo(map);
  } else {
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap'
    }).addTo(map);
  }

  // Metrische schaalbalk (100 m / 200 m) linksonder
  L.control.scale({ imperial: false, metric: true, position: 'bottomleft' }).addTo(map);

  const hudText = document.getElementById('hudText');
  const hudWarn = document.getElementById('hudWarn');

  const iconAliases = {
    'bushalte': 'bus',
    'halte': 'bus',
    'tram': 'tram-front',
    'trein': 'train-front',
    'station': 'train-front',
    'laadpaal': 'plug-charging',
    'parkeren': 'circle-parking',
    'gebouw': 'landmark',
    'architectuur': 'landmark',
    'museum': 'landmark',
    'kasteel': 'castle',
    'molen': 'fan',
    'kunst': 'palette',
    'beeld': 'palette',
    'kerk': 'church',
    'bibliotheek': 'book-open',
    'brug': 'git-commit-horizontal',
    'haven': 'anchor',
    'schip': 'ship',
    'veer': 'ship',
    'pont': 'ship',
    'hotel': 'bed-double',
    'bankje': 'armchair',
    'rustpunt': 'coffee',
    'park': 'trees',
    'natuur': 'trees',
    'uitzicht': 'binoculars',
    'vogelhut': 'binoculars',
    'foto': 'camera',
    'koffie': 'coffee',
    'horeca': 'utensils',
    'lunch': 'utensils',
    'wegwijzer': 'signpost',
    'start': 'signpost',
    'info': 'info'
  };

  const colorByIcon = {
    'bus': '#0284c7',
    'tram-front': '#0284c7',
    'train-front': '#0284c7',
    'circle-parking': '#1d4ed8',
    'plug-charging': '#059669',
    'anchor': '#0369a1',
    'ship': '#0369a1',
    'landmark': '#991b1b',
    'castle': '#991b1b',
    'fan': '#991b1b',
    'building-2': '#991b1b',
    'palette': '#991b1b',
    'church': '#991b1b',
    'bed-double': '#991b1b',
    'book-open': '#7c3aed',
    'trees': '#15803d',
    'armchair': '#15803d',
    'binoculars': '#15803d',
    'camera': '#15803d',
    'signpost': '#15803d',
    'coffee': '#92400e',
    'utensils': '#92400e',
    'info': '#d97706'
  };

  const turnSymbols = new Set([
    'left', 'right', 'straight',
    'left_slight', 'right_slight',
    'left_sharp', 'right_sharp',
    'u-turn', 'roundabout'
  ]);

  function createPoiIcon(sym) {
    const raw = (sym || '').trim().toLowerCase();
    const iconName = iconAliases[raw] || raw || 'info';
    const bgColor = colorByIcon[iconName] || '#B84A39';

    const wrapper = document.createElement('div');
    wrapper.innerHTML = `<div class="poi-marker" style="background-color: ${bgColor};"><i data-lucide="${iconName}"></i></div>`;
    if (window.lucide) {
      lucide.createIcons({ root: wrapper });
    }

    if (!wrapper.querySelector('svg')) {
      wrapper.innerHTML = `<div class="poi-marker" style="background-color: #B84A39;"><i data-lucide="info"></i></div>`;
      if (window.lucide) {
        lucide.createIcons({ root: wrapper });
      }
    }

    return L.divIcon({
      className: '',
      html: wrapper.innerHTML,
      iconSize: [32, 32],
      iconAnchor: [16, 16],
      popupAnchor: [0, -16]
    });
  }

  // Sluit elke open popup zodra je ergens op de popup-inhoud tikt
  map.on('popupopen', (e) => {
    const popupEl = e.popup.getElement();
    if (!popupEl) return;
    const wrapper = popupEl.querySelector('.leaflet-popup-content-wrapper');
    if (wrapper) {
      wrapper.onclick = () => {
        map.closePopup(e.popup);
      };
    }
  });

  function distanceMeters(lat1, lon1, lat2, lon2) {
    const R = 6371000;
    const toRad = (deg) => deg * Math.PI / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
              Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
              Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function calculateBearing(lat1, lon1, lat2, lon2) {
    const toRad = (deg) => deg * Math.PI / 180;
    const toDeg = (rad) => rad * 180 / Math.PI;
    const y = Math.sin(toRad(lon2 - lon1)) * Math.cos(toRad(lat2));
    const x = Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
              Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(toRad(lon2 - lon1));
    return (toDeg(Math.atan2(y, x)) + 360) % 360;
  }

  function formatKm(meters) {
    const km = (meters / 1000).toFixed(1).replace('.', ',');
    return `${km} km`;
  }

  let tracksData = [];
  let totalAllRoutesMeters = 0;
  let activeTrackIdx = 0;
  let lastMatchedPointIdx = 0;

  function setDefaultHudText() {
    if (!hudText || totalAllRoutesMeters <= 0) return;
    if (tracksData.length > 1) {
      hudText.textContent = `${tracksData.length} etappes (${formatKm(totalAllRoutesMeters)})`;
    } else {
      hudText.textContent = `Route: ${formatKm(totalAllRoutesMeters)}`;
    }
  }

  fetch(gpxFile)
    .then(res => res.text())
    .then(xmlText => {
      const parser = new DOMParser();
      const xmlDoc = parser.parseFromString(xmlText, 'text/xml');

      // 1. POI's (<wpt>) op de kaart zetten
      const waypoints = xmlDoc.querySelectorAll('wpt');
      waypoints.forEach(wpt => {
        const lat = parseFloat(wpt.getAttribute('lat'));
        const lon = parseFloat(wpt.getAttribute('lon'));
        const nameEl = wpt.querySelector('name');
        const descEl = wpt.querySelector('desc');
        const symEl = wpt.querySelector('sym');

        const name = nameEl ? nameEl.textContent.trim() : '';
        const desc = descEl ? descEl.textContent.trim() : '';
        const sym = symEl ? symEl.textContent.trim().toLowerCase() : '';

        if (!name || turnSymbols.has(sym) || turnSymbols.has(name.toLowerCase())) {
          return;
        }

        const marker = L.marker([lat, lon], {
          icon: createPoiIcon(sym),
          alt: ''
        }).addTo(map);

        const formattedDesc = desc.replace(/\n/g, '<br>');
        marker.bindPopup(
          `<div style="max-width: 260px; line-height: 1.45;">
            <strong style="color: #111827; font-size: 15px;">${name}</strong>
            ${formattedDesc ? `<p style="margin: 6px 0 0 0; font-size: 13.5px; color: #333;">${formattedDesc}</p>` : ''}
          </div>`,
          {
            autoPanPaddingTopLeft: [20, 76],
            autoPanPaddingBottomRight: [24, 90]
          }
        );
      });

      // 2. Alle tracks/etappes (<trk>) inlezen en tekenen in hun eigen kleur
      const trkElements = xmlDoc.querySelectorAll('trk');
      const allBounds = L.latLngBounds([]);

      trkElements.forEach((trk, idx) => {
        const nameEl = trk.querySelector('name');
        const typeEl = trk.querySelector('type');
        const trackName = nameEl ? nameEl.textContent.trim() : `Etappe ${idx + 1}`;
        const rawColor = typeEl ? typeEl.textContent.trim() : '';
        const strokeColor = /^#[0-9A-Fa-f]{6}$/.test(rawColor) ? rawColor : defaultLineColor;

        const trkpts = trk.querySelectorAll('trkpt');
        const points = Array.from(trkpts).map(pt => ({
          lat: parseFloat(pt.getAttribute('lat')),
          lon: parseFloat(pt.getAttribute('lon'))
        }));

        if (points.length > 1) {
          const latlngs = points.map(p => [p.lat, p.lon]);
          const poly = L.polyline(latlngs, {
            color: strokeColor,
            weight: 5,
            opacity: 0.85,
            lineCap: 'round'
          }).addTo(map);

          if (trkElements.length > 1) {
            poly.bindPopup(`<strong>${trackName}</strong>`, {
              autoPanPaddingTopLeft: [20, 76],
              autoPanPaddingBottomRight: [24, 90]
            });
          }

          allBounds.extend(poly.getBounds());

          const remaining = new Array(points.length).fill(0);
          let acc = 0;
          for (let i = points.length - 2; i >= 0; i--) {
            acc += distanceMeters(
              points[i].lat, points[i].lon,
              points[i + 1].lat, points[i + 1].lon
            );
            remaining[i] = acc;
          }

          tracksData.push({
            name: trackName,
            points: points,
            remaining: remaining,
            totalMeters: acc
          });
          totalAllRoutesMeters += acc;
        }
      });

      if (allBounds.isValid()) {
        map.fitBounds(allBounds, { padding: [35, 35] });
      }
      setDefaultHudText();
    });

  function updateRemainingDistance(lat, lng) {
    if (tracksData.length === 0 || !hudText) return;

    let currentTrack = tracksData[activeTrackIdx] || tracksData[0];
    let bestPtIdx = lastMatchedPointIdx;
    let bestDist = Infinity;

    const searchStart = Math.max(0, lastMatchedPointIdx - 5);
    const searchEnd = Math.min(currentTrack.points.length - 1, lastMatchedPointIdx + 45);

    for (let i = searchStart; i <= searchEnd; i++) {
      const d = distanceMeters(lat, lng, currentTrack.points[i].lat, currentTrack.points[i].lon);
      if (d < bestDist) {
        bestDist = d;
        bestPtIdx = i;
      }
    }

    if (bestDist > 250) {
      tracksData.forEach((trk, tIdx) => {
        for (let i = 0; i < trk.points.length; i++) {
          const d = distanceMeters(lat, lng, trk.points[i].lat, trk.points[i].lon);
          if (d < bestDist) {
            bestDist = d;
            bestPtIdx = i;
            activeTrackIdx = tIdx;
            currentTrack = trk;
          }
        }
      });
    }

    lastMatchedPointIdx = bestPtIdx;
    const metersLeft = currentTrack.remaining[bestPtIdx] + (bestDist > 25 ? bestDist : 0);

    if (metersLeft < 40 && bestPtIdx >= currentTrack.points.length - 3) {
      hudText.textContent = tracksData.length > 1 ? 'Einde etappe bereikt' : 'Bestemming bereikt';
    } else {
      hudText.textContent = `Nog ${formatKm(metersLeft)}`;
    }
  }

  const btn = document.getElementById('gpsBtn');
  const rotateBtn = document.getElementById('rotateBtn');
  const compassIcon = document.getElementById('compassIcon');

  // Kompasnaald opbouwen met rode noordpunt en witte zuidhelft
  if (compassIcon) {
    compassIcon.innerHTML = `
      <circle cx="12" cy="12" r="9.5" />
      <polygon points="12,3.5 15.2,12 12,12" fill="#dc2626" stroke="none" />
      <polygon points="12,3.5 8.8,12 12,12" fill="#ef4444" stroke="none" />
      <polygon points="12,20.5 15.2,12 8.8,12" fill="#ffffff" stroke="#111827" stroke-width="1" stroke-linejoin="round" />
      <circle cx="12" cy="12" r="1.4" fill="#111827" stroke="none" />
    `;
  }

  let watchId = null;
  let userMarker = null;
  let isFollowing = false;
  let headingUp = true;
  let isZooming = false;
  let lastLat = null;
  let lastLng = null;
  let lastHeading = 0;

  function applyOrientationAndPosition() {
    if (lastLat === null || lastLng === null) return;

    const arrowEl = document.getElementById('gpsArrowSvg');

    if (headingUp && isFollowing) {
      map.setBearing(-lastHeading);
      compassIcon.style.transform = `rotate(${-Math.round(lastHeading)}deg)`;
      if (arrowEl) {
        arrowEl.style.transform = 'rotate(0deg)';
      }
    } else {
      map.setBearing(0);
      compassIcon.style.transform = 'rotate(0deg)';
      if (arrowEl) {
        arrowEl.style.transform = `rotate(${Math.round(lastHeading)}deg)`;
      }
    }

    if (isFollowing && !isZooming) {
      map.setView([lastLat, lastLng], map.getZoom(), { animate: true, duration: 0.35 });
    }
  }

  function updateGps(pos) {
    const lat = pos.coords.latitude;
    const lng = pos.coords.longitude;
    const accuracy = pos.coords.accuracy || 0;

    if (hudWarn) {
      hudWarn.textContent = accuracy > 35 ? `(±${Math.round(accuracy)}m)` : '';
    }

    if (pos.coords.heading !== null && !isNaN(pos.coords.heading) && pos.coords.speed > 0.4) {
      lastHeading = pos.coords.heading;
    } else if (lastLat !== null && lastLng !== null) {
      if (distanceMeters(lastLat, lastLng, lat, lng) >= 3) {
        lastHeading = calculateBearing(lastLat, lastLng, lat, lng);
      }
    }

    lastLat = lat;
    lastLng = lng;

    if (!userMarker) {
      const arrowIcon = L.divIcon({
        className: '',
        html: `
          <div class="gps-arrow-wrapper">
            <div class="gps-ring"></div>
            <svg id="gpsArrowSvg" class="gps-arrow" viewBox="0 0 24 24">
              <polygon points="12,2 21,21 12,16.5 3,21" fill="#2563eb" stroke="#ffffff" stroke-width="2" stroke-linejoin="round"/>
            </svg>
          </div>
        `,
        iconSize: [36, 36],
        iconAnchor: [18, 18]
      });
      userMarker = L.marker([lat, lng], { icon: arrowIcon, zIndexOffset: 1000, alt: '' }).addTo(map);
    } else {
      userMarker.setLatLng([lat, lng]);
    }

    updateRemainingDistance(lat, lng);
    applyOrientationAndPosition();
  }

  map.on('zoomstart', () => {
    isZooming = true;
  });

  map.on('zoomend', () => {
    isZooming = false;
    if (watchId !== null && isFollowing && lastLat !== null) {
      map.setView([lastLat, lastLng], map.getZoom(), { animate: false });
    }
  });

  map.on('dragstart', () => {
    if (watchId !== null && isFollowing && !isZooming) {
      isFollowing = false;
      btn.classList.remove('following');
      btn.classList.add('paused');
    }
  });

  rotateBtn.addEventListener('click', () => {
    headingUp = !headingUp;
    rotateBtn.classList.toggle('active', headingUp);
    applyOrientationAndPosition();
  });

  btn.addEventListener('click', () => {
    if (watchId === null) {
      btn.classList.add('searching');
      isFollowing = true;

      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          const firstFix = btn.classList.contains('searching');
          btn.classList.remove('searching');
          if (isFollowing) {
            btn.classList.add('following');
          }
          updateGps(pos);

          if (firstFix) {
            map.setView([pos.coords.latitude, pos.coords.longitude], 16);
          }
        },
        (err) => {
          alert('Geen satelliet-GPS fix: ' + err.message);
          btn.classList.remove('searching', 'following', 'paused');
          watchId = null;
        },
        {
          enableHighAccuracy: true,
          timeout: 15000,
          maximumAge: 0
        }
      );
    } else if (!isFollowing) {
      isFollowing = true;
      btn.classList.remove('paused');
      btn.classList.add('following');
      applyOrientationAndPosition();
    } else {
      navigator.geolocation.clearWatch(watchId);
      watchId = null;
      isFollowing = false;
      btn.classList.remove('following', 'paused');
      map.setBearing(0);
      compassIcon.style.transform = 'rotate(0deg)';
      if (hudWarn) hudWarn.textContent = '';
      setDefaultHudText();
      if (userMarker) {
        map.removeLayer(userMarker);
        userMarker = null;
      }
    }
  });
})();(function () {
  const config = window.WANDELKAART_CONFIG || {};
  const gpxFile = config.gpxFile || 'route.gpx';
  const defaultLineColor = config.lineColor || '#1E40AF';
  const defaultCenter = config.center || [52.1, 5.1];
  const defaultZoom = config.zoom || 15;
  const mapStyle = config.mapStyle || 'osm';

  const map = L.map('map', {
    minZoom: 8,
    maxZoom: 19,
    zoomControl: false,
    rotate: true,
    touchRotate: false,
    bearing: 0
  }).setView(defaultCenter, defaultZoom);

  if (mapStyle === 'stad') {
    L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
      maxZoom: 19,
      subdomains: 'abcd',
      attribution: '&copy; OpenStreetMap &copy; CARTO'
    }).addTo(map);
  } else {
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap'
    }).addTo(map);
  }

  // Metrische schaalbalk (100 m / 200 m) linksonder
  L.control.scale({ imperial: false, metric: true, position: 'bottomleft' }).addTo(map);

  const hudText = document.getElementById('hudText');
  const hudWarn = document.getElementById('hudWarn');

  const iconAliases = {
    'bushalte': 'bus',
    'halte': 'bus',
    'tram': 'tram-front',
    'trein': 'train-front',
    'station': 'train-front',
    'laadpaal': 'plug-charging',
    'parkeren': 'circle-parking',
    'gebouw': 'landmark',
    'architectuur': 'landmark',
    'museum': 'landmark',
    'kasteel': 'castle',
    'molen': 'fan',
    'kunst': 'palette',
    'beeld': 'palette',
    'kerk': 'church',
    'bibliotheek': 'book-open',
    'brug': 'git-commit-horizontal',
    'haven': 'anchor',
    'schip': 'ship',
    'veer': 'ship',
    'pont': 'ship',
    'hotel': 'bed-double',
    'bankje': 'armchair',
    'rustpunt': 'coffee',
    'park': 'trees',
    'natuur': 'trees',
    'uitzicht': 'binoculars',
    'vogelhut': 'binoculars',
    'foto': 'camera',
    'koffie': 'coffee',
    'horeca': 'utensils',
    'lunch': 'utensils',
    'wegwijzer': 'signpost',
    'start': 'signpost',
    'info': 'info'
  };

  const colorByIcon = {
    'bus': '#0284c7',
    'tram-front': '#0284c7',
    'train-front': '#0284c7',
    'circle-parking': '#1d4ed8',
    'plug-charging': '#059669',
    'anchor': '#0369a1',
    'ship': '#0369a1',
    'landmark': '#991b1b',
    'castle': '#991b1b',
    'fan': '#991b1b',
    'building-2': '#991b1b',
    'palette': '#991b1b',
    'church': '#991b1b',
    'bed-double': '#991b1b',
    'book-open': '#7c3aed',
    'trees': '#15803d',
    'armchair': '#15803d',
    'binoculars': '#15803d',
    'camera': '#15803d',
    'signpost': '#15803d',
    'coffee': '#92400e',
    'utensils': '#92400e',
    'info': '#d97706'
  };

  const turnSymbols = new Set([
    'left', 'right', 'straight',
    'left_slight', 'right_slight',
    'left_sharp', 'right_sharp',
    'u-turn', 'roundabout'
  ]);

  function createPoiIcon(sym) {
    const raw = (sym || '').trim().toLowerCase();
    const iconName = iconAliases[raw] || raw || 'info';
    const bgColor = colorByIcon[iconName] || '#B84A39';

    const wrapper = document.createElement('div');
    wrapper.innerHTML = `<div class="poi-marker" style="background-color: ${bgColor};"><i data-lucide="${iconName}"></i></div>`;
    if (window.lucide) {
      lucide.createIcons({ root: wrapper });
    }

    if (!wrapper.querySelector('svg')) {
      wrapper.innerHTML = `<div class="poi-marker" style="background-color: #B84A39;"><i data-lucide="info"></i></div>`;
      if (window.lucide) {
        lucide.createIcons({ root: wrapper });
      }
    }

    return L.divIcon({
      className: '',
      html: wrapper.innerHTML,
      iconSize: [32, 32],
      iconAnchor: [16, 16],
      popupAnchor: [0, -16]
    });
  }

  function distanceMeters(lat1, lon1, lat2, lon2) {
    const R = 6371000;
    const toRad = (deg) => deg * Math.PI / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
              Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
              Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function calculateBearing(lat1, lon1, lat2, lon2) {
    const toRad = (deg) => deg * Math.PI / 180;
    const toDeg = (rad) => rad * 180 / Math.PI;
    const y = Math.sin(toRad(lon2 - lon1)) * Math.cos(toRad(lat2));
    const x = Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
              Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(toRad(lon2 - lon1));
    return (toDeg(Math.atan2(y, x)) + 360) % 360;
  }

  function formatKm(meters) {
    const km = (meters / 1000).toFixed(1).replace('.', ',');
    return `${km} km`;
  }

  // Ondersteunt 1 of meerdere etappes (<trk>) in hetzelfde GPX-bestand
  let tracksData = [];
  let totalAllRoutesMeters = 0;
  let activeTrackIdx = 0;
  let lastMatchedPointIdx = 0;

  function setDefaultHudText() {
    if (!hudText || totalAllRoutesMeters <= 0) return;
    if (tracksData.length > 1) {
      hudText.textContent = `${tracksData.length} etappes (${formatKm(totalAllRoutesMeters)})`;
    } else {
      hudText.textContent = `Route: ${formatKm(totalAllRoutesMeters)}`;
    }
  }

  // Laad GPX-XML en teken zowel de gekleurde routelijnen als de POI's
  fetch(gpxFile)
    .then(res => res.text())
    .then(xmlText => {
      const parser = new DOMParser();
      const xmlDoc = parser.parseFromString(xmlText, 'text/xml');

      // 1. POI's (<wpt>) op de kaart zetten
      const waypoints = xmlDoc.querySelectorAll('wpt');
      waypoints.forEach(wpt => {
        const lat = parseFloat(wpt.getAttribute('lat'));
        const lon = parseFloat(wpt.getAttribute('lon'));
        const nameEl = wpt.querySelector('name');
        const descEl = wpt.querySelector('desc');
        const symEl = wpt.querySelector('sym');

        const name = nameEl ? nameEl.textContent.trim() : '';
        const desc = descEl ? descEl.textContent.trim() : '';
        const sym = symEl ? symEl.textContent.trim().toLowerCase() : '';

        if (!name || turnSymbols.has(sym) || turnSymbols.has(name.toLowerCase())) {
          return;
        }

        const marker = L.marker([lat, lon], {
          icon: createPoiIcon(sym),
          alt: ''
        }).addTo(map);

        const formattedDesc = desc.replace(/\n/g, '<br>');
        marker.bindPopup(
          `<div style="max-width: 260px; line-height: 1.45;">
            <strong style="color: #B84A39; font-size: 15px;">${name}</strong>
            ${formattedDesc ? `<p style="margin: 6px 0 0 0; font-size: 13.5px; color: #333;">${formattedDesc}</p>` : ''}
          </div>`
        );
      });

      // 2. Alle tracks/etappes (<trk>) inlezen en tekenen in hun eigen kleur
      const trkElements = xmlDoc.querySelectorAll('trk');
      const allBounds = L.latLngBounds([]);

      trkElements.forEach((trk, idx) => {
        const nameEl = trk.querySelector('name');
        const typeEl = trk.querySelector('type');
        const trackName = nameEl ? nameEl.textContent.trim() : `Etappe ${idx + 1}`;
        const rawColor = typeEl ? typeEl.textContent.trim() : '';
        const strokeColor = /^#[0-9A-Fa-f]{6}$/.test(rawColor) ? rawColor : defaultLineColor;

        const trkpts = trk.querySelectorAll('trkpt');
        const points = Array.from(trkpts).map(pt => ({
          lat: parseFloat(pt.getAttribute('lat')),
          lon: parseFloat(pt.getAttribute('lon'))
        }));

        if (points.length > 1) {
          const latlngs = points.map(p => [p.lat, p.lon]);
          const poly = L.polyline(latlngs, {
            color: strokeColor,
            weight: 5,
            opacity: 0.85,
            lineCap: 'round'
          }).addTo(map);

          if (trkElements.length > 1) {
            poly.bindPopup(`<strong>${trackName}</strong>`);
          }

          allBounds.extend(poly.getBounds());

          // Cumulatieve resterende afstand voor deze etappe berekenen
          const remaining = new Array(points.length).fill(0);
          let acc = 0;
          for (let i = points.length - 2; i >= 0; i--) {
            acc += distanceMeters(
              points[i].lat, points[i].lon,
              points[i + 1].lat, points[i + 1].lon
            );
            remaining[i] = acc;
          }

          tracksData.push({
            name: trackName,
            points: points,
            remaining: remaining,
            totalMeters: acc
          });
          totalAllRoutesMeters += acc;
        }
      });

      if (allBounds.isValid()) {
        map.fitBounds(allBounds, { padding: [35, 35] });
      }
      setDefaultHudText();
    });

  function updateRemainingDistance(lat, lng) {
    if (tracksData.length === 0 || !hudText) return;

    // Zoek bij meerdere etappes eerst op de huidige actieve etappe
    let currentTrack = tracksData[activeTrackIdx] || tracksData[0];
    let bestPtIdx = lastMatchedPointIdx;
    let bestDist = Infinity;

    const searchStart = Math.max(0, lastMatchedPointIdx - 5);
    const searchEnd = Math.min(currentTrack.points.length - 1, lastMatchedPointIdx + 45);

    for (let i = searchStart; i <= searchEnd; i++) {
      const d = distanceMeters(lat, lng, currentTrack.points[i].lat, currentTrack.points[i].lon);
      if (d < bestDist) {
        bestDist = d;
        bestPtIdx = i;
      }
    }

    // Als je verder dan 250 m van het verwachte punt bent, zoek over alle etappes en punten
    if (bestDist > 250) {
      tracksData.forEach((trk, tIdx) => {
        for (let i = 0; i < trk.points.length; i++) {
          const d = distanceMeters(lat, lng, trk.points[i].lat, trk.points[i].lon);
          if (d < bestDist) {
            bestDist = d;
            bestPtIdx = i;
            activeTrackIdx = tIdx;
            currentTrack = trk;
          }
        }
      });
    }

    lastMatchedPointIdx = bestPtIdx;
    const metersLeft = currentTrack.remaining[bestPtIdx] + (bestDist > 25 ? bestDist : 0);

    if (metersLeft < 40 && bestPtIdx >= currentTrack.points.length - 3) {
      hudText.textContent = tracksData.length > 1 ? 'Einde etappe bereikt' : 'Bestemming bereikt';
    } else {
      hudText.textContent = `Nog ${formatKm(metersLeft)}`;
    }
  }

  const btn = document.getElementById('gpsBtn');
  const rotateBtn = document.getElementById('rotateBtn');
  const compassIcon = document.getElementById('compassIcon');

  let watchId = null;
  let userMarker = null;
  let isFollowing = false;
  let headingUp = true;
  let isZooming = false;
  let lastLat = null;
  let lastLng = null;
  let lastHeading = 0;

  function applyOrientationAndPosition() {
    if (lastLat === null || lastLng === null) return;

    const arrowEl = document.getElementById('gpsArrowSvg');

    if (headingUp && isFollowing) {
      map.setBearing(-lastHeading);
      compassIcon.style.transform = `rotate(${-Math.round(lastHeading)}deg)`;
      if (arrowEl) {
        arrowEl.style.transform = 'rotate(0deg)';
      }
    } else {
      map.setBearing(0);
      compassIcon.style.transform = 'rotate(0deg)';
      if (arrowEl) {
        arrowEl.style.transform = `rotate(${Math.round(lastHeading)}deg)`;
      }
    }

    if (isFollowing && !isZooming) {
      map.setView([lastLat, lastLng], map.getZoom(), { animate: true, duration: 0.35 });
    }
  }

  function updateGps(pos) {
    const lat = pos.coords.latitude;
    const lng = pos.coords.longitude;
    const accuracy = pos.coords.accuracy || 0;

    if (hudWarn) {
      hudWarn.textContent = accuracy > 35 ? `(±${Math.round(accuracy)}m)` : '';
    }

    if (pos.coords.heading !== null && !isNaN(pos.coords.heading) && pos.coords.speed > 0.4) {
      lastHeading = pos.coords.heading;
    } else if (lastLat !== null && lastLng !== null) {
      if (distanceMeters(lastLat, lastLng, lat, lng) >= 3) {
        lastHeading = calculateBearing(lastLat, lastLng, lat, lng);
      }
    }

    lastLat = lat;
    lastLng = lng;

    if (!userMarker) {
      const arrowIcon = L.divIcon({
        className: '',
        html: `
          <div class="gps-arrow-wrapper">
            <div class="gps-ring"></div>
            <svg id="gpsArrowSvg" class="gps-arrow" viewBox="0 0 24 24">
              <polygon points="12,2 21,21 12,16.5 3,21" fill="#2563eb" stroke="#ffffff" stroke-width="2" stroke-linejoin="round"/>
            </svg>
          </div>
        `,
        iconSize: [36, 36],
        iconAnchor: [18, 18]
      });
      userMarker = L.marker([lat, lng], { icon: arrowIcon, zIndexOffset: 1000, alt: '' }).addTo(map);
    } else {
      userMarker.setLatLng([lat, lng]);
    }

    updateRemainingDistance(lat, lng);
    applyOrientationAndPosition();
  }

  map.on('zoomstart', () => {
    isZooming = true;
  });

  map.on('zoomend', () => {
    isZooming = false;
    if (watchId !== null && isFollowing && lastLat !== null) {
      map.setView([lastLat, lastLng], map.getZoom(), { animate: false });
    }
  });

  map.on('dragstart', () => {
    if (watchId !== null && isFollowing && !isZooming) {
      isFollowing = false;
      btn.classList.remove('following');
      btn.classList.add('paused');
    }
  });

  rotateBtn.addEventListener('click', () => {
    headingUp = !headingUp;
    rotateBtn.classList.toggle('active', headingUp);
    applyOrientationAndPosition();
  });

  btn.addEventListener('click', () => {
    if (watchId === null) {
      btn.classList.add('searching');
      isFollowing = true;

      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          const firstFix = btn.classList.contains('searching');
          btn.classList.remove('searching');
          if (isFollowing) {
            btn.classList.add('following');
          }
          updateGps(pos);

          if (firstFix) {
            map.setView([pos.coords.latitude, pos.coords.longitude], 16);
          }
        },
        (err) => {
          alert('Geen satelliet-GPS fix: ' + err.message);
          btn.classList.remove('searching', 'following', 'paused');
          watchId = null;
        },
        {
          enableHighAccuracy: true,
          timeout: 15000,
          maximumAge: 0
        }
      );
    } else if (!isFollowing) {
      isFollowing = true;
      btn.classList.remove('paused');
      btn.classList.add('following');
      applyOrientationAndPosition();
    } else {
      navigator.geolocation.clearWatch(watchId);
      watchId = null;
      isFollowing = false;
      btn.classList.remove('following', 'paused');
      map.setBearing(0);
      compassIcon.style.transform = 'rotate(0deg)';
      if (hudWarn) hudWarn.textContent = '';
      setDefaultHudText();
      if (userMarker) {
        map.removeLayer(userMarker);
        userMarker = null;
      }
    }
  });
})();
