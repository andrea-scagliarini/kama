import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  APILoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { PropertyLocationConfig } from '../types';
import {
  CheckIcon,
  CopyIcon,
  MapPinIcon,
  NavigationIcon,
  SearchIcon,
} from './Icons';

const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
const ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];

type PoiCategoryId = 'dining' | 'transit' | 'attractions' | 'services';

interface PoiCategoryConfig {
  id: PoiCategoryId;
  label: string;
  includedPrimaryTypes: string[];
  pinBg: string;
  pinBorder: string;
}

const POI_CATEGORIES: PoiCategoryConfig[] = [
  {
    id: 'dining',
    label: 'Ristoranti & Caffè',
    includedPrimaryTypes: ['restaurant', 'cafe'],
    pinBg: '#d97706',
    pinBorder: '#92400e',
  },
  {
    id: 'transit',
    label: 'Stazioni & Bus',
    includedPrimaryTypes: ['train_station', 'bus_station', 'transit_station'],
    pinBg: '#0284c7',
    pinBorder: '#075985',
  },
  {
    id: 'attractions',
    label: 'Attrazioni & Mare',
    includedPrimaryTypes: ['tourist_attraction', 'museum', 'park'],
    pinBg: '#059669',
    pinBorder: '#065f46',
  },
  {
    id: 'services',
    label: 'Parcheggi & Servizi',
    includedPrimaryTypes: ['parking', 'pharmacy', 'supermarket'],
    pinBg: '#475569',
    pinBorder: '#1e293b',
  },
];

const RADIUS_OPTIONS = [
  { value: 800, label: '800 m' },
  { value: 1500, label: '1,5 km' },
  { value: 3000, label: '3 km' },
  { value: 5000, label: '5 km' },
];

type TravelModeOption = 'DRIVING' | 'WALKING' | 'TRANSIT';

const TRAVEL_MODES: { id: TravelModeOption; label: string }[] = [
  { id: 'DRIVING', label: 'Auto' },
  { id: 'WALKING', label: 'A piedi' },
  { id: 'TRANSIT', label: 'Trasporti' },
];

interface NearbyPlaceItem {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  googleMapsUri?: string;
  rating?: number | null;
  userRatingCount?: number | null;
  typeLabel?: string;
  distanceMeters: number;
}

interface RouteOrigin {
  label: string;
  lat: number;
  lng: number;
}

interface RouteSummary {
  originLabel: string;
  travelMode: TravelModeOption;
  distanceMeters: number;
  durationMillis: number;
}

interface PropertyMapProps {
  propertyLocation: PropertyLocationConfig;
  onUpdatePropertyLocation: (next: PropertyLocationConfig) => void;
  onNotify: (msg: string) => void;
}

function isQuotaError(err: unknown): boolean {
  const text =
    err instanceof Error
      ? `${err.name} ${err.message}`
      : typeof err === 'string'
      ? err
      : JSON.stringify(err ?? '');
  const upper = text.toUpperCase();
  return (
    upper.includes('RESOURCE_EXHAUSTED') ||
    upper.includes('OVER_QUERY_LIMIT') ||
    upper.includes('QUOTA') ||
    upper.includes('429')
  );
}

function haversineMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const R = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

function formatDistance(meters: number): string {
  if (meters < 1000) return `${meters} m`;
  return `${(meters / 1000).toFixed(1).replace('.', ',')} km`;
}

function formatDuration(millis: number): string {
  const totalMinutes = Math.max(1, Math.round(millis / 60000));
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins > 0 ? `${hours} h ${mins} min` : `${hours} h`;
}

/**
 * Imperative Places API (New) PlaceAutocompleteElement wrapper (CF8 compliant).
 */
interface PlacesAutocompleteBoxProps {
  placeholder: string;
  biasLat: number;
  biasLng: number;
  onPlaceSelected: (place: {
    id?: string;
    name: string;
    address: string;
    lat: number;
    lng: number;
    googleMapsUri?: string;
  }) => void;
  onError: (msg: string) => void;
}

