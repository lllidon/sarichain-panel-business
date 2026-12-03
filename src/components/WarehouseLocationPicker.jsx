import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPin, Search } from 'lucide-react';
import { api } from '../lib/api';

const iranCenter = { latitude: 32.5, longitude: 53.5, zoom: 5 };
const normalize = value => String(value || '').trim().replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[\s\u200c]+/g, '');

async function readAllCities(provinceCode) {
  const items = [];
  let page = 1;
  let total = Infinity;
  while (items.length < total) {
    const query = new URLSearchParams({ provinceCode, page: String(page), limit: '100' });
    const result = await api.get('/locations/cities?' + query, { auth: false, retry: false });
    const rows = Array.isArray(result?.items) ? result.items : [];
    items.push(...rows);
    total = Number(result?.total ?? items.length);
    if (!rows.length) break;
    page += 1;
  }
  return items;
}

export default function WarehouseLocationPicker({ value, onChange }) {
  const [provinces, setProvinces] = useState([]);
  const [cities, setCities] = useState([]);
  const [loadingProvinces, setLoadingProvinces] = useState(true);
  const [loadingCities, setLoadingCities] = useState(false);
  const [provinceError, setProvinceError] = useState('');
  const [cityError, setCityError] = useState('');
  const [mapError, setMapError] = useState('');
  const [citySearch, setCitySearch] = useState('');
  const [retry, setRetry] = useState(0);

  const mapHost = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const onPickRef = useRef(null);

  const provinceCode = value.provinceCode || '';
  const cityCode = value.cityCode || '';
  const selectedProvince = provinces.find(item => item.code === provinceCode);
  const selectedCity = cities.find(item => item.code === cityCode);

  useEffect(() => {
    let active = true;
    setLoadingProvinces(true);
    setProvinceError('');
    api.get('/locations/provinces', { auth: false, retry: false })
      .then(rows => {
        if (active) setProvinces(Array.isArray(rows) ? rows : []);
      })
      .catch(error => {
        if (active) setProvinceError(error.message || 'فهرست استان‌ها بارگذاری نشد.');
      })
      .finally(() => {
        if (active) setLoadingProvinces(false);
      });
    return () => { active = false; };
  }, [retry]);

  useEffect(() => {
    if (!provinces.length || provinceCode || !value.province) return;
    const match = provinces.find(item => normalize(item.name) === normalize(value.province));
    if (match) onChange({ ...value, province: match.name, provinceCode: match.code });
  }, [provinces, provinceCode, value, onChange]);

  useEffect(() => {
    if (!provinceCode) {
      setCities([]);
      setLoadingCities(false);
      setCityError('');
      return undefined;
    }
    let active = true;
    setCities([]);
    setLoadingCities(true);
    setCityError('');
    readAllCities(provinceCode)
      .then(rows => { if (active) setCities(rows); })
      .catch(error => { if (active) setCityError(error.message || 'فهرست شهرها بارگذاری نشد.'); })
      .finally(() => { if (active) setLoadingCities(false); });
    return () => { active = false; };
  }, [provinceCode, retry]);

  useEffect(() => {
    if (!cities.length || cityCode || !value.city) return;
    const matches = cities.filter(item => normalize(item.name) === normalize(value.city));
    if (matches.length === 1) onChange({ ...value, city: matches[0].name, cityCode: matches[0].code });
  }, [cities, cityCode, value, onChange]);

  const hasPoint = value.latitude !== '' && value.latitude !== null && value.latitude !== undefined &&
    value.longitude !== '' && value.longitude !== null && value.longitude !== undefined &&
    Number.isFinite(Number(value.latitude)) && Number.isFinite(Number(value.longitude));
  const center = useMemo(() => {
    if (hasPoint) {
      return { latitude: Number(value.latitude), longitude: Number(value.longitude), zoom: 16 };
    }
    if (selectedCity && Number.isFinite(Number(selectedCity.latitude)) && Number.isFinite(Number(selectedCity.longitude))) {
      return { latitude: Number(selectedCity.latitude), longitude: Number(selectedCity.longitude), zoom: 13 };
    }
    if (selectedProvince && Number.isFinite(Number(selectedProvince.latitude)) && Number.isFinite(Number(selectedProvince.longitude))) {
      return { latitude: Number(selectedProvince.latitude), longitude: Number(selectedProvince.longitude), zoom: 8 };
    }
    return iranCenter;
  }, [hasPoint, value.latitude, value.longitude, selectedCity, selectedProvince]);

  const handlePick = useCallback((latitude, longitude) => {
    onChange({
      ...value,
      latitude: Number(latitude).toFixed(6),
      longitude: Number(longitude).toFixed(6),
    });
  }, [onChange, value]);
  onPickRef.current = handlePick;

  useEffect(() => {
    const host = mapHost.current;
    if (!host) return undefined;
    let disposed = false;
    const map = L.map(host, {
      scrollWheelZoom: false,
      maxBounds: [[-85, -180], [85, 180]],
      zoomControl: true,
    }).setView([iranCenter.latitude, iranCenter.longitude], iranCenter.zoom);
    mapRef.current = map;

    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      noWrap: true,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);
    tiles.on('tileerror', () => { if (!disposed) setMapError('بارگذاری نقشه با مشکل روبه‌رو شد. اتصال اینترنت را بررسی کنید.'); });
    tiles.on('tileload', () => { if (!disposed) setMapError(''); });
    map.on('click', event => onPickRef.current?.(event.latlng.lat, event.latlng.lng));

    requestAnimationFrame(() => { if (!disposed) map.invalidateSize(); });
    return () => {
      disposed = true;
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!mapRef.current) return;
    mapRef.current.setView([center.latitude, center.longitude], center.zoom, { animate: true });
  }, [center]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!hasPoint || Math.abs(Number(value.latitude)) > 90 || Math.abs(Number(value.longitude)) > 180) {
      markerRef.current?.remove();
      markerRef.current = null;
      return;
    }

    const position = [Number(value.latitude), Number(value.longitude)];
    if (!markerRef.current) {
      const icon = L.divIcon({
        className: 'warehouse-map-marker',
        html: '<span></span>',
        iconSize: [26, 34],
        iconAnchor: [13, 30],
      });
      markerRef.current = L.marker(position, { icon, draggable: true }).addTo(map);
      markerRef.current.on('dragend', event => {
        const point = event.target.getLatLng();
        onPickRef.current?.(point.lat, point.lng);
      });
    } else {
      markerRef.current.setLatLng(position);
    }
  }, [hasPoint, value.latitude, value.longitude]);

  const filteredCities = useMemo(() => {
    const search = normalize(citySearch);
    return cities.filter(city => city.code === cityCode || !search || normalize(city.name).includes(search));
  }, [cities, cityCode, citySearch]);

  function selectProvince(code) {
    const province = provinces.find(item => item.code === code);
    setCitySearch('');
    onChange({
      ...value,
      province: province?.name || '',
      provinceCode: province?.code || '',
      city: '',
      cityCode: '',
      latitude: '',
      longitude: '',
    });
  }

  function selectCity(code) {
    const city = cities.find(item => item.code === code);
    onChange({
      ...value,
      city: city?.name || '',
      cityCode: city?.code || '',
      latitude: '',
      longitude: '',
    });
  }

  return (
    <section className="warehouse-location-picker">
      <div className="warehouse-location-selects">
        <label className="form-field">
          <span>استان <i>*</i></span>
          <select value={provinceCode} onChange={event => selectProvince(event.target.value)} required disabled={loadingProvinces}>
            <option value="">{loadingProvinces ? 'در حال دریافت استان‌ها...' : 'استان را انتخاب کنید'}</option>
            {provinces.map(province => <option key={province.code} value={province.code}>{province.name}</option>)}
          </select>
        </label>
        <label className="form-field">
          <span>شهر <i>*</i></span>
          <select value={cityCode} onChange={event => selectCity(event.target.value)} required disabled={!provinceCode || loadingCities}>
            <option value="">{!provinceCode ? 'ابتدا استان را انتخاب کنید' : loadingCities ? 'در حال دریافت شهرها...' : 'شهر را انتخاب کنید'}</option>
            {filteredCities.map(city => <option key={city.code} value={city.code}>{city.name}</option>)}
          </select>
        </label>
      </div>

      {cities.length > 12 && <label className="form-field warehouse-city-search">
        <span><Search size={14}/> جستجوی شهر</span>
        <input type="search" value={citySearch} onChange={event => setCitySearch(event.target.value)} placeholder="نام شهر را جستجو کنید"/>
      </label>}

      {(provinceError || cityError) && <div className="warehouse-location-error" role="alert">
        {provinceError || cityError}
        <button type="button" onClick={() => setRetry(current => current + 1)}>تلاش دوباره</button>
      </div>}

      <div className="warehouse-map-heading">
        <div><MapPin size={17}/><strong>موقعیت دقیق روی نقشه</strong></div>
        <span>{hasPoint ? 'موقعیت انتخاب شده است' : cityCode ? 'روی نقشه کلیک کنید و محل انبار را مشخص کنید' : 'ابتدا استان و شهر را انتخاب کنید'}</span>
      </div>
      <div ref={mapHost} className="warehouse-map-canvas" dir="ltr" aria-label="نقشه انتخاب موقعیت انبار"/>
      <div className="warehouse-map-help">
        <span>برای انتخاب محل، روی نقشه کلیک کنید. نشانگر را هم می‌توانید جابه‌جا کنید.</span>
        {hasPoint && <strong dir="ltr">{Number(value.latitude).toFixed(6)}, {Number(value.longitude).toFixed(6)}</strong>}
      </div>
      {mapError && <p className="warehouse-location-error" role="status">{mapError}</p>}
      {!selectedCity?.latitude && cityCode && <p className="warehouse-location-note">مختصات مرکز این شهر در فهرست مرجع موجود نیست؛ نقشه روی مرکز استان قرار گرفته است.</p>}
    </section>
  );
}
