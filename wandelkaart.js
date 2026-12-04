(function () {
  const config = window.WANDELKAART_CONFIG || {};
  const gpxFile = config.gpxFile || 'route.gpx';
  const lineColor = config.lineColor || '#1E40AF';
  const defaultCenter = config.center || [52.1, 5.1];
  const defaultZoom = config.zoom || 15;

  const map = L.map('map', {
    minZoom: 8,
    maxZoom: 19,
    zoomControl: false,
    rotate: true,
    touchRotate: false,
    bearing: 0
  }).setView(defaultCenter, defaultZoom);

  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap'
  }).addTo(map);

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
    'parkeren': 'circle-parking',
    'gebouw': 'landmark',
    'architectuur': 'landmark',
    'museum': 'palette',
    'kunst': 'palette',
    'beeld': 'sculpture',
    'kerk': 'church',
    'bibliotheek': 'book-open',
    'brug': 'git-commit-horizontal',
    'haven': 'anchor',
    'schip': 'ship',
    'hotel': 'bed-double',
    'bankje': 'trees',
    'rustpunt': 'trees',
    'park': 'trees',
    'uitzicht': 'binoculars',
    'foto': 'camera',
    'koffie': 'coffee',
    'horeca': 'utensils',
    'lunch': 'utensils'
  };

  const colorByIcon = {
    'bus': '#0284c7',
    'tram-front': '#0284c7',
    'train-front': '#0284c7',
    'circle-parking': '#1d4ed8',
    'anchor': '#0369a1',
    'ship': '#0369a1',
    'landmark': '#991b1b',
    'building-2': '#991b1b',
    'palette': '#991b1b',
    'university': '#991b1b',
    'church': '#991b1b',
    'bed-double': '#991b1b',
    'book-open': '#7c3aed',
    'trees': '#15803d',
    'armchair': '#15803d',
    'binoculars': '#15803d',
    'camera': '#15803d',
    'coffee': '#92400e',
    'utensils': '#92400e'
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

  // Routepunten + cumulatieve afstand tot het eindpunt voor resterende afstand
  let trackPoints = [];
  let remainingFromIndex = [];
  let totalRouteMeters = 0;
  let lastMatchedIndex = 0;

  // 1. Teken de routelijn
  new L.GPX(gpxFile, {
    async: true,
    polyline_options: {
      color: lineColor,
      weight: 5,
      opacity: 0.85,
      lineCap: 'round'
    },
    marker_options: {
      startIconUrl: null,
      endIconUrl: null,
      shadowUrl: null
    }
  }).on('loaded', function (e) {
    map.fitBounds(e.target.getBounds(), { padding: [35, 35] });
  }).on('addpoint', function (e) {
    if (e.point_type === 'waypoint') {
      e.point.remove();
    }
  }).addTo(map);

  // 2. Lees POI's (<wpt>) en routepunten (<trkpt>) rechtstreeks uit de GPX-XML
  fetch(gpxFile)
    .then(res => res.text())
    .then(xmlText => {
      const parser = new DOMParser();
      const xmlDoc = parser.parseFromString(xmlText, 'text/xml');

      // POI's op de kaart zetten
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
          `<div style="max-width: 250px; line-height: 1.45;">
            <strong style="color: #B84A39; font-size: 15px;">${name}</strong>
            ${formattedDesc ? `<p style="margin: 6px 0 0 0; font-size: 13.5px; color: #333;">${formattedDesc}</p>` : ''}
          </div>`
        );
      });

      // Trackpunten inlezen voor resterende afstandsberekening
      const trkpts = xmlDoc.querySelectorAll('trkpt');
      trackPoints = Array.from(trkpts).map(pt => ({
        lat: parseFloat(pt.getAttribute('lat')),
        lon: parseFloat(pt.getAttribute('lon'))
      }));

      if (trackPoints.length > 1) {
        remainingFromIndex = new Array(trackPoints.length).fill(0);
        let acc = 0;
        for (let i = trackPoints.length - 2; i >= 0; i--) {
          acc += distanceMeters(
            trackPoints[i].lat, trackPoints[i].lon,
            trackPoints[i + 1].lat, trackPoints[i + 1].lon
          );
          remainingFromIndex[i] = acc;
        }
        totalRouteMeters = acc;
        if (hudText) {
          hudText.textContent = `Route: ${formatKm(totalRouteMeters)}`;
        }
      }
    });

  function updateRemainingDistance(lat, lng) {
    if (trackPoints.length < 2 || !hudText) return;

    // Zoek bij voorkeur vooruit vanaf de vorige positie (voorkomt sprongen bij rondwandelingen)
    let bestIdx = lastMatchedIndex;
    let bestDist = Infinity;

    const searchStart = Math.max(0, lastMatchedIndex - 5);
    const searchEnd = Math.min(trackPoints.length - 1, lastMatchedIndex + 40);

    for (let i = searchStart; i <= searchEnd; i++) {
      const d = distanceMeters(lat, lng, trackPoints[i].lat, trackPoints[i].lon);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }

    // Als je ver van het huidige segment bent (bijv. halverwege gestart), zoek over hele route
    if (bestDist > 250) {
      for (let i = 0; i < trackPoints.length; i++) {
        const d = distanceMeters(lat, lng, trackPoints[i].lat, trackPoints[i].lon);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
    }

    lastMatchedIndex = bestIdx;
    const metersLeft = remainingFromIndex[bestIdx] + (bestDist > 25 ? bestDist : 0);

    if (metersLeft < 40 && bestIdx >= trackPoints.length - 3) {
      hudText.textContent = 'Bestemming bereikt';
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
      userMarker = L.marker([lat, lng], { icon: arrowIcon, zIndexOffset: 1000 }).addTo(map);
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
            map.setView([pos.coords.latitude, pos.coords.longitude], 17);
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
      if (totalRouteMeters > 0 && hudText) {
        hudText.textContent = `Route: ${formatKm(totalRouteMeters)}`;
      }
      if (userMarker) {
        map.removeLayer(userMarker);
        userMarker = null;
      }
    }
  });
})();