const PlacesAutocompleteBox: React.FC<PlacesAutocompleteBoxProps> = ({
  placeholder,
  biasLat,
  biasLng,
  onPlaceSelected,
  onError,
}) => {
  const placesLib = useMapsLibrary('places');
  const containerRef = useRef<HTMLDivElement>(null);
  const onSelectRef = useRef(onPlaceSelected);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    onSelectRef.current = onPlaceSelected;
    onErrorRef.current = onError;
  });

  useEffect(() => {
    if (!placesLib || !containerRef.current) return;
    const host = containerRef.current;
    host.innerHTML = '';

    const autocomplete = new placesLib.PlaceAutocompleteElement({
      includedRegionCodes: ['it'],
      internalUsageAttributionIds: ATTRIBUTION_IDS,
      locationBias: {
        center: { lat: biasLat, lng: biasLng },
        radius: 35000,
      },
    });
    autocomplete.setAttribute('placeholder', placeholder);
    autocomplete.style.width = '100%';
    autocomplete.style.display = 'block';
    host.appendChild(autocomplete);

    const handleSelect = (e: Event) => {
      const event = e as unknown as google.maps.places.PlacePredictionSelectEvent;
      const prediction = event.placePrediction;
      if (!prediction) return;
      const place = prediction.toPlace();
      void place
        .fetchFields({
          fields: ['id', 'displayName', 'formattedAddress', 'location', 'googleMapsURI'],
        })
        .then(() => {
          const loc = place.location;
          if (!loc) {
            onErrorRef.current('Coordinate non disponibili per il luogo selezionato.');
            return;
          }
          onSelectRef.current({
            id: place.id ?? undefined,
            name: place.displayName ?? place.formattedAddress ?? 'Posizione selezionata',
            address: place.formattedAddress ?? '',
            lat: loc.lat(),
            lng: loc.lng(),
            googleMapsUri: place.googleMapsURI ?? undefined,
          });
        })
        .catch((err: unknown) => {
          if (isQuotaError(err)) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          }
          console.error('PlaceAutocomplete fetchFields error:', err);
          onErrorRef.current('Impossibile recuperare i dettagli dell’indirizzo.');
        });
    };

    autocomplete.addEventListener('gmp-select', handleSelect);
    return () => {
      autocomplete.removeEventListener('gmp-select', handleSelect);
      host.innerHTML = '';
    };
  }, [placesLib, placeholder, biasLat, biasLng]);

  return (
    <div
      ref={containerRef}
      className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white overflow-hidden focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-500/20"
    />
  );
};

interface PoiAdvancedMarkerProps {
  place: NearbyPlaceItem;
  category: PoiCategoryConfig;
  selected: boolean;
  onSelect: (id: string) => void;
  onClose: () => void;
  onRouteToProperty: (place: NearbyPlaceItem) => void;
}

const PoiAdvancedMarker: React.FC<PoiAdvancedMarkerProps> = ({
  place,
  category,
  selected,
  onSelect,
  onClose,
  onRouteToProperty,
}) => {
  const [markerRef, marker] = useAdvancedMarkerRef();

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: place.lat, lng: place.lng }}
        title={place.name}
        onClick={() => onSelect(place.id)}
      >
        <Pin
          background={selected ? '#0f172a' : category.pinBg}
          borderColor={selected ? '#020617' : category.pinBorder}
          glyphColor="#ffffff"
          scale={selected ? 1.18 : 0.95}
        />
      </AdvancedMarker>

      {selected && marker && (
        <InfoWindow anchor={marker} onCloseClick={onClose} maxWidth={260}>
          <div className="p-1 text-slate-900 space-y-1.5">
            <div className="font-semibold text-xs leading-snug">{place.name}</div>
            {place.typeLabel && (
              <div className="text-[11px] text-slate-500">{place.typeLabel}</div>
            )}
            {place.address && (
              <div className="text-[11px] text-slate-600 leading-snug">
                {place.address}
              </div>
            )}
            <div className="flex items-center gap-3 text-[11px] font-mono text-slate-700 pt-0.5">
              <span>Distanza: {formatDistance(place.distanceMeters)}</span>
              {typeof place.rating === 'number' && (
                <span>★ {place.rating.toFixed(1)}</span>
              )}
            </div>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => onRouteToProperty(place)}
                className="px-2 py-1 text-[11px] font-semibold bg-indigo-600 text-white rounded hover:bg-indigo-700 transition-colors"
              >
                Percorso al B&amp;B
              </button>
              {place.googleMapsUri && (
                <a
                  href={place.googleMapsUri}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] font-semibold text-indigo-700 underline hover:text-indigo-800"
                >
                  Google Maps
                </a>
              )}
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
};

interface MapEffectsControllerProps {
  propertyLat: number;
  propertyLng: number;
  selectedCategoryId: PoiCategoryId;
  searchRadiusMeters: number;
  searchVersion: number;
  routeOrigin: RouteOrigin | null;
  travelMode: TravelModeOption;
  routeRequestVersion: number;
  onPlacesLoaded: (items: NearbyPlaceItem[]) => void;
  onPlacesLoading: (loading: boolean) => void;
  onPlacesError: (err: string | null) => void;
  onRouteComputed: (summary: RouteSummary | null) => void;
  onRouteLoading: (loading: boolean) => void;
  onRouteError: (err: string | null) => void;
}

