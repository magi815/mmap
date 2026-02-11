(function () {
    'use strict';

    // Default center: Seoul
    const DEFAULT_CENTER = [37.5665, 126.9780];
    const DEFAULT_ZOOM = 13;

    // State
    let map;
    let locationMarker;
    let accuracyCircle;
    let trackingPath;
    let trackPoints = [];
    let watchId = null;
    let isTracking = false;
    let totalDistance = 0;

    // DOM elements
    const btnLocate = document.getElementById('btn-locate');
    const btnTrack = document.getElementById('btn-track');
    const btnZoomIn = document.getElementById('btn-zoom-in');
    const btnZoomOut = document.getElementById('btn-zoom-out');
    const infoPanel = document.getElementById('info-panel');
    const btnCloseInfo = document.getElementById('btn-close-info');
    const toastEl = document.getElementById('toast');

    // Info display elements
    const infoLat = document.getElementById('info-lat');
    const infoLng = document.getElementById('info-lng');
    const infoAccuracy = document.getElementById('info-accuracy');
    const infoAltitude = document.getElementById('info-altitude');
    const infoSpeed = document.getElementById('info-speed');
    const infoDistance = document.getElementById('info-distance');

    // Custom icon for current location
    const locationIcon = L.divIcon({
        className: '',
        html: '<div class="location-pulse"></div>',
        iconSize: [16, 16],
        iconAnchor: [8, 8],
    });

    function initMap() {
        map = L.map('map', {
            center: DEFAULT_CENTER,
            zoom: DEFAULT_ZOOM,
            zoomControl: false,
        });

        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
            maxZoom: 19,
        }).addTo(map);

        trackingPath = L.polyline([], {
            color: '#2563eb',
            weight: 4,
            opacity: 0.7,
            smoothFactor: 1,
        }).addTo(map);
    }

    function showToast(message) {
        toastEl.textContent = message;
        toastEl.classList.remove('hidden');
        clearTimeout(toastEl._timeout);
        toastEl._timeout = setTimeout(function () {
            toastEl.classList.add('hidden');
        }, 3000);
    }

    function updateInfoPanel(coords) {
        infoLat.textContent = coords.latitude.toFixed(6) + '°';
        infoLng.textContent = coords.longitude.toFixed(6) + '°';
        infoAccuracy.textContent = coords.accuracy
            ? coords.accuracy.toFixed(1) + ' m'
            : '-';
        infoAltitude.textContent =
            coords.altitude != null
                ? coords.altitude.toFixed(1) + ' m'
                : '-';
        infoSpeed.textContent =
            coords.speed != null
                ? (coords.speed * 3.6).toFixed(1) + ' km/h'
                : '-';
        infoDistance.textContent = formatDistance(totalDistance);
    }

    function formatDistance(meters) {
        if (meters < 1000) {
            return meters.toFixed(0) + ' m';
        }
        return (meters / 1000).toFixed(2) + ' km';
    }

    function haversineDistance(lat1, lon1, lat2, lon2) {
        var R = 6371000; // Earth radius in meters
        var dLat = ((lat2 - lat1) * Math.PI) / 180;
        var dLon = ((lon2 - lon1) * Math.PI) / 180;
        var a =
            Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos((lat1 * Math.PI) / 180) *
                Math.cos((lat2 * Math.PI) / 180) *
                Math.sin(dLon / 2) *
                Math.sin(dLon / 2);
        var c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        return R * c;
    }

    function updateLocation(position) {
        var coords = position.coords;
        var latlng = [coords.latitude, coords.longitude];

        // Update or create marker
        if (locationMarker) {
            locationMarker.setLatLng(latlng);
        } else {
            locationMarker = L.marker(latlng, { icon: locationIcon }).addTo(map);
        }

        // Update accuracy circle
        if (accuracyCircle) {
            accuracyCircle.setLatLng(latlng);
            accuracyCircle.setRadius(coords.accuracy);
        } else {
            accuracyCircle = L.circle(latlng, {
                radius: coords.accuracy,
                color: '#2563eb',
                fillColor: '#2563eb',
                fillOpacity: 0.1,
                weight: 1,
            }).addTo(map);
        }

        // If tracking, add to path and calculate distance
        if (isTracking) {
            if (trackPoints.length > 0) {
                var prev = trackPoints[trackPoints.length - 1];
                var dist = haversineDistance(
                    prev[0],
                    prev[1],
                    latlng[0],
                    latlng[1]
                );
                // Filter out GPS noise (only add if moved more than accuracy)
                if (dist > Math.max(coords.accuracy * 0.5, 3)) {
                    totalDistance += dist;
                    trackPoints.push(latlng);
                    trackingPath.setLatLngs(trackPoints);
                }
            } else {
                trackPoints.push(latlng);
                trackingPath.setLatLngs(trackPoints);
            }
        }

        // Update info panel
        updateInfoPanel(coords);

        // Center map on location
        map.setView(latlng, map.getZoom());
    }

    function handleLocationError(error) {
        var messages = {
            1: 'GPS 권한이 거부되었습니다. 브라우저 설정에서 위치 권한을 허용해주세요.',
            2: '위치 정보를 사용할 수 없습니다.',
            3: '위치 요청 시간이 초과되었습니다.',
        };
        showToast(messages[error.code] || '위치를 가져올 수 없습니다.');
    }

    function locateMe() {
        if (!navigator.geolocation) {
            showToast('이 브라우저에서 GPS를 지원하지 않습니다.');
            return;
        }

        showToast('현재 위치를 찾고 있습니다...');
        infoPanel.classList.remove('hidden');

        navigator.geolocation.getCurrentPosition(
            function (position) {
                updateLocation(position);
                showToast('현재 위치를 찾았습니다.');
            },
            handleLocationError,
            {
                enableHighAccuracy: true,
                timeout: 10000,
                maximumAge: 0,
            }
        );
    }

    function toggleTracking() {
        if (!navigator.geolocation) {
            showToast('이 브라우저에서 GPS를 지원하지 않습니다.');
            return;
        }

        if (isTracking) {
            // Stop tracking
            navigator.geolocation.clearWatch(watchId);
            watchId = null;
            isTracking = false;
            btnTrack.classList.remove('active');
            showToast('위치 추적을 중지했습니다.');
        } else {
            // Start tracking
            isTracking = true;
            trackPoints = [];
            totalDistance = 0;
            trackingPath.setLatLngs([]);
            btnTrack.classList.add('active');
            infoPanel.classList.remove('hidden');
            showToast('위치 추적을 시작합니다...');

            watchId = navigator.geolocation.watchPosition(
                updateLocation,
                handleLocationError,
                {
                    enableHighAccuracy: true,
                    timeout: 15000,
                    maximumAge: 0,
                }
            );
        }
    }

    // Event listeners
    btnLocate.addEventListener('click', locateMe);
    btnTrack.addEventListener('click', toggleTracking);
    btnZoomIn.addEventListener('click', function () {
        map.zoomIn();
    });
    btnZoomOut.addEventListener('click', function () {
        map.zoomOut();
    });
    btnCloseInfo.addEventListener('click', function () {
        infoPanel.classList.add('hidden');
    });

    // Initialize
    initMap();
})();
