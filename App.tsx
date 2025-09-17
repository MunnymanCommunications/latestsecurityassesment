import React, { useState, useCallback, useRef } from 'react';
import { AnalysisStep, SecurityAnalysis } from './types';
import { getAerialViewFromAddress, getSecurityAnalysis, MapsRequestDeniedError } from './services/geminiService';
import { generatePdfReport } from './services/pdfGenerator';
import LocationInput from './components/LocationInput';
import AerialView from './components/AerialView';
import SecurityReport from './components/SecurityReport';
import ErrorMessage from './components/ErrorMessage';
import MapPinIcon from './components/icons/MapPinIcon';
import ApiConfigurationMessage from './components/ApiConfigurationMessage';
import PrinterIcon from './components/icons/PrinterIcon';
import LoadingSpinner from './components/LoadingSpinner';
import SparklesIcon from './components/icons/SparklesIcon';
import ZoomInIcon from './components/icons/ZoomInIcon';
import ZoomOutIcon from './components/icons/ZoomOutIcon';


const INITIAL_ZOOM = 19;
const MIN_ZOOM = 17;
const MAX_ZOOM = 21;

const MIN_SCALE = 1.0;
const MAX_SCALE = 2.0;
const SCALE_STEP = 0.2;

// Safely check for environment variables.
const ARE_KEYS_CONFIGURED = import.meta.env?.VITE_API_KEY && import.meta.env?.VITE_MAPS_API_KEY;


