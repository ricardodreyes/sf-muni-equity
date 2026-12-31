import { useEffect, useRef, useState } from 'react'
import mapboxgl from 'mapbox-gl'
import { useTheme } from '../ThemeContext'
import { checkMapLoad } from '../mapUsage'
import { routesByShortId } from '../data/routes'

mapboxgl.accessToken = import.meta.env.VITE_MAPBOX_TOKEN

const LIGHT_STYLE = 'mapbox://styles/mapbox/light-v11'
const DARK_STYLE = 'mapbox://styles/mapbox/dark-v11'

const PURPLE_GREEN = ['#7b3294', '#c2a5cf', '#f7f7f7', '#a6dba0', '#008837']

function classifyPerformance(pctOnTime) {
  if (pctOnTime >= 65) return 'good'
  if (pctOnTime >= 50) return 'fair'
  return 'poor'
}

function esc(val) {
  return String(val).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export default function Map({ onRouteClick, className = '' }) {
  const mapContainer = useRef(null)
  const map = useRef(null)
  const [layerMode, setLayerMode] = useState('income')
  const [loading, setLoading] = useState(true)
  const [blocked, setBlocked] = useState(null)
  const [warning, setWarning] = useState(null)
  const { dark } = useTheme()
  const darkRef = useRef(dark)
  const layerModeRef = useRef('income')
  const mapData = useRef(null)
  const styleReady = useRef(false)

  // Check usage limit before creating map
  useEffect(() => {
    if (map.current) return

    const usage = checkMapLoad()
    if (!usage.allowed) {
      setBlocked(usage.warning)
      setLoading(false)
      return
    }
    if (usage.warning) {
      setWarning(usage.warning)
    }

    map.current = new mapboxgl.Map({
      container: mapContainer.current,
      style: dark ? DARK_STYLE : LIGHT_STYLE,
      center: [-122.44, 37.76],
      zoom: 11.5,
      maxBounds: [[-122.55, 37.69], [-122.33, 37.83]],
    })

    map.current.addControl(new mapboxgl.NavigationControl(), 'top-right')

    addHandlers()
    // Fires for the first style and again after every theme switch
    map.current.on('style.load', () => {
      styleReady.current = true
      addDataLayers()
    })

    loadMapData().then(data => {
      mapData.current = data
      addDataLayers()
      setLoading(false)
    })

    return () => {
      if (map.current) {
        map.current.remove()
        map.current = null
        styleReady.current = false
      }
    }
  }, [])

  // Switch map style on theme change (without re-creating the map)
  useEffect(() => {
    if (!map.current || darkRef.current === dark) return
    darkRef.current = dark
    styleReady.current = false
    // A diffed style swap drops our layers without firing style.load
    map.current.setStyle(dark ? DARK_STYLE : LIGHT_STYLE, { diff: false })
  }, [dark])

  async function loadMapData() {
    const [tractsRes, rawRoutesRes] = await Promise.all([
      fetch('/data/tracts.geojson').then(r => r.json()),
      fetch('/data/route-shapes.geojson').then(r => r.json()),
    ])

    // Patch route shapes with canonical stats from routes.json (geojson props
    // can be stale; routes.json is the source of truth).
    const routesRes = {
      ...rawRoutesRes,
      features: rawRoutesRes.features.map(f => {
        const live = routesByShortId[f.properties.route_id]
        if (!live) return f
        return {
          ...f,
          properties: {
            ...f.properties,
            route_id: live.route_id_short,
            route_id_long: live.route_id,
            route_name: live.route_name,
            avg_delay_min: live.avg_delay_min,
            pct_on_time: live.pct_on_time,
            performance: classifyPerformance(live.pct_on_time),
          },
        }
      }),
    }

    return { tracts: tractsRes, routes: routesRes }
  }

  // Needs both the style and the data; whichever arrives second draws the layers
  function addDataLayers() {
    if (!map.current || !styleReady.current || !mapData.current || map.current.getSource('tracts')) return

    // Census tracts choropleth
    map.current.addSource('tracts', { type: 'geojson', data: mapData.current.tracts })

    map.current.addLayer({
      id: 'tracts-fill',
      type: 'fill',
      source: 'tracts',
      paint: {
        'fill-color': getFillColorExpr(layerModeRef.current),
        'fill-opacity': 0.6,
      },
    })

    map.current.addLayer({
      id: 'tracts-outline',
      type: 'line',
      source: 'tracts',
      paint: {
        'line-color': darkRef.current ? '#444' : '#666',
        'line-width': 0.5,
        'line-opacity': 0.4,
      },
    })

    // Route shapes
    map.current.addSource('routes', { type: 'geojson', data: mapData.current.routes })

    map.current.addLayer({
      id: 'routes-line',
      type: 'line',
      source: 'routes',
      paint: {
        'line-color': [
          'case',
          ['==', ['get', 'performance'], 'good'], '#22c55e',
          ['==', ['get', 'performance'], 'fair'], '#eab308',
          '#ef4444',
        ],
        'line-width': 3,
        'line-opacity': 0.85,
      },
      layout: { 'line-cap': 'round', 'line-join': 'round' },
    })
  }

  function addHandlers() {
    // Hover popup for tracts
    const popup = new mapboxgl.Popup({ closeButton: false, closeOnClick: false })
    map.current.on('mousemove', 'tracts-fill', (e) => {
      map.current.getCanvas().style.cursor = 'pointer'
      const props = e.features[0].properties
      popup.setLngLat(e.lngLat).setHTML(`
        <strong>${esc(props.name)}</strong><br/>
        Median Income: $${Number(props.median_income).toLocaleString()}<br/>
        Avg Delay: ${esc(props.avg_delay_min)} min<br/>
        Routes: ${esc(props.num_routes)}
      `).addTo(map.current)
    })
    map.current.on('mouseleave', 'tracts-fill', () => {
      map.current.getCanvas().style.cursor = ''
      popup.remove()
    })

    // Hover popup for routes
    const routePopup = new mapboxgl.Popup({ closeButton: false, closeOnClick: false })
    map.current.on('mousemove', 'routes-line', (e) => {
      map.current.getCanvas().style.cursor = 'pointer'
      const props = e.features[0].properties
      routePopup.setLngLat(e.lngLat).setHTML(`
        <strong>${esc(props.route_name)}</strong><br/>
        Avg Delay: ${esc(props.avg_delay_min)} min<br/>
        On-time: ${esc(props.pct_on_time)}%
      `).addTo(map.current)
    })
    map.current.on('mouseleave', 'routes-line', () => {
      map.current.getCanvas().style.cursor = ''
      routePopup.remove()
    })

    // Click route line
    map.current.on('click', 'routes-line', (e) => {
      if (onRouteClick && e.features[0]) {
        // route_id has been normalized to the short id in the patched feature collection
        onRouteClick(e.features[0].properties.route_id)
      }
    })
  }

  function getFillColorExpr(mode) {
    return mode === 'income' ? getIncomeColorExpr() : getDelayColorExpr()
  }

  function getIncomeColorExpr() {
    return [
      'case',
      ['==', ['typeof', ['get', 'median_income']], 'number'],
      [
        'interpolate', ['linear'], ['get', 'median_income'],
        30000, '#7b3294', 60000, '#c2a5cf', 90000, '#f7f7f7',
        130000, '#a6dba0', 200000, '#008837',
      ],
      'rgba(150, 150, 150, 0.25)',
    ]
  }

  function getDelayColorExpr() {
    return [
      'case',
      ['==', ['typeof', ['get', 'avg_delay_min']], 'number'],
      [
        'interpolate', ['linear'], ['get', 'avg_delay_min'],
        0, '#008837', 1.5, '#a6dba0', 3, '#f7f7f7',
        4.5, '#c2a5cf', 6, '#7b3294',
      ],
      'rgba(150, 150, 150, 0.25)',
    ]
  }

  const toggleLayer = (mode) => {
    setLayerMode(mode)
    layerModeRef.current = mode
    if (!styleReady.current || !map.current?.getLayer('tracts-fill')) return

    map.current.setPaintProperty('tracts-fill', 'fill-color', getFillColorExpr(mode))
  }

  if (blocked) {
    return (
      <div className={`relative ${className}`}>
        <div className="w-full h-full bg-[var(--surface)] flex items-center justify-center p-8">
          <div className="text-center">
            <div className="text-[var(--accent)] font-semibold text-[13px] mb-1">Map unavailable</div>
            <p className="text-[12px] text-[var(--muted)]">{blocked}</p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className={`relative ${className}`}>
      <div ref={mapContainer} className="w-full h-full overflow-hidden" />

      {loading && (
        <div className="absolute inset-0 flex items-center justify-center bg-[var(--paper)]/80">
          <div className="text-[13px] text-[var(--muted)]">Loading map...</div>
        </div>
      )}

      {warning && (
        <div className="absolute top-3 right-14 bg-amber-50 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200 text-[11px] px-3 py-1.5 z-10 border border-amber-200 dark:border-amber-800" style={{ borderRadius: '3px' }}>
          {warning}
        </div>
      )}

      {/* Layer toggle */}
      <div className="absolute top-3 left-3 bg-[var(--surface)] border border-[var(--border)] p-0.5 flex gap-0.5 text-[11px] font-medium z-10" style={{ borderRadius: '3px' }}>
        <button
          onClick={() => toggleLayer('income')}
          className={`px-2.5 py-1 transition-colors ${
            layerMode === 'income'
              ? 'bg-[var(--ink)] text-[var(--paper)]'
              : 'text-[var(--muted)] hover:text-[var(--ink)]'
          }`}
          style={{ borderRadius: '2px' }}
        >
          Income
        </button>
        <button
          onClick={() => toggleLayer('delay')}
          className={`px-2.5 py-1 transition-colors ${
            layerMode === 'delay'
              ? 'bg-[var(--ink)] text-[var(--paper)]'
              : 'text-[var(--muted)] hover:text-[var(--ink)]'
          }`}
          style={{ borderRadius: '2px' }}
        >
          Delay
        </button>
      </div>

      {/* Legend */}
      <div className="absolute bottom-3 left-3 bg-[var(--surface)]/95 backdrop-blur border border-[var(--border)] p-2.5 text-[10px] z-10 text-[var(--muted)]" style={{ borderRadius: '3px' }}>
        <div className="font-semibold text-[var(--ink)] mb-1.5">
          {layerMode === 'income' ? 'Median Household Income' : 'Average Delay'}
        </div>
        <div className="flex items-center gap-1">
          {/* Income: low income (purple) on left, high (green) on right.
              Delay:  low delay (green) on left, high (purple) on right. */}
          <span>{layerMode === 'income' ? '$30k' : '0m'}</span>
          <div className="flex h-2.5 overflow-hidden" style={{ borderRadius: '1px' }}>
            {(layerMode === 'income' ? PURPLE_GREEN : [...PURPLE_GREEN].reverse()).map((c, i) => (
              <div key={`${layerMode}-${i}`} className="w-5" style={{ background: c }} />
            ))}
          </div>
          <span>{layerMode === 'income' ? '$200k+' : '6m+'}</span>
        </div>
        <div className="flex items-center gap-2.5 mt-1.5">
          <span className="flex items-center gap-1"><span className="w-3 h-[2px] bg-[#22c55e] inline-block" /> Good (&ge;65% on-time)</span>
          <span className="flex items-center gap-1"><span className="w-3 h-[2px] bg-[#eab308] inline-block" /> Fair (&ge;50%)</span>
          <span className="flex items-center gap-1"><span className="w-3 h-[2px] bg-[#ef4444] inline-block" /> Poor</span>
        </div>
      </div>
    </div>
  )
}
