'use client';

import React, { useState, useRef, useEffect } from 'react';
import { Camera, ImageUp, MapPin, CheckCircle, ArrowRight, ArrowLeft, AlertCircle, Sparkles, X, Search, Building, ShieldAlert } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { isLocationInMumbai, searchMumbaiPlaces, mapCoordinatesToCivicBoundary, MumbaiPlaceItem } from '@/lib/gis';
import wardsData from '@/data/mumbai-wards.json';
import { APP_BASE_PATH } from '@/lib/base-path';

// Photos are re-encoded in the browser before upload: the API accepts only JPEG/PNG/WebP data
// URLs up to 10 MB, while phones produce HEIC and 12+ MP files. Re-encoding also drops EXIF
// metadata (including GPS) from the uploaded photo.
const MAX_PHOTO_DIMENSION = 1600;
const MAX_INPUT_BYTES = 30 * 1024 * 1024;

async function fileToJpegDataUrl(file: File): Promise<string> {
  let source: CanvasImageSource;
  let width: number;
  let height: number;
  try {
    // imageOrientation applies the EXIF rotation, so portrait phone photos stay upright.
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    source = bitmap;
    width = bitmap.width;
    height = bitmap.height;
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('unreadable'));
        el.src = url;
      });
      source = img;
      width = img.naturalWidth;
      height = img.naturalHeight;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  const scale = Math.min(1, MAX_PHOTO_DIMENSION / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('unreadable');
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85);
}

const categories = [
  { id: '1', name: 'Garbage pile', icon: '🗑️', desc: 'Uncollected accumulated trash pile' },
  { id: '2', name: 'Overflowing garbage bin', icon: '🚮', desc: 'Public bin overflowing on ground' },
  { id: '3', name: 'Open dumping', icon: '⚠️', desc: 'Unauthorized open waste dumping' },
  { id: '4', name: 'Construction waste', icon: '🏗️', desc: 'Debris, concrete plaster or sand' },
  { id: '5', name: 'Illegal dumping', icon: '🚛', desc: 'Truck commercial dumping' },
  { id: '6', name: 'Sanitation issue', icon: '🚾', desc: 'Public toilet cleanliness/overflow' },
  { id: '7', name: 'Other civic issue', icon: '🔧', desc: 'Other public amenity concern' }
];