const App: React.FC = () => {
  const [location, setLocation] = useState('');
  const [aerialImage, setAerialImage] = useState<string | null>(null);
  const [securityAnalysis, setSecurityAnalysis] = useState<SecurityAnalysis | null>(null);
  const [step, setStep] = useState<AnalysisStep>(AnalysisStep.INPUT);
  const [error, setError] = useState<string>('');
  const [zoomLevel, setZoomLevel] = useState(INITIAL_ZOOM);
  const [markerCoords, setMarkerCoords] = useState<{ x: number, y: number } | null>(null);
  const [scale, setScale] = useState(MIN_SCALE);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  const aerialViewRef = useRef<HTMLDivElement>(null);
  
  if (!ARE_KEYS_CONFIGURED) {
    return <ApiConfigurationMessage />;
  }
  
  const isLoading = step === AnalysisStep.FETCHING_IMAGE || step === AnalysisStep.ANALYZING;

  const handleError = (err: unknown) => {
    if (err instanceof MapsRequestDeniedError) {
      const origin = window.location.origin;
      const detailedError = `Request Denied by Google Maps.\n\nThis usually means your API key is restricted. To fix this, you must add your website's URL to the allowed list in your Google Cloud Console.\n\n1. Go to Google Cloud Console -> APIs & Services -> Credentials.\n2. Find your Maps API Key and click to edit it.\n3. Under "Application restrictions", select "Websites".\n4. Click "Add" and enter the following URL:\n\n   ${origin}/*\n\nIt may take a few minutes for the change to take effect.`;
      setError(detailedError);
    } else {
      const errorMessage = err instanceof Error ? err.message : 'An unknown error occurred.';
      setError(errorMessage);
    }
    setStep(AnalysisStep.ERROR);
  };

  const fetchImage = useCallback(async (zoom: number) => {
    if (!location.trim()) return;

    setError('');
    setAerialImage(null);
    setSecurityAnalysis(null);
    setMarkerCoords(null);
    setStep(AnalysisStep.FETCHING_IMAGE);

    try {
      const imageUrl = await getAerialViewFromAddress(location, zoom);
      setAerialImage(imageUrl);
      setStep(AnalysisStep.AWAITING_ANALYSIS);
    } catch (err) {
      handleError(err);
    }
  }, [location]);

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    fetchImage(zoomLevel);
  };

  const handleStartAnalysis = useCallback(async () => {
    if (!aerialImage || isLoading || !markerCoords) return;

    setError('');
    setStep(AnalysisStep.ANALYZING);

    try {
      const analysis = await getSecurityAnalysis(location, aerialImage, markerCoords);
      setSecurityAnalysis(analysis);
      setStep(AnalysisStep.COMPLETE);
    } catch (err) {
      handleError(err);
    }
  }, [location, aerialImage, isLoading, markerCoords]);

  const handleGenerateReport = async () => {
    if (!aerialViewRef.current || !securityAnalysis || isGeneratingPdf) return;

    setIsGeneratingPdf(true);
    setError('');
    try {
      await generatePdfReport(aerialViewRef.current, securityAnalysis, location);
    } catch (err) {
       console.error("Failed to generate PDF:", err);
       const errorMessage = err instanceof Error ? `Failed to generate PDF: ${err.message}` : 'An unknown error occurred during PDF generation.';
       setError(errorMessage);
    } finally {
      setIsGeneratingPdf(false);
    }
  };
  
  const handleReset = () => {
    setLocation('');
    setAerialImage(null);
    setSecurityAnalysis(null);
    setError('');
    setStep(AnalysisStep.INPUT);
    setScale(MIN_SCALE);
    setZoomLevel(INITIAL_ZOOM);
    setMarkerCoords(null);
  };

  const handleZoomIn = () => {
    const newZoom = Math.min(zoomLevel + 1, MAX_ZOOM);
    if (newZoom !== zoomLevel && !isLoading) {
      setZoomLevel(newZoom);
      fetchImage(newZoom);
    }
  };

  const handleZoomOut = () => {
    const newZoom = Math.max(zoomLevel - 1, MIN_ZOOM);
    if (newZoom !== zoomLevel && !isLoading) {
      setZoomLevel(newZoom);
      fetchImage(newZoom);
    }
  };


  const getLoadingMessage = (): string => {
    if (step === AnalysisStep.FETCHING_IMAGE) {
      return "Retrieving satellite imagery from Google Maps...";
    }
    if (step === AnalysisStep.ANALYZING) {
      return "Analyzing property image and recommending camera placements...";
    }
    return "";
  }

  // Client-side scaling is only enabled after analysis.
  const canZoomIn = step === AnalysisStep.COMPLETE && scale < MAX_SCALE;
  const canZoomOut = step === AnalysisStep.COMPLETE && scale > MIN_SCALE;

  return (
    <div className="min-h-screen bg-indigo-950 text-white flex flex-col items-center p-4 sm:p-8 font-sans relative">
      <header className="text-center mb-8">
        <div className="flex justify-center items-center gap-4 mb-2">
            <MapPinIcon className="w-10 h-10 text-blue-400" />
            <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-cyan-300">
                AI Security Surveyor
            </h1>
        </div>
        <p className="text-lg text-indigo-300 max-w-2xl">
          Enter an address to get a satellite image and receive a complete security camera plan.
        </p>
      </header>

      <main className="w-full flex flex-col items-center gap-8">
        {step === AnalysisStep.INPUT && (
          <div className="w-full flex flex-col items-center animate-fade-in">
            <LocationInput 
              location={location}
              setLocation={setLocation}
              onSubmit={handleFormSubmit}
              isLoading={isLoading}
              buttonText="Get Aerial View"
            />
          </div>
        )}

        {(step === AnalysisStep.ERROR) && (
          <div className="w-full max-w-2xl flex flex-col items-center animate-fade-in">
             <LocationInput 
              location={location}
              setLocation={setLocation}
              onSubmit={handleFormSubmit}
              isLoading={isLoading}
              buttonText="Get Aerial View"
            />
            <ErrorMessage message={error} />
            <button 
              onClick={handleReset} 
              className="mt-4 bg-indigo-700 hover:bg-indigo-600 text-white font-bold py-2 px-4 rounded-full transition-colors"
            >
              Try Again
            </button>
          </div>
        )}
        
        {(step !== AnalysisStep.INPUT && step !== AnalysisStep.ERROR) && (
          <div className="w-full max-w-5xl flex flex-col items-center gap-8 animate-fade-in">
            <div className="w-full p-4 bg-indigo-900 rounded-xl shadow-lg border border-indigo-800">
                <p className="text-gray-300 font-mono text-sm break-words"><span className="font-bold text-blue-400">Address:</span> {location}</p>
            </div>
            <AerialView 
              ref={aerialViewRef}
              imageUrl={aerialImage}
              markerCoords={markerCoords}
              onImageClick={step === AnalysisStep.AWAITING_ANALYSIS ? setMarkerCoords : undefined}
              scale={scale}
              onZoomIn={() => setScale(s => Math.min(s + SCALE_STEP, MAX_SCALE))}
              onZoomOut={() => setScale(s => Math.max(s - SCALE_STEP, MIN_SCALE))}
              canZoomIn={canZoomIn}
              canZoomOut={canZoomOut}
            />
            
            {error && <ErrorMessage message={error} />}

            {isLoading && (
              <div className="text-center text-indigo-300 p-4">
                <p>{getLoadingMessage()}</p>
              </div>
            )}
            
            {step === AnalysisStep.AWAITING_ANALYSIS && !isLoading && (
              <div className="text-center bg-indigo-900/50 border border-indigo-800 rounded-lg p-6 w-full max-w-2xl flex flex-col items-center gap-6">
                <div className="w-full">
                    <h3 className="text-lg font-bold text-white mb-2">Step 1: Frame the Property</h3>
                    <p className="text-indigo-300 text-sm mb-3">Use the buttons below to zoom and center the property in the image.</p>
                    <div className="flex justify-center items-center gap-2">
                        <button onClick={handleZoomOut} disabled={zoomLevel <= MIN_ZOOM || isLoading} className="bg-indigo-800 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-full p-2 transition-colors"><ZoomOutIcon /></button>
                        <span className="font-mono bg-indigo-950 text-indigo-200 text-sm font-bold px-4 py-2 rounded-md w-24 text-center">Zoom: {zoomLevel}</span>
                        <button onClick={handleZoomIn} disabled={zoomLevel >= MAX_ZOOM || isLoading} className="bg-indigo-800 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-full p-2 transition-colors"><ZoomInIcon /></button>
                    </div>
                </div>
                 <div className="w-full border-t border-indigo-800 my-2"></div>
                <div className="w-full">
                    <h3 className="text-lg font-bold text-white mb-2">Step 2: Mark the Target</h3>
                    <p className="text-indigo-300 text-sm">Click on the main building in the image above to set a focus point for the analysis.</p>
                </div>

                <button 
                  onClick={handleStartAnalysis} 
                  disabled={!markerCoords || isLoading}
                  className="bg-blue-600 hover:bg-blue-700 disabled:bg-blue-800 disabled:cursor-not-allowed text-white font-bold py-3 px-8 rounded-full transition-colors text-lg shadow-lg flex items-center justify-center gap-3 w-full sm:w-auto"
                >
                  <SparklesIcon className="w-6 h-6"/>
                  Analyze Security
                </button>
                { !markerCoords && !isLoading && <p className="text-xs text-amber-400 -mt-4">Please place a marker on the image before analyzing.</p> }
              </div>
            )}

            {(step === AnalysisStep.ANALYZING || step === AnalysisStep.COMPLETE) && (
              <SecurityReport 
                analysis={securityAnalysis}
              />
            )}
            
            {step === AnalysisStep.COMPLETE && (
              <div className="mt-8 flex flex-col sm:flex-row gap-4">
                <button 
                  onClick={handleReset} 
                  className="bg-indigo-700 hover:bg-indigo-600 text-white font-bold py-3 px-8 rounded-full transition-colors text-lg shadow-lg"
                >
                  Start New Analysis
                </button>
                <button 
                  onClick={handleGenerateReport} 
                  disabled={isGeneratingPdf}
                  className="bg-blue-600 hover:bg-blue-700 disabled:bg-blue-800 disabled:cursor-wait text-white font-bold py-3 px-8 rounded-full transition-colors text-lg shadow-lg flex items-center justify-center gap-3"
                >
                  {isGeneratingPdf ? <LoadingSpinner /> : <PrinterIcon className="w-6 h-6"/>}
                  <span>{isGeneratingPdf ? 'Generating...' : 'Export Report'}</span>
                </button>
              </div>
            )}
          </div>
        )}
      </main>
      
      <footer className="mt-auto pt-8 text-center text-indigo-400 text-sm">
        <p>Powered by proprietary technology. For informational purposes only.</p>
      </footer>
    </div>
  );
};

export default App;