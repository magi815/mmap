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

    // Building draw state
    let isDrawing = false;
    let drawPoints = [];
    let drawMarkers = [];
    let drawPolyline = null;
    let drawPreviewPolygon = null;
    let buildings = [];        // { id, name, desc, color, points, polygon }
    let selectedColor = '#e53e3e';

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

    // Building draw DOM elements
    const btnDraw = document.getElementById('btn-draw');
    const btnBuildings = document.getElementById('btn-buildings');
    const drawHint = document.getElementById('draw-hint');
    const btnUndoPoint = document.getElementById('btn-undo-point');
    const btnFinishDraw = document.getElementById('btn-finish-draw');
    const btnCancelDraw = document.getElementById('btn-cancel-draw');
    const buildingDialog = document.getElementById('building-dialog');
    const buildingNameInput = document.getElementById('building-name');
    const buildingDescInput = document.getElementById('building-desc');
    const dialogCancel = document.getElementById('dialog-cancel');
    const dialogSave = document.getElementById('dialog-save');
    const buildingListPanel = document.getElementById('building-list-panel');
    const btnCloseBuildingList = document.getElementById('btn-close-building-list');
    const buildingListBody = document.getElementById('building-list-body');
    const buildingListEmpty = document.getElementById('building-list-empty');
    const colorOptions = document.querySelectorAll('.color-option');

    // ---- Building Drawing ----

    function startDrawMode() {
        isDrawing = true;
        drawPoints = [];
        drawMarkers = [];
        btnDraw.classList.add('active');
        drawHint.classList.remove('hidden');
        map.doubleClickZoom.disable();
        showToast('지도를 터치하여 건물 꼭짓점을 찍으세요.');

        // Close other panels
        infoPanel.classList.add('hidden');
        buildingListPanel.classList.add('hidden');
    }

    function stopDrawMode() {
        isDrawing = false;
        btnDraw.classList.remove('active');
        drawHint.classList.add('hidden');
        map.doubleClickZoom.enable();
        clearDrawState();
    }

    function clearDrawState() {
        drawMarkers.forEach(function (m) { map.removeLayer(m); });
        drawMarkers = [];
        drawPoints = [];
        if (drawPolyline) { map.removeLayer(drawPolyline); drawPolyline = null; }
        if (drawPreviewPolygon) { map.removeLayer(drawPreviewPolygon); drawPreviewPolygon = null; }
    }

    function addDrawPoint(latlng) {
        drawPoints.push([latlng.lat, latlng.lng]);

        // Add vertex marker
        var marker = L.circleMarker(latlng, {
            radius: 6,
            color: '#fff',
            fillColor: selectedColor,
            fillOpacity: 1,
            weight: 2,
        }).addTo(map);
        drawMarkers.push(marker);

        updateDrawPreview();
    }

    function updateDrawPreview() {
        // Update polyline
        if (drawPolyline) { map.removeLayer(drawPolyline); }
        if (drawPreviewPolygon) { map.removeLayer(drawPreviewPolygon); }

        if (drawPoints.length >= 3) {
            drawPreviewPolygon = L.polygon(drawPoints, {
                color: selectedColor,
                fillColor: selectedColor,
                fillOpacity: 0.25,
                weight: 2,
                dashArray: '6,4',
            }).addTo(map);
        } else if (drawPoints.length >= 2) {
            drawPolyline = L.polyline(drawPoints, {
                color: selectedColor,
                weight: 2,
                dashArray: '6,4',
            }).addTo(map);
        }
    }

    function undoLastPoint() {
        if (drawPoints.length === 0) return;
        drawPoints.pop();
        var m = drawMarkers.pop();
        if (m) map.removeLayer(m);
        updateDrawPreview();
    }

    function finishDraw() {
        if (drawPoints.length < 3) {
            showToast('최소 3개의 꼭짓점이 필요합니다.');
            return;
        }
        // Show the name dialog
        buildingNameInput.value = '';
        buildingDescInput.value = '';
        buildingDialog.classList.remove('hidden');
        buildingNameInput.focus();
    }

    function saveBuilding() {
        var name = buildingNameInput.value.trim();
        if (!name) {
            buildingNameInput.style.borderColor = '#e53e3e';
            buildingNameInput.focus();
            return;
        }
        buildingNameInput.style.borderColor = '';

        var building = {
            id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
            name: name,
            desc: buildingDescInput.value.trim(),
            color: selectedColor,
            points: drawPoints.slice(),
        };

        buildings.push(building);
        addBuildingToMap(building);
        saveBuildingsToStorage();
        renderBuildingList();

        buildingDialog.classList.add('hidden');
        stopDrawMode();
        showToast('"' + name + '" 건물이 저장되었습니다.');
    }

    function addBuildingToMap(building) {
        var polygon = L.polygon(building.points, {
            color: building.color,
            fillColor: building.color,
            fillOpacity: 0.3,
            weight: 2,
        }).addTo(map);

        var tooltipText = building.name;
        if (building.desc) tooltipText += '<br><span style="opacity:0.8;font-size:11px">' + building.desc + '</span>';

        polygon.bindTooltip(tooltipText, {
            permanent: false,
            direction: 'top',
            className: 'building-tooltip',
        });

        polygon.on('click', function () {
            map.fitBounds(polygon.getBounds(), { padding: [50, 50] });
        });

        building.polygon = polygon;
    }

    function removeBuildingById(id) {
        var idx = -1;
        for (var i = 0; i < buildings.length; i++) {
            if (buildings[i].id === id) { idx = i; break; }
        }
        if (idx < 0) return;
        if (buildings[idx].polygon) {
            map.removeLayer(buildings[idx].polygon);
        }
        buildings.splice(idx, 1);
        saveBuildingsToStorage();
        renderBuildingList();
    }

    function saveBuildingsToStorage() {
        var data = buildings.map(function (b) {
            return { id: b.id, name: b.name, desc: b.desc, color: b.color, points: b.points };
        });
        try {
            localStorage.setItem('mmap_buildings', JSON.stringify(data));
        } catch (e) { /* storage full */ }
    }

    function loadBuildingsFromStorage() {
        try {
            var raw = localStorage.getItem('mmap_buildings');
            if (!raw) return;
            var data = JSON.parse(raw);
            if (!Array.isArray(data)) return;
            data.forEach(function (b) {
                if (b.points && b.points.length >= 3) {
                    buildings.push(b);
                    addBuildingToMap(b);
                }
            });
            renderBuildingList();
        } catch (e) { /* corrupt data */ }
    }

    function renderBuildingList() {
        if (buildings.length === 0) {
            buildingListBody.innerHTML = '';
            buildingListBody.appendChild(buildingListEmpty);
            buildingListEmpty.style.display = '';
            return;
        }
        buildingListEmpty.style.display = 'none';
        var html = '';
        buildings.forEach(function (b) {
            html += '<div class="building-item" data-id="' + b.id + '">';
            html += '<div class="building-color-dot" style="background:' + b.color + '"></div>';
            html += '<div class="building-item-info">';
            html += '<div class="building-item-name">' + escapeHtml(b.name) + '</div>';
            if (b.desc) {
                html += '<div class="building-item-desc">' + escapeHtml(b.desc) + '</div>';
            }
            html += '</div>';
            html += '<button class="building-item-delete" data-id="' + b.id + '">&times;</button>';
            html += '</div>';
        });
        buildingListBody.innerHTML = html;

        // Attach event listeners
        var items = buildingListBody.querySelectorAll('.building-item');
        items.forEach(function (item) {
            item.addEventListener('click', function (e) {
                if (e.target.classList.contains('building-item-delete')) return;
                var bid = item.getAttribute('data-id');
                var bld = buildings.find(function (b) { return b.id === bid; });
                if (bld && bld.polygon) {
                    map.fitBounds(bld.polygon.getBounds(), { padding: [50, 50] });
                    buildingListPanel.classList.add('hidden');
                }
            });
        });

        var delBtns = buildingListBody.querySelectorAll('.building-item-delete');
        delBtns.forEach(function (btn) {
            btn.addEventListener('click', function (e) {
                e.stopPropagation();
                var bid = btn.getAttribute('data-id');
                removeBuildingById(bid);
            });
        });
    }

    function escapeHtml(str) {
        var div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }

    // Handle map clicks during draw mode
    function onMapClick(e) {
        if (!isDrawing) return;
        addDrawPoint(e.latlng);
    }

    // Color option selection
    colorOptions.forEach(function (opt) {
        opt.addEventListener('click', function () {
            colorOptions.forEach(function (o) { o.classList.remove('selected'); });
            opt.classList.add('selected');
            selectedColor = opt.getAttribute('data-color');
        });
    });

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

    btnDraw.addEventListener('click', function () {
        if (isDrawing) {
            stopDrawMode();
        } else {
            startDrawMode();
        }
    });

    btnBuildings.addEventListener('click', function () {
        if (buildingListPanel.classList.contains('hidden')) {
            buildingListPanel.classList.remove('hidden');
            infoPanel.classList.add('hidden');
        } else {
            buildingListPanel.classList.add('hidden');
        }
    });

    btnCloseBuildingList.addEventListener('click', function () {
        buildingListPanel.classList.add('hidden');
    });

    btnUndoPoint.addEventListener('click', undoLastPoint);
    btnFinishDraw.addEventListener('click', finishDraw);
    btnCancelDraw.addEventListener('click', stopDrawMode);
    dialogCancel.addEventListener('click', function () {
        buildingDialog.classList.add('hidden');
    });
    dialogSave.addEventListener('click', saveBuilding);

    buildingNameInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); saveBuilding(); }
    });

    // Initialize
    initMap();
    map.on('click', onMapClick);

    // Prevent click propagation from UI overlays to the map
    [document.getElementById('controls'), drawHint, buildingListPanel, buildingDialog].forEach(function (el) {
        if (el) L.DomEvent.disableClickPropagation(el);
    });

    loadBuildingsFromStorage();
})();