const MapEffectsController: React.FC<MapEffectsControllerProps> = ({
  propertyLat,
  propertyLng,
  selectedCategoryId,
  searchRadiusMeters,
  searchVersion,
  routeOrigin,
  travelMode,
  routeRequestVersion,
  onPlacesLoaded,
  onPlacesLoading,
  onPlacesError,
  onRouteComputed,
  onRouteLoading,
  onRouteError,
}) => {
  const map = useMap();
  const placesLib = useMapsLibrary('places');
  const routesLib = useMapsLibrary('routes');

  const onPlacesLoadedRef = useRef(onPlacesLoaded);
  const onPlacesLoadingRef = useRef(onPlacesLoading);
  const onPlacesErrorRef = useRef(onPlacesError);
  const onRouteComputedRef = useRef(onRouteComputed);
  const onRouteLoadingRef = useRef(onRouteLoading);
  const onRouteErrorRef = useRef(onRouteError);

  useEffect(() => {
    onPlacesLoadedRef.current = onPlacesLoaded;
    onPlacesLoadingRef.current = onPlacesLoading;
    onPlacesErrorRef.current = onPlacesError;
    onRouteComputedRef.current = onRouteComputed;
    onRouteLoadingRef.current = onRouteLoading;
    onRouteErrorRef.current = onRouteError;
  });

  // 1. Center camera cleanly when property location changes
  const prevCenterRef = useRef<string>('');
  useEffect(() => {
    if (!map) return;
    const key = `${propertyLat.toFixed(5)},${propertyLng.toFixed(5)}`;
    if (prevCenterRef.current && prevCenterRef.current !== key) {
      map.panTo({ lat: propertyLat, lng: propertyLng });
      map.setZoom(14);
    }
    prevCenterRef.current = key;
  }, [map, propertyLat, propertyLng]);

  // 2. Nearby Search (Places API New) with strict primitive deps & in-flight dedup
  const lastPlacesKeyRef = useRef<string | null>(null);
  const inFlightPlacesRef = useRef<{
    key: string;
    promise: Promise<{ places: google.maps.places.Place[] }>;
  } | null>(null);

  useEffect(() => {
    if (!placesLib) return;
    const category =
      POI_CATEGORIES.find((c) => c.id === selectedCategoryId) ?? POI_CATEGORIES[0];
    const requestKey = `${propertyLat.toFixed(5)},${propertyLng.toFixed(5)}:${selectedCategoryId}:${searchRadiusMeters}:${searchVersion}`;
    if (lastPlacesKeyRef.current === requestKey) return;

    let cancelled = false;
    let activePromise: Promise<{ places: google.maps.places.Place[] }>;

    if (inFlightPlacesRef.current?.key === requestKey) {
      activePromise = inFlightPlacesRef.current.promise;
    } else {
      activePromise = placesLib.Place.searchNearby({
        fields: [
          'id',
          'displayName',
          'formattedAddress',
          'location',
          'googleMapsURI',
          'rating',
          'userRatingCount',
          'primaryTypeDisplayName',
        ],
        locationRestriction: {
          center: { lat: propertyLat, lng: propertyLng },
          radius: searchRadiusMeters,
        },
        includedPrimaryTypes: category.includedPrimaryTypes,
        maxResultCount: 10,
        rankPreference: placesLib.SearchNearbyRankPreference.POPULARITY,
        internalUsageAttributionIds: ATTRIBUTION_IDS,
      });
      inFlightPlacesRef.current = { key: requestKey, promise: activePromise };
    }

    onPlacesLoadingRef.current(true);
    onPlacesErrorRef.current(null);

    activePromise
      .then(({ places }) => {
        if (cancelled) return;
        if (inFlightPlacesRef.current?.key === requestKey) {
          inFlightPlacesRef.current = null;
        }
        lastPlacesKeyRef.current = requestKey;
        onPlacesLoadingRef.current(false);

        const originCoord = { lat: propertyLat, lng: propertyLng };
        const items: NearbyPlaceItem[] = (places ?? [])
          .filter((p) => Boolean(p.location))
          .map((p, idx) => {
            const loc = p.location!;
            const lat = loc.lat();
            const lng = loc.lng();
            return {
              id: p.id || `poi-${idx}`,
              name: p.displayName || 'Punto di interesse',
              address: p.formattedAddress || '',
              lat,
              lng,
              googleMapsUri: p.googleMapsURI ?? undefined,
              rating: p.rating ?? null,
              userRatingCount: p.userRatingCount ?? null,
              typeLabel: p.primaryTypeDisplayName ?? undefined,
              distanceMeters: haversineMeters(originCoord, { lat, lng }),
            };
          })
          .sort((a, b) => a.distanceMeters - b.distanceMeters);

        onPlacesLoadedRef.current(items);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightPlacesRef.current?.key === requestKey) {
          inFlightPlacesRef.current = null;
        }
        lastPlacesKeyRef.current = requestKey;
        onPlacesLoadingRef.current(false);
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        console.error('Place.searchNearby error:', err);
        onPlacesErrorRef.current(
          'Impossibile caricare i punti di interesse nelle vicinanze. Verifica connessione o quota API.'
        );
      });

    return () => {
      cancelled = true;
    };
  }, [
    placesLib,
    propertyLat,
    propertyLng,
    selectedCategoryId,
    searchRadiusMeters,
    searchVersion,
  ]);

  // 3. Modern Routes API calculation with useRef polylines & strict primitive deps
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastRouteKeyRef = useRef<string | null>(null);
  const inFlightRouteRef = useRef<{
    key: string;
    promise: ReturnType<typeof google.maps.routes.Route.computeRoutes>;
  } | null>(null);
  const routeOriginRef = useRef(routeOrigin);
  useEffect(() => {
    routeOriginRef.current = routeOrigin;
  });

  const routeOriginLat = routeOrigin?.lat ?? null;
  const routeOriginLng = routeOrigin?.lng ?? null;
  const routeOriginLabel = routeOrigin?.label ?? '';

  useEffect(() => {
    if (routeOriginLat === null || routeOriginLng === null) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastRouteKeyRef.current = null;
      inFlightRouteRef.current = null;
      onRouteComputedRef.current(null);
      onRouteErrorRef.current(null);
      onRouteLoadingRef.current(false);
      return;
    }

    if (!routesLib || !map) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      onRouteLoadingRef.current(false);
      return;
    }

    const requestKey = `${routeOriginLat.toFixed(5)},${routeOriginLng.toFixed(5)}->${propertyLat.toFixed(5)},${propertyLng.toFixed(5)}:${travelMode}:${routeRequestVersion}`;
    if (lastRouteKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      onRouteLoadingRef.current(false);
      return;
    }

    let cancelled = false;
    let activePromise: ReturnType<typeof google.maps.routes.Route.computeRoutes>;

    if (inFlightRouteRef.current?.key === requestKey) {
      activePromise = inFlightRouteRef.current.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];

      const request: google.maps.routes.ComputeRoutesRequest = {
        origin: { lat: routeOriginLat, lng: routeOriginLng },
        destination: { lat: propertyLat, lng: propertyLng },
        travelMode,
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
        internalUsageAttributionIds: ATTRIBUTION_IDS,
      };
      activePromise = routesLib.Route.computeRoutes(request);
      inFlightRouteRef.current = { key: requestKey, promise: activePromise };
    }

    onRouteLoadingRef.current(true);
    onRouteErrorRef.current(null);

    activePromise
      .then(({ routes }) => {
        if (cancelled) return;
        if (inFlightRouteRef.current?.key === requestKey) {
          inFlightRouteRef.current = null;
        }
        lastRouteKeyRef.current = requestKey;
        onRouteLoadingRef.current(false);

        const primaryRoute = routes?.[0];
        if (!primaryRoute) {
          onRouteComputedRef.current(null);
          onRouteErrorRef.current(
            'Nessun percorso disponibile con la modalità selezionata.'
          );
          return;
        }

        const newPolylines = primaryRoute.createPolylines();
        newPolylines.forEach((polyline) => {
          polyline.setOptions({
            strokeColor: '#4f46e5',
            strokeOpacity: 0.9,
            strokeWeight: 5,
          });
          polyline.setMap(map);
        });
        polylinesRef.current = newPolylines;

        if (primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport, 48);
        }

        onRouteComputedRef.current({
          originLabel: routeOriginRef.current?.label || routeOriginLabel,
          travelMode,
          distanceMeters: primaryRoute.distanceMeters ?? 0,
          durationMillis: primaryRoute.durationMillis ?? 0,
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRouteRef.current?.key === requestKey) {
          inFlightRouteRef.current = null;
        }
        lastRouteKeyRef.current = requestKey;
        onRouteLoadingRef.current(false);
        onRouteComputedRef.current(null);
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        console.error('Route.computeRoutes error:', err);
        onRouteErrorRef.current(
          'Impossibile calcolare il percorso in questo momento.'
        );
      });

    return () => {
      cancelled = true;
    };
  }, [
    routesLib,
    map,
    routeOriginLat,
    routeOriginLng,
    routeOriginLabel,
    propertyLat,
    propertyLng,
    travelMode,
    routeRequestVersion,
  ]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
};