export default function ReportingWizard() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form State
  const [photoUrl, setPhotoUrl] = useState<string>('https://images.unsplash.com/photo-1530587191325-3db32d826c18?w=800&auto=format&fit=crop&q=60');
  const [latitude, setLatitude] = useState<number>(19.1360);
  const [longitude, setLongitude] = useState<number>(72.8320);
  const [locality, setLocality] = useState<string>('Andheri West, Ward K/West');
  const [locationStatus, setLocationStatus] = useState<'IDLE' | 'DETECTING' | 'SUCCESS' | 'DENIED'>('IDLE');
  
  // Camera & Upload state
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  // Dynamic categories from database
  const [dbCategories, setDbCategories] = useState<any[]>(categories);
  const [selectedCategory, setSelectedCategory] = useState<string>('Garbage pile');
  const [categoryId, setCategoryId] = useState<string>('Garbage pile');
  const [description, setDescription] = useState<string>('');
  const [severity, setSeverity] = useState<'LOW' | 'MEDIUM' | 'HIGH'>('MEDIUM');
  const [reporterName, setReporterName] = useState<string>('');
  const [reporterEmail, setReporterEmail] = useState<string>('');

  useEffect(() => {
    fetch(`${APP_BASE_PATH}/api/categories`)
      .then(res => res.json())
      .then(data => {
        if (data.success && data.data?.length > 0) {
          setDbCategories(data.data.map((c: any) => ({
            id: c.id,
            name: c.name,
            icon: c.icon === 'Trash2' ? '🗑️' : c.icon === 'Container' ? '🚮' : c.icon === 'AlertTriangle' ? '⚠️' : c.icon === 'Building2' ? '🏗️' : c.icon === 'Truck' ? '🚛' : c.icon === 'HelpCircle' ? '🔧' : '🚾',
            desc: c.description
          })));
          // Categories come back alphabetically; keep the most common one as the default.
          const initial = data.data.find((c: any) => c.name === 'Garbage pile') ?? data.data[0];
          setCategoryId(initial.id);
          setSelectedCategory(initial.name);
        }
      })
      .catch(() => {});
  }, []);

  // Bind camera stream to video element
  useEffect(() => {
    if (isCameraActive && cameraStream && videoRef.current) {
      videoRef.current.srcObject = cameraStream;
      videoRef.current.play().catch(console.error);
    }
  }, [isCameraActive, cameraStream]);

  // Clean up camera stream on unmount
  useEffect(() => {
    return () => {
      if (cameraStream) {
        cameraStream.getTracks().forEach(track => track.stop());
      }
    };
  }, [cameraStream]);

  const startCamera = async () => {
    setCameraError(null);
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Camera stream not available on this browser.');
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false
      });
      setCameraStream(stream);
      setIsCameraActive(true);
    } catch (err: any) {
      console.error('Camera access error:', err);
      setCameraError('Live camera feed unavailable. Use native camera or select photo from device.');
      if (cameraInputRef.current) {
        cameraInputRef.current.click();
      }
    }
  };

  const stopCamera = () => {
    if (cameraStream) {
      cameraStream.getTracks().forEach(track => track.stop());
      setCameraStream(null);
    }
    setIsCameraActive(false);
  };

  const capturePhoto = () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
      setPhotoUrl(dataUrl);
      stopCamera();
    }
  };

  const [photoProcessing, setPhotoProcessing] = useState(false);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    input.value = ''; // allow picking the same file again after an error
    if (!file) return;
    if (file.type && !file.type.startsWith('image/')) {
      setError('Please choose an image file (JPG, PNG, WebP or HEIC).');
      return;
    }
    if (file.size > MAX_INPUT_BYTES) {
      setError('Photo file is too large. Please choose a photo under 30 MB.');
      return;
    }
    if (isCameraActive) stopCamera();
    setPhotoProcessing(true);
    try {
      setPhotoUrl(await fileToJpegDataUrl(file));
      setError(null);
      setCameraError(null);
    } catch {
      setError('This photo format could not be read by your browser. Please choose a JPG or PNG photo.');
    } finally {
      setPhotoProcessing(false);
    }
  };

  // Mumbai Autocomplete & Geofence State
  const [areaSearchQuery, setAreaSearchQuery] = useState<string>('');
  const [showPlaceDropdown, setShowPlaceDropdown] = useState<boolean>(false);
  const [placeSuggestions, setPlaceSuggestions] = useState<MumbaiPlaceItem[]>([]);
  const [selectedWardCode, setSelectedWardCode] = useState<string>('K West');

  const isWithinMumbai = isLocationInMumbai(latitude, longitude);

  const handleAreaSearchChange = (query: string) => {
    setAreaSearchQuery(query);
    if (query.trim().length > 0) {
      const results = searchMumbaiPlaces(query);
      setPlaceSuggestions(results);
      setShowPlaceDropdown(true);
    } else {
      setPlaceSuggestions([]);
      setShowPlaceDropdown(false);
    }
  };

  const handleSelectPlace = (place: MumbaiPlaceItem) => {
    setLatitude(place.lat);
    setLongitude(place.lng);
    setLocality(`${place.name}`);
    setSelectedWardCode(place.wardCode);
    setAreaSearchQuery(place.name);
    setShowPlaceDropdown(false);
    setLocationStatus('SUCCESS');
    setError(null);
  };

  const handleSelectWard = (ward: typeof wardsData[0]) => {
    setLatitude(ward.centerLatitude);
    setLongitude(ward.centerLongitude);
    setLocality(`${ward.wardName}`);
    setSelectedWardCode(ward.wardCode);
    setAreaSearchQuery(ward.wardName);
    setLocationStatus('SUCCESS');
    setError(null);
  };

  const handleDetectLocation = () => {
    setLocationStatus('DETECTING');
    if (!navigator.geolocation) {
      setLocationStatus('DENIED');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setLatitude(lat);
        setLongitude(lng);

        if (!isLocationInMumbai(lat, lng)) {
          setLocationStatus('DENIED');
          setError('GPS location detected outside Mumbai. PriSEHAT-Pulse is strictly for Mumbai civic reporting (24 BMC Wards). Please select a Mumbai locality below.');
        } else {
          const mapping = mapCoordinatesToCivicBoundary(lat, lng);
          setLocality(mapping.locality);
          setSelectedWardCode(mapping.wardCode);
          setLocationStatus('SUCCESS');
          setError(null);
        }
      },
      () => {
        setLocationStatus('DENIED');
      },
      { timeout: 8000 }
    );
  };

  const handleSubmit = async () => {
    setLoading(true);
    setError(null);

    try {
      const res = await fetch(`${APP_BASE_PATH}/api/reports`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          categoryId: categoryId || '1',
          description: description || `Reported ${selectedCategory} issue.`,
          latitude,
          longitude,
          photoPath: photoUrl,
          severity,
          reporterName: reporterName || 'Anonymous Citizen',
          reporterEmail
        })
      });

      const data = await res.json();
      if (data.success && data.data?.publicReportId) {
        router.push(`/report/${data.data.publicReportId}`);
      } else {
        throw new Error(data.error || 'Failed to submit report');
      }
    } catch (err: any) {
      setError(err.message || 'Submission error');
      setLoading(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto bg-surface-card border border-hairline rounded-3xl shadow-xl p-6 sm:p-8 text-ink">
      {/* Hidden input for choosing an existing photo from the device / gallery */}
      <input
        type="file"
        ref={fileInputRef}
        accept="image/*"
        onChange={handleFileSelect}
        className="hidden"
      />

      {/* Hidden input for camera capture on mobile devices */}
      <input
        type="file"
        ref={cameraInputRef}
        accept="image/*"
        capture="environment"
        onChange={handleFileSelect}
        className="hidden"
      />

      {/* Progress Bar */}
      <div className="mb-6">
        <div className="flex items-center justify-between text-xs font-bold text-ink-muted mb-2">
          <span>STEP {step} OF 4</span>
          <span>{step === 1 ? 'Capture Evidence' : step === 2 ? 'Confirm Location' : step === 3 ? 'Select Category' : 'Review & Submit'}</span>
        </div>
        <div className="h-2 w-full bg-surface-subtle rounded-full overflow-hidden">
          <div
            className="h-full bg-red-600 transition-all duration-300"
            style={{ width: `${(step / 4) * 100}%` }}
          />
        </div>
      </div>

      {error && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 flex items-center gap-2 font-medium">
          <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
          {error}
        </div>
      )}

      {/* STEP 1: PHOTO CAPTURE */}
      {step === 1 && (
        <div className="space-y-6 animate-fadeIn">
          <div>
            <h2 className="text-xl font-black text-ink flex items-center gap-2">
              <Camera className="w-5 h-5 text-red-600" />
              Add Waste Photo
            </h2>
            <p className="text-xs text-ink-muted mt-1">
              Take a live photo with your camera, or upload one from your device.
            </p>
          </div>

          {cameraError && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800 flex items-center gap-2 font-medium">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
              {cameraError}
            </div>
          )}

          {/* Main Photo Container */}
          <div className="relative aspect-video rounded-2xl overflow-hidden border-2 border-dashed border-hairline-strong bg-surface-card flex flex-col items-center justify-center">
            {isCameraActive ? (
              <div className="relative w-full h-full flex flex-col items-center justify-center bg-black">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />
                {/* Camera controls overlay */}
                <div className="absolute bottom-4 left-0 right-0 flex items-center justify-center gap-4 px-4 bg-gradient-to-t from-black/80 via-black/40 to-transparent pt-6 pb-2">
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="px-4 py-2 bg-surface-subtle/80 hover:bg-surface-subtle text-ink rounded-full text-xs font-bold flex items-center gap-1 backdrop-blur-sm"
                  >
                    <X className="w-4 h-4" /> Cancel
                  </button>
                  <button
                    type="button"
                    onClick={capturePhoto}
                    className="px-6 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-full text-xs font-black flex items-center gap-2 shadow-lg shadow-red-600/50 scale-105 active:scale-95 transition"
                  >
                    <Camera className="w-4 h-4" /> SNAP PHOTO
                  </button>
                </div>
              </div>
            ) : photoProcessing ? (
              <div className="text-xs font-semibold text-ink-secondary">Preparing photo…</div>
            ) : photoUrl ? (
              <div className="relative w-full h-full group bg-surface-subtle">
                <img src={photoUrl} alt="Evidence Preview" className="w-full h-full object-cover" />
                <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-3 p-4">
                  <button
                    type="button"
                    onClick={startCamera}
                    className="bg-red-600 hover:bg-red-700 text-white font-bold text-xs px-5 py-2.5 rounded-full flex items-center gap-2 shadow-md scale-105 transition"
                  >
                    <Camera className="w-4 h-4" /> Retake with Camera
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="bg-surface-card hover:bg-surface-subtle text-ink font-bold text-xs px-5 py-2.5 rounded-full flex items-center gap-2 shadow-md transition"
                  >
                    <ImageUp className="w-4 h-4" /> Upload Another
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-6 text-center space-y-3 bg-surface-subtle w-full h-full flex flex-col items-center justify-center">
                <Camera className="w-12 h-12 text-ink-muted mx-auto" />
                <div>
                  <div className="text-sm font-extrabold text-ink">No Photo Yet</div>
                  <div className="text-xs text-ink-muted mt-0.5">Take a live photo or upload one from your device below</div>
                </div>
              </div>
            )}
          </div>

          {/* Photo source buttons: live camera or upload from device */}
          {!isCameraActive && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={startCamera}
                disabled={photoProcessing}
                className="w-full bg-red-600 hover:bg-red-700 text-white font-extrabold py-4 px-6 rounded-2xl flex items-center justify-center gap-2.5 shadow-lg shadow-red-600/25 text-sm transition active:scale-95"
              >
                <Camera className="w-5 h-5" />
                {photoUrl ? 'RETAKE WITH CAMERA' : 'TAKE PHOTO'}
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={photoProcessing}
                className="w-full bg-surface-card hover:bg-surface-subtle text-ink border-2 border-hairline-strong font-extrabold py-4 px-6 rounded-2xl flex items-center justify-center gap-2.5 text-sm transition active:scale-95"
              >
                <ImageUp className="w-5 h-5" />
                {photoProcessing ? 'PREPARING…' : 'UPLOAD FROM DEVICE'}
              </button>
            </div>
          )}

          {/* Sample waste photos for quick testing */}
          <div className="space-y-2 pt-2 border-t border-hairline">
            <span className="text-xs font-bold text-ink-secondary">Or use a sample waste photo for demo testing:</span>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  if (isCameraActive) stopCamera();
                  setPhotoUrl('https://images.unsplash.com/photo-1530587191325-3db32d826c18?w=800&auto=format&fit=crop&q=60');
                }}
                className="text-[11px] font-semibold p-2 rounded-xl bg-surface-subtle hover:bg-hairline border border-hairline text-ink-secondary truncate"
              >
                Garbage Pile
              </button>
              <button
                type="button"
                onClick={() => {
                  if (isCameraActive) stopCamera();
                  setPhotoUrl('https://images.unsplash.com/photo-1605600659908-0ef719419d41?w=800&auto=format&fit=crop&q=60');
                }}
                className="text-[11px] font-semibold p-2 rounded-xl bg-surface-subtle hover:bg-hairline border border-hairline text-ink-secondary truncate"
              >
                Bin Overflow
              </button>
              <button
                type="button"
                onClick={() => {
                  if (isCameraActive) stopCamera();
                  setPhotoUrl('https://images.unsplash.com/photo-1595278069441-2cf29f8005a4?w=800&auto=format&fit=crop&q=60');
                }}
                className="text-[11px] font-semibold p-2 rounded-xl bg-surface-subtle hover:bg-hairline border border-hairline text-ink-secondary truncate"
              >
                Debris
              </button>
            </div>
          </div>

          <button
            onClick={() => {
              if (isCameraActive) stopCamera();
              setStep(2);
            }}
            disabled={!photoUrl || photoProcessing}
            className={`w-full font-extrabold py-3.5 rounded-full shadow-md flex items-center justify-center gap-2 transition ${
              photoUrl && !photoProcessing
                ? 'bg-red-600 hover:bg-red-700 text-white shadow-red-600/25'
                : 'bg-hairline text-ink-muted cursor-not-allowed'
            }`}
          >
            Next: Location <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* STEP 2: LOCATION */}
      {step === 2 && (
        <div className="space-y-6 animate-fadeIn">
          <div>
            <h2 className="text-xl font-black text-ink flex items-center gap-2">
              <MapPin className="w-5 h-5 text-red-600" />
              Confirm Location & BMC Ward
            </h2>
            <p className="text-xs text-ink-muted mt-1">
              Civic reporting is strictly restricted to Mumbai. Search your area or select your 24 BMC Ward.
            </p>
          </div>

          {/* Mumbai Boundary Geofence Warning */}
          {!isWithinMumbai && (
            <div className="p-3.5 bg-red-50 border-2 border-red-200 rounded-2xl text-xs text-red-700 flex items-start gap-2.5 font-semibold">
              <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-extrabold block text-sm">Location Outside Mumbai Boundary</span>
                PriSEHAT-Pulse is restricted strictly to Mumbai municipal limits (24 BMC Wards). Please search your Mumbai area or pick a BMC Ward below to proceed.
              </div>
            </div>
          )}

          <div className="bg-surface-subtle p-4 sm:p-5 rounded-2xl border border-hairline space-y-4">
            {/* GPS Detection Button */}
            <button
              type="button"
              onClick={handleDetectLocation}
              disabled={locationStatus === 'DETECTING'}
              className="w-full bg-surface-card hover:bg-surface-subtle text-red-600 font-extrabold text-xs py-3 px-4 rounded-xl border border-hairline shadow-sm flex items-center justify-center gap-2 transition active:scale-95"
            >
              <MapPin className="w-4 h-4 text-red-600" />
              {locationStatus === 'DETECTING' ? 'Detecting Mumbai GPS...' : 'Use Device GPS Location'}
            </button>

            {locationStatus === 'SUCCESS' && isWithinMumbai && (
              <div className="p-2.5 bg-jade-50 border border-jade-200 rounded-xl text-xs text-jade-800 font-semibold flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-jade-600" /> Location inside Mumbai verified (BMC Ward {selectedWardCode})
              </div>
            )}

            {/* Mumbai Place Search Autocomplete */}
            <div className="space-y-1.5 relative">
              <label className="text-xs font-extrabold text-ink flex items-center gap-1.5">
                <Search className="w-3.5 h-3.5 text-red-600" />
                Type Place / Landmark in Mumbai (Auto-Fill Details)
              </label>
              <div className="relative">
                <input
                  type="text"
                  placeholder="e.g. Andheri West, Bandra, Colaba, Borivali, Powai..."
                  value={areaSearchQuery || locality}
                  onChange={(e) => handleAreaSearchChange(e.target.value)}
                  onFocus={() => {
                    if (!areaSearchQuery) setPlaceSuggestions(searchMumbaiPlaces(''));
                    setShowPlaceDropdown(true);
                  }}
                  className="w-full bg-surface-card border-2 border-hairline rounded-xl px-3.5 py-3 text-sm text-ink focus:outline-none focus:border-red-600 font-bold placeholder:font-normal"
                />
                {areaSearchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setAreaSearchQuery('');
                      setShowPlaceDropdown(false);
                    }}
                    className="absolute right-3 top-3 text-ink-muted hover:text-ink-secondary"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Autocomplete Dropdown List */}
              {showPlaceDropdown && placeSuggestions.length > 0 && (
                <div className="absolute top-full left-0 right-0 z-50 mt-1 bg-surface-card border border-hairline rounded-2xl shadow-2xl max-h-56 overflow-y-auto divide-y divide-hairline">
                  {placeSuggestions.map((place, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleSelectPlace(place)}
                      className="w-full text-left p-3 hover:bg-red-50 flex items-center justify-between gap-2 transition"
                    >
                      <div>
                        <div className="text-xs font-extrabold text-ink">{place.name}</div>
                        <div className="text-[10px] text-ink-muted font-semibold">{place.region} • BMC Ward {place.wardCode}</div>
                      </div>
                      <span className="text-[10px] font-mono font-bold bg-surface-subtle text-ink-secondary px-2 py-1 rounded-md">
                        {place.lat.toFixed(3)}, {place.lng.toFixed(3)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Coordinates detail readout */}
            <div className="grid grid-cols-3 gap-2 pt-1 text-xs">
              <div className="p-2.5 bg-surface-card rounded-xl border border-hairline">
                <span className="text-ink-muted text-[9px] font-bold block">BMC WARD</span>
                <span className="font-mono text-red-600 font-black text-sm">Ward {selectedWardCode}</span>
              </div>
              <div className="p-2.5 bg-surface-card rounded-xl border border-hairline">
                <span className="text-ink-muted text-[9px] font-bold block">LATITUDE</span>
                <span className="font-mono text-ink font-bold text-xs">{latitude.toFixed(4)}</span>
              </div>
              <div className="p-2.5 bg-surface-card rounded-xl border border-hairline">
                <span className="text-ink-muted text-[9px] font-bold block">LONGITUDE</span>
                <span className="font-mono text-ink font-bold text-xs">{longitude.toFixed(4)}</span>
              </div>
            </div>
          </div>

          {/* 24 BMC Wards Quick Division Selector */}
          <div className="space-y-2 pt-2 border-t border-hairline">
            <span className="text-xs font-extrabold text-ink flex items-center gap-1.5">
              <Building className="w-3.5 h-3.5 text-red-600" />
              Or Select directly from 24 BMC Administrative Wards:
            </span>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5 max-h-44 overflow-y-auto pr-1">
              {wardsData.map((w) => (
                <button
                  key={w.wardCode}
                  type="button"
                  onClick={() => handleSelectWard(w)}
                  className={`p-2 rounded-xl text-left border transition text-xs ${
                    selectedWardCode === w.wardCode
                      ? 'bg-red-600 text-white border-red-600 font-black shadow-sm'
                      : 'bg-surface-subtle text-ink-secondary border-hairline hover:border-hairline-strong font-semibold'
                  }`}
                >
                  <div className="text-[10px] opacity-75">BMC WARD</div>
                  <div className="font-extrabold text-xs truncate">Ward {w.wardCode}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="flex gap-3">
            <button
              onClick={() => setStep(1)}
              className="w-1/3 bg-surface-subtle hover:bg-hairline text-ink-secondary font-bold py-3.5 rounded-full flex items-center justify-center gap-1"
            >
              <ArrowLeft className="w-4 h-4" /> Back
            </button>
            <button
              onClick={() => {
                if (!isWithinMumbai) {
                  setError('Please select a location within Mumbai to proceed.');
                  return;
                }
                setStep(3);
              }}
              disabled={!isWithinMumbai}
              className={`w-2/3 font-extrabold py-3.5 rounded-full shadow-md flex items-center justify-center gap-2 transition ${
                isWithinMumbai
                  ? 'bg-red-600 hover:bg-red-700 text-white shadow-red-600/25'
                  : 'bg-hairline text-ink-muted cursor-not-allowed'
              }`}
            >
              Next: Category <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: CATEGORY */}
      {step === 3 && (
        <div className="space-y-6 animate-fadeIn">
          <div>
            <h2 className="text-xl font-black text-ink flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-red-600" />
              Select Issue Category
            </h2>
            <p className="text-xs text-ink-muted mt-1">
              Choose the civic cleanliness issue category.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-72 overflow-y-auto pr-1">
            {dbCategories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setSelectedCategory(cat.name);
                  setCategoryId(cat.id);
                }}
                className={`p-3.5 rounded-2xl text-left border transition flex items-center gap-3 ${
                  selectedCategory === cat.name
                    ? 'bg-red-50 border-red-500 text-slate-900 shadow-sm'
                    : 'bg-surface-subtle border-hairline text-ink-secondary hover:border-hairline-strong'
                }`}
              >
                <span className="text-2xl">{cat.icon}</span>
                <div>
                  <div className="text-xs font-bold text-ink">{cat.name}</div>
                  <div className="text-[10px] text-ink-muted">{cat.desc}</div>
                </div>
              </button>
            ))}
          </div>

          {/* Urgency selector */}
          <div className="space-y-2 pt-2">
            <label className="text-xs font-bold text-ink-secondary">Urgency Priority Level</label>
            <div className="grid grid-cols-3 gap-2">
              {(['LOW', 'MEDIUM', 'HIGH'] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setSeverity(lvl)}
                  className={`py-2 text-xs font-bold rounded-xl border transition ${
                    severity === lvl
                      ? lvl === 'HIGH'
                        ? 'bg-red-600 text-white border-red-600'
                        : lvl === 'MEDIUM'
                        ? 'bg-amber-500 text-white border-amber-500'
                        : 'bg-surface-subtle text-ink border-hairline'
                      : 'bg-surface-subtle text-ink-secondary border-hairline'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>

          <div className="flex gap-3">
            <button
              onClick={() => setStep(2)}
              className="w-1/3 bg-surface-subtle hover:bg-hairline text-ink-secondary font-bold py-3.5 rounded-full flex items-center justify-center gap-1"
            >
              <ArrowLeft className="w-4 h-4" /> Back
            </button>
            <button
              onClick={() => setStep(4)}
              className="w-2/3 bg-red-600 hover:bg-red-700 text-white font-extrabold py-3.5 rounded-full shadow-md shadow-red-600/25 flex items-center justify-center gap-2"
            >
              Review Report <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 4: REVIEW & SUBMIT */}
      {step === 4 && (
        <div className="space-y-6 animate-fadeIn">
          <div>
            <h2 className="text-xl font-black text-ink flex items-center gap-2">
              <CheckCircle className="w-5 h-5 text-red-600" />
              Review & Submit Public Case
            </h2>
            <p className="text-xs text-ink-muted mt-1">
              No login required. Every report creates a transparent public case file.
            </p>
          </div>

          <div className="bg-surface-subtle p-4 rounded-2xl border border-hairline space-y-4 text-xs">
            <div className="flex items-center gap-4">
              <img src={photoUrl} alt="Evidence" className="w-16 h-16 rounded-xl object-cover border border-hairline" />
              <div>
                <span className="text-[10px] text-red-600 uppercase font-black tracking-wider">{selectedCategory}</span>
                <div className="text-sm font-extrabold text-ink">{locality}</div>
                <div className="text-ink-muted text-[11px] font-semibold mt-0.5">Priority: {severity}</div>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-ink-secondary font-bold">Optional Details / Landmarks</label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe landmark or specific issue details..."
                rows={2}
                className="w-full bg-surface-card border border-hairline-strong rounded-xl p-2.5 text-xs text-ink focus:outline-none focus:border-red-600 font-medium"
              />
            </div>
          </div>

          <div className="flex gap-3">
            <button
              onClick={() => setStep(3)}
              disabled={loading}
              className="w-1/3 bg-surface-subtle hover:bg-hairline text-ink-secondary font-bold py-3.5 rounded-full flex items-center justify-center gap-1"
            >
              <ArrowLeft className="w-4 h-4" /> Back
            </button>
            <button
              onClick={handleSubmit}
              disabled={loading}
              className="w-2/3 bg-red-600 hover:bg-red-700 text-white font-black text-sm py-3.5 rounded-full shadow-lg shadow-red-600/25 flex items-center justify-center gap-2 transition active:scale-95"
            >
              {loading ? (
                <span>Generating Case...</span>
              ) : (
                <>
                  <CheckCircle className="w-5 h-5" />
                  SUBMIT PUBLIC REPORT
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