const ApiStatusBanner: React.FC = () => {
  const status = useApiLoadingStatus();
  if (
    status !== APILoadingStatus.FAILED &&
    status !== APILoadingStatus.AUTH_FAILURE
  ) {
    return null;
  }

  return (
    <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
      Impossibile inizializzare la mappa Google Maps. Verifica la validità della chiave API o le restrizioni di dominio.
    </div>
  );
};

const PropertyMapInner: React.FC<PropertyMapProps> = ({
  propertyLocation,
  onUpdatePropertyLocation,
  onNotify,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<PoiCategoryId>('dining');
  const [searchRadius, setSearchRadius] = useState<number>(1500);
  const [searchVersion, setSearchVersion] = useState<number>(0);

  const [nearbyPlaces, setNearbyPlaces] = useState<NearbyPlaceItem[]>([]);
  const [placesLoading, setPlacesLoading] = useState<boolean>(false);
  const [placesError, setPlacesError] = useState<string | null>(null);
  const [selectedPoiId, setSelectedPoiId] = useState<string | null>(null);

  const [propertyInfoOpen, setPropertyInfoOpen] = useState<boolean>(false);
  const [propertyMarkerRef, propertyMarker] = useAdvancedMarkerRef();

  const [routeOrigin, setRouteOrigin] = useState<RouteOrigin | null>(null);
  const [travelMode, setTravelMode] = useState<TravelModeOption>('DRIVING');
  const [routeRequestVersion, setRouteRequestVersion] = useState<number>(0);
  const [routeSummary, setRouteSummary] = useState<RouteSummary | null>(null);
  const [routeLoading, setRouteLoading] = useState<boolean>(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [originMarkerRef, originMarker] = useAdvancedMarkerRef();
  const [originInfoOpen, setOriginInfoOpen] = useState<boolean>(false);
  const [copiedDirections, setCopiedDirections] = useState<boolean>(false);

  const activeCategoryConfig = useMemo(
    () => POI_CATEGORIES.find((c) => c.id === selectedCategory) ?? POI_CATEGORIES[0],
    [selectedCategory]
  );

  const handlePropertyAutocomplete = useCallback(
    (place: {
      id?: string;
      name: string;
      address: string;
      lat: number;
      lng: number;
      googleMapsUri?: string;
    }) => {
      onUpdatePropertyLocation({
        name: place.name,
        address: place.address || place.name,
        lat: place.lat,
        lng: place.lng,
        placeId: place.id,
        googleMapsUri: place.googleMapsUri,
      });
      setSelectedPoiId(null);
      setPropertyInfoOpen(true);
      onNotify(`Posizione struttura aggiornata: ${place.name}`);
    },
    [onUpdatePropertyLocation, onNotify]
  );

  const handleOriginAutocomplete = useCallback(
    (place: {
      name: string;
      address: string;
      lat: number;
      lng: number;
    }) => {
      setRouteOrigin({
        label: place.address ? `${place.name} (${place.address})` : place.name,
        lat: place.lat,
        lng: place.lng,
      });
      setRouteRequestVersion((v) => v + 1);
    },
    []
  );

  const handleRouteFromPoi = useCallback((place: NearbyPlaceItem) => {
    setRouteOrigin({
      label: place.name,
      lat: place.lat,
      lng: place.lng,
    });
    setRouteRequestVersion((v) => v + 1);
    setSelectedPoiId(null);
  }, []);

  const handleCopyArrivalInstructions = () => {
    if (!routeSummary) return;
    const modeIt =
      routeSummary.travelMode === 'DRIVING'
        ? 'in auto'
        : routeSummary.travelMode === 'WALKING'
        ? 'a piedi'
        : 'con i mezzi pubblici';
    const mapsLink =
      propertyLocation.googleMapsUri ||
      `https://www.google.com/maps/search/?api=1&query=${propertyLocation.lat},${propertyLocation.lng}`;
    const text = `Indicazioni di arrivo per ${propertyLocation.name}\nIndirizzo: ${propertyLocation.address}\nPartenza da: ${routeSummary.originLabel}\nDistanza stimata: ${formatDistance(routeSummary.distanceMeters)} (${formatDuration(routeSummary.durationMillis)} ${modeIt})\nApri su Google Maps: ${mapsLink}`;

    navigator.clipboard.writeText(text).then(() => {
      setCopiedDirections(true);
      onNotify('Indicazioni stradali copiate negli appunti');
      setTimeout(() => setCopiedDirections(false), 2200);
    });
  };

  return (
    <div className="space-y-6 animate-view-enter">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Mappa &amp; Territorio
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Localizzazione della struttura, punti di interesse circostanti in tempo reale e percorsi per gli ospiti.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="px-3.5 py-2 rounded-lg bg-white border border-slate-200 text-xs flex items-center gap-2.5">
            <MapPinIcon className="w-4 h-4 text-indigo-600 shrink-0" />
            <div className="min-w-0">
              <div className="font-semibold text-slate-900 truncate max-w-[240px]">
                {propertyLocation.name}
              </div>
              <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                {propertyLocation.lat.toFixed(5)}, {propertyLocation.lng.toFixed(5)}
              </div>
            </div>
          </div>

          <a
            href={
              propertyLocation.googleMapsUri ||
              `https://www.google.com/maps/search/?api=1&query=${propertyLocation.lat},${propertyLocation.lng}`
            }
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors"
          >
            <NavigationIcon className="w-3.5 h-3.5" />
            <span>Apri in Google Maps</span>
          </a>
        </div>
      </div>

      <ApiStatusBanner />

      {/* Property Address Search & Route Origin Bar */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-slate-200/80 p-4 shadow-sm space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <SearchIcon className="w-3.5 h-3.5 text-indigo-600" />
              <span>Imposta indirizzo del tuo B&amp;B</span>
            </label>
            <span className="text-[11px] text-slate-400 truncate max-w-[220px]">
              {propertyLocation.address}
            </span>
          </div>
          <PlacesAutocompleteBox
            placeholder="Cerca indirizzo o nome struttura in Italia..."
            biasLat={propertyLocation.lat}
            biasLng={propertyLocation.lng}
            onPlaceSelected={handlePropertyAutocomplete}
            onError={(msg) => onNotify(msg)}
          />
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 p-4 shadow-sm space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <NavigationIcon className="w-3.5 h-3.5 text-emerald-600" />
              <span>Calcola percorso da punto di arrivo (es. stazione, aeroporto)</span>
            </label>
            {routeOrigin && (
              <button
                type="button"
                onClick={() => {
                  setRouteOrigin(null);
                  setRouteSummary(null);
                  setRouteError(null);
                }}
                className="text-[11px] font-semibold text-slate-500 hover:text-slate-900"
              >
                Rimuovi percorso
              </button>
            )}
          </div>
          <PlacesAutocompleteBox
            placeholder="Es. Stazione Bari Centrale, Aeroporto..."
            biasLat={propertyLocation.lat}
            biasLng={propertyLocation.lng}
            onPlaceSelected={handleOriginAutocomplete}
            onError={(msg) => onNotify(msg)}
          />
        </div>
      </div>

      {/* Main Map + POI Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Sidebar: Nearby POIs & Route Card */}
        <div className="lg:col-span-5 space-y-4">
          {/* Active Route Summary Card */}
          {(routeLoading || routeSummary || routeError) && (
            <div className="bg-white rounded-xl border border-indigo-200 p-4 shadow-sm space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Percorso verso il B&amp;B
                </h3>
                <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg">
                  {TRAVEL_MODES.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setTravelMode(m.id)}
                      className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                        travelMode === m.id
                          ? 'bg-white text-indigo-700 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {routeLoading && (
                <p className="text-xs text-slate-500">Calcolo percorso in corso...</p>
              )}
              {routeError && (
                <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                  {routeError}
                </p>
              )}
              {routeSummary && !routeLoading && (
                <div className="space-y-3">
                  <div className="text-xs text-slate-600">
                    Da: <strong className="text-slate-900">{routeSummary.originLabel}</strong>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80">
                      <div className="text-[11px] text-slate-500">Distanza</div>
                      <div className="font-mono tabular-nums text-base font-bold text-slate-900 mt-0.5">
                        {formatDistance(routeSummary.distanceMeters)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80">
                      <div className="text-[11px] text-slate-500">Tempo stimato</div>
                      <div className="font-mono tabular-nums text-base font-bold text-indigo-700 mt-0.5">
                        {formatDuration(routeSummary.durationMillis)}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyArrivalInstructions}
                    className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 transition-colors"
                  >
                    {copiedDirections ? (
                      <>
                        <CheckIcon className="w-3.5 h-3.5" />
                        <span>Indicazioni copiate</span>
                      </>
                    ) : (
                      <>
                        <CopyIcon className="w-3.5 h-3.5" />
                        <span>Copia indicazioni per l&apos;ospite</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Nearby Explorer Card */}
          <div className="bg-white rounded-xl border border-slate-200/80 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-100 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    Punti di Interesse nei Dintorni
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Risultati live da Google Places nel raggio selezionato
                  </p>
                </div>
                <select
                  aria-label="Raggio di ricerca"
                  value={searchRadius}
                  onChange={(e) => setSearchRadius(Number(e.target.value))}
                  className="px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none"
                >
                  {RADIUS_OPTIONS.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {POI_CATEGORIES.map((cat) => {
                  const active = cat.id === selectedCategory;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setSelectedCategory(cat.id);
                        setSelectedPoiId(null);
                      }}
                      className={`px-2.5 py-2 rounded-lg text-xs font-semibold text-left border transition-colors flex items-center gap-2 ${
                        active
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-700 border-slate-200/80 hover:bg-slate-100'
                      }`}
                    >
                      <span
                        className="w-2 h-2 rounded-sm shrink-0"
                        style={{ backgroundColor: cat.pinBg }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{cat.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="divide-y divide-slate-100 max-h-[380px] overflow-y-auto">
              {placesLoading && (
                <div className="p-6 text-center text-xs text-slate-500">
                  Ricerca luoghi nelle vicinanze...
                </div>
              )}

              {placesError && !placesLoading && (
                <div className="p-4 text-xs text-rose-700 bg-rose-50 space-y-2">
                  <p>{placesError}</p>
                  <button
                    type="button"
                    onClick={() => setSearchVersion((v) => v + 1)}
                    className="font-semibold underline hover:text-rose-900"
                  >
                    Riprova ricerca
                  </button>
                </div>
              )}

              {!placesLoading && !placesError && nearbyPlaces.length === 0 && (
                <div className="p-6 text-center text-xs text-slate-500">
                  Nessun luogo trovato in questa categoria entro {formatDistance(searchRadius)}. Prova ad aumentare il raggio.
                </div>
              )}

              {!placesLoading &&
                !placesError &&
                nearbyPlaces.map((place) => {
                  const isSelected = selectedPoiId === place.id;
                  return (
                    <div
                      key={place.id}
                      className={`p-3.5 transition-colors ${
                        isSelected ? 'bg-indigo-50/50' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedPoiId(place.id)}
                          className="text-left min-w-0 flex-1"
                        >
                          <div className="text-xs font-semibold text-slate-900 truncate">
                            {place.name}
                          </div>
                          {place.typeLabel && (
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {place.typeLabel}
                            </div>
                          )}
                          {place.address && (
                            <div className="text-[11px] text-slate-500 truncate mt-0.5">
                              {place.address}
                            </div>
                          )}
                        </button>
                        <div className="text-right shrink-0">
                          <div className="font-mono tabular-nums text-xs font-semibold text-slate-800">
                            {formatDistance(place.distanceMeters)}
                          </div>
                          {typeof place.rating === 'number' && (
                            <div className="font-mono tabular-nums text-[11px] text-amber-700 mt-0.5">
                              ★ {place.rating.toFixed(1)}
                              {place.userRatingCount ? ` (${place.userRatingCount})` : ''}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="mt-2 flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => handleRouteFromPoi(place)}
                          className="text-[11px] font-semibold text-indigo-700 hover:text-indigo-900"
                        >
                          Calcola percorso al B&amp;B
                        </button>
                        {place.googleMapsUri && (
                          <a
                            href={place.googleMapsUri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[11px] font-medium text-slate-500 hover:text-slate-900 underline"
                          >
                            Vedi su Google Maps
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>

        {/* Right Interactive Google Map */}
        <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-4 text-slate-600">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <span className="w-2.5 h-2.5 rounded-sm bg-indigo-600 inline-block" />
                <span>Struttura B&amp;B</span>
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium">
                <span
                  className="w-2.5 h-2.5 rounded-sm inline-block"
                  style={{ backgroundColor: activeCategoryConfig.pinBg }}
                />
                <span>{activeCategoryConfig.label} ({nearbyPlaces.length})</span>
              </span>
            </div>
            <span className="text-[11px] text-slate-400">
              Clicca su un segnaposto per dettagli e percorso
            </span>
          </div>

          <div className="w-full h-[460px] lg:h-[580px] relative">
            <GoogleMap
              defaultCenter={{
                lat: propertyLocation.lat,
                lng: propertyLocation.lng,
              }}
              defaultZoom={14}
              mapId="DEMO_MAP_ID"
              gestureHandling="greedy"
              internalUsageAttributionIds={ATTRIBUTION_IDS}
              style={{ width: '100%', height: '100%' }}
            >
              <MapEffectsController
                propertyLat={propertyLocation.lat}
                propertyLng={propertyLocation.lng}
                selectedCategoryId={selectedCategory}
                searchRadiusMeters={searchRadius}
                searchVersion={searchVersion}
                routeOrigin={routeOrigin}
                travelMode={travelMode}
                routeRequestVersion={routeRequestVersion}
                onPlacesLoaded={setNearbyPlaces}
                onPlacesLoading={setPlacesLoading}
                onPlacesError={setPlacesError}
                onRouteComputed={setRouteSummary}
                onRouteLoading={setRouteLoading}
                onRouteError={setRouteError}
              />

              {/* B&B Property Marker */}
              <AdvancedMarker
                ref={propertyMarkerRef}
                position={{
                  lat: propertyLocation.lat,
                  lng: propertyLocation.lng,
                }}
                title={propertyLocation.name}
                zIndex={100}
                onClick={() => {
                  setSelectedPoiId(null);
                  setPropertyInfoOpen(true);
                }}
              >
                <Pin
                  background="#4f46e5"
                  borderColor="#312e81"
                  glyphColor="#ffffff"
                  scale={1.25}
                />
              </AdvancedMarker>

              {propertyInfoOpen && propertyMarker && (
                <InfoWindow
                  anchor={propertyMarker}
                  onCloseClick={() => setPropertyInfoOpen(false)}
                  maxWidth={250}
                >
                  <div className="p-1 text-slate-900 space-y-1">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-indigo-700">
                      La tua struttura
                    </div>
                    <div className="text-xs font-bold">{propertyLocation.name}</div>
                    <div className="text-[11px] text-slate-600">
                      {propertyLocation.address}
                    </div>
                  </div>
                </InfoWindow>
              )}

              {/* Route Origin Marker (if outside POI list or active route) */}
              {routeOrigin && (
                <>
                  <AdvancedMarker
                    ref={originMarkerRef}
                    position={{ lat: routeOrigin.lat, lng: routeOrigin.lng }}
                    title={routeOrigin.label}
                    zIndex={90}
                    onClick={() => setOriginInfoOpen(true)}
                  >
                    <Pin
                      background="#059669"
                      borderColor="#065f46"
                      glyphColor="#ffffff"
                      scale={1.1}
                    />
                  </AdvancedMarker>
                  {originInfoOpen && originMarker && (
                    <InfoWindow
                      anchor={originMarker}
                      onCloseClick={() => setOriginInfoOpen(false)}
                    >
                      <div className="p-1 text-xs font-semibold text-slate-900">
                        Partenza: {routeOrigin.label}
                      </div>
                    </InfoWindow>
                  )}
                </>
              )}

              {/* Live Nearby POI Markers */}
              {nearbyPlaces.map((place) => (
                <PoiAdvancedMarker
                  key={place.id}
                  place={place}
                  category={activeCategoryConfig}
                  selected={selectedPoiId === place.id}
                  onSelect={(id) => {
                    setPropertyInfoOpen(false);
                    setSelectedPoiId(id);
                  }}
                  onClose={() => setSelectedPoiId(null)}
                  onRouteToProperty={handleRouteFromPoi}
                />
              ))}
            </GoogleMap>
          </div>
        </div>
      </div>
    </div>
  );
};

const PropertyMap: React.FC<PropertyMapProps> = (props) => {
  if (!MAPS_API_KEY) {
    return (
      <div className="space-y-4 animate-view-enter">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Mappa &amp; Territorio
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Integrazione Google Maps Platform per localizzazione e servizi vicini.
          </p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center space-y-2">
          <div className="w-10 h-10 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center mx-auto">
            <MapPinIcon className="w-5 h-5" />
          </div>
          <h3 className="font-display text-base font-bold text-slate-900">
            Chiave Google Maps non configurata
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Abilita la chiave Google Maps dalle impostazioni dell&apos;applet (variabile d&apos;ambiente{' '}
            <code className="font-mono text-slate-700">VITE_GOOGLE_MAPS_API_KEY</code>) e riavvia il server di sviluppo.
          </p>
        </div>
      </div>
    );
  }

  return (
    <APIProvider apiKey={MAPS_API_KEY} language="it" region="IT">
      <PropertyMapInner {...props} />
    </APIProvider>
  );
};

export default PropertyMap;
