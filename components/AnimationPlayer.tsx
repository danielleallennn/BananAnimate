/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/


import React, { useState, useEffect, useRef, useCallback } from 'react';
import { AnimationAssets } from '../services/geminiService';
import { Frame } from '../types';
import BananaLoader from './BananaLoader';
import { InfoIcon, XCircleIcon, SettingsIcon, RefreshCwIcon, ArrowLeftIcon, ShareIcon, DownloadCloudIcon, ImageIcon, CodeIcon, CopyIcon, CheckIcon, DownloadIcon } from './icons';

declare var gifshot: any;

const isShareAvailable = typeof navigator !== 'undefined' && navigator.share;

interface AnimationPlayerProps {
  assets: AnimationAssets;
  onRegenerate: () => void;
  onBack: () => void;
}

interface AnimationConfig {
  speed: number;
}

const DEFAULT_CONFIG: AnimationConfig = {
  speed: 120, // ms per frame
};

const dataURLtoBlob = (dataurl: string): Blob => {
    const arr = dataurl.split(',');
    if (arr.length < 2) throw new Error('Invalid data URL');
    const mimeMatch = arr[0].match(/:(.*?);/);
    if (!mimeMatch) throw new Error('Could not parse MIME type from data URL');
    const mime = mimeMatch[1];
    const bstr = atob(arr[1]);
    let n = bstr.length;
    const u8arr = new Uint8Array(n);
    while (n--) {
        u8arr[n] = bstr.charCodeAt(n);
    }
    return new Blob([u8arr], { type: mime });
}

const ControlSlider: React.FC<{
    label: string;
    value: number;
    min: number;
    max: number;
    step: number;
    onChange: (value: number) => void;
    helpText: string;
}> = ({ label, value, min, max, step, onChange, helpText }) => (
    <div>
        <label htmlFor={label} className="block text-sm font-medium text-stone-300">
            {label}
        </label>
        <div className="flex items-center gap-3 mt-1">
            <input id={label} type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(Number(e.target.value))} className="w-full h-2 bg-stone-600 rounded-lg appearance-none cursor-pointer accent-amber-500" />
            <input type="number" value={value} min={min} max={max} onChange={e => onChange(Number(e.target.value))} className="w-20 bg-stone-900 text-white border border-stone-600 rounded-md px-2 py-1 text-center" />
        </div>
        <p className="text-xs text-stone-400 mt-2">{helpText}</p>
    </div>
);

const AnimationPlayer: React.FC<AnimationPlayerProps> = ({ assets, onRegenerate, onBack }) => {
  const [frames, setFrames] = useState<HTMLImageElement[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [showControls, setShowControls] = useState(false);
  const [config, setConfig] = useState<AnimationConfig>({
    ...DEFAULT_CONFIG,
    speed: assets.frameDuration || DEFAULT_CONFIG.speed,
  });
  const [viewMode, setViewMode] = useState<'animation' | 'spritesheet'>('animation');
  const animationFrameId = useRef<number | null>(null);
  const animationStartTimeRef = useRef<number>(0);
  
  const [spriteSheetImage, setSpriteSheetImage] = useState<HTMLImageElement | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);
  const [displayFrames, setDisplayFrames] = useState<Frame[]>([]);
  
  const [showDownloadMenu, setShowDownloadMenu] = useState(false);
  const downloadMenuRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (downloadMenuRef.current && !downloadMenuRef.current.contains(event.target as Node)) {
        setShowDownloadMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const processSpriteSheet = useCallback((img: HTMLImageElement) => {
    const { naturalWidth, naturalHeight } = img;
    const frameWidth = Math.floor(naturalWidth / 3);
    const frameHeight = Math.floor(naturalHeight / 3);
    const frameLayout: Frame[] = [];
    const cropAmount = 10;

    for (let i = 0; i < 9; i++) {
        const initialX = (i % 3) * frameWidth;
        const initialY = Math.floor(i / 3) * frameHeight;
        frameLayout.push({ x: initialX + cropAmount, y: initialY + cropAmount, width: frameWidth - (cropAmount * 2), height: frameHeight - (cropAmount * 2) });
    }
    setDisplayFrames(frameLayout);

    const framePromises = frameLayout.map(frame => new Promise<HTMLImageElement>((resolve, reject) => {
      if (frame.width <= 0 || frame.height <= 0) {
        return reject(new Error('Invalid frame dimensions for slicing.'));
      }
      const frameCanvas = document.createElement('canvas');
      frameCanvas.width = frame.width;
      frameCanvas.height = frame.height;
      frameCanvas.getContext('2d')?.drawImage(img, frame.x, frame.y, frame.width, frame.height, 0, 0, frame.width, frame.height);
      const frameImage = new Image();
      frameImage.onload = () => resolve(frameImage);
      frameImage.onerror = () => reject(new Error('Failed to load sliced frame image'));
      frameImage.src = frameCanvas.toDataURL();
    }));

    Promise.all(framePromises)
      .then(loadedFrames => {
        setFrames(loadedFrames);
        setIsLoading(false);
      }).catch(error => {
        console.error("Error loading frame images:", error);
        setIsLoading(false);
      });
  }, []);

  const generateGif = useCallback((callback: (obj: { error: boolean; image: string; errorMsg: string }) => void) => {
    if (frames.length === 0 || !canvasRef.current) return;

    gifshot.createGIF({
        images: frames.map(frame => frame.src),
        gifWidth: 512,
        gifHeight: 512,
        interval: config.speed / 1000,
        numWorkers: 2,
    }, callback);
  }, [frames, config.speed]);

  const performExport = useCallback(() => {
    setIsExporting(true);
    generateGif(obj => {
        setIsExporting(false);
        if (!obj.error) {
            const a = document.createElement('a');
            a.href = obj.image;
            a.download = 'bananimation.gif';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
        } else {
            console.error('GIF export failed:', obj.errorMsg);
            alert(`Could not create GIF: ${obj.errorMsg}`);
        }
    });
  }, [generateGif]);

  const performShare = useCallback(async () => {
    if (!isShareAvailable) return;
    setIsSharing(true);
    generateGif(async obj => {
        setIsSharing(false);
        if (!obj.error) {
            try {
                const blob = dataURLtoBlob(obj.image);
                const file = new File([blob], "bananimation.gif", { type: "image/gif" });
                if (navigator.canShare && navigator.canShare({ files: [file] })) {
                    await navigator.share({
                        files: [file],
                        title: 'My Banamimation',
                        text: 'Check out this animation I created with Bananimate!',
                    });
                } else {
                    alert("Your browser doesn't support sharing this file.");
                }
            } catch (error) {
                if (error instanceof Error && error.name !== 'AbortError') {
                  alert(`Sharing failed: ${error.message}`);
                }
            }
        } else {
            alert(`Could not create GIF for sharing: ${obj.errorMsg}`);
        }
    });
  }, [generateGif]);
  
  const handleDownloadSpriteSheet = () => {
    if (!spriteSheetImage) return;
    const a = document.createElement('a');
    a.href = spriteSheetImage.src;
    a.download = 'bananimate-spritesheet.png';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };
  
  const getSpriteSheetAnimationCss = () => {
    if (!spriteSheetImage) return { html: '', css: ''};
    const css = `
.sprite-animation {
  width: 341px; /* Spritesheet width (1024) / 3 */
  height: 341px; /* Spritesheet height (1024) / 3 */
  background-image: url('${spriteSheetImage.src}');
  background-size: 300% 300%;
  animation: play ${config.speed * 9 / 1000}s steps(3) infinite;
}

@keyframes play {
  0% { background-position: 0% 0%; }
  11.11% { background-position: 50% 0%; }
  22.22% { background-position: 100% 0%; }
  33.33% { background-position: 0% 50%; }
  44.44% { background-position: 50% 50%; }
  55.55% { background-position: 100% 50%; }
  66.66% { background-position: 0% 100%; }
  77.77% { background-position: 50% 100%; }
  88.88% { background-position: 100% 100%; }
  100% { background-position: 0% 0%; }
}`;
    const html = `<div class="sprite-animation"></div>`;
    return { html, css };
  }

  const handleCopyCode = async () => {
    const { html, css } = getSpriteSheetAnimationCss();
    const code = `<style>\n${css.trim()}\n</style>\n\n${html}`;
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  useEffect(() => {
    if (!assets.imageData?.data) return;
    setIsLoading(true);
    setFrames([]);

    const img = new Image();
    img.onload = () => {
        setSpriteSheetImage(img);
        processSpriteSheet(img);
    }
    img.onerror = () => {
        console.error("Failed to load generated image.");
        setIsLoading(false);
    }
    img.src = `data:${assets.imageData.mimeType};base64,${assets.imageData.data}`;
  }, [assets, processSpriteSheet]);

  useEffect(() => {
    if (frames.length === 0 || !canvasRef.current || isLoading || viewMode !== 'animation') {
      if(animationFrameId.current) cancelAnimationFrame(animationFrameId.current);
      return;
    }

    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    
    canvas.width = 512;
    canvas.height = 512;
    
    const animate = (timestamp: number) => {
      if(animationStartTimeRef.current === 0) animationStartTimeRef.current = timestamp;
      const totalDuration = frames.length * config.speed;
      const elapsedTime = (timestamp - animationStartTimeRef.current) % totalDuration;
      const currentFrameIndex = Math.floor(elapsedTime / config.speed);
      
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(frames[currentFrameIndex], 0, 0, canvas.width, canvas.height);
      
      animationFrameId.current = requestAnimationFrame(animate);
    };
    animationFrameId.current = requestAnimationFrame(animate);
    return () => { if (animationFrameId.current) cancelAnimationFrame(animationFrameId.current); };
  }, [frames, config, isLoading, viewMode]);
  
  const getImageDisplayDimensions = useCallback(() => {
    if (!spriteSheetImage || !containerRef.current) return { x: 0, y: 0, scale: 1 };
    const { clientWidth, clientHeight } = containerRef.current;
    const imgRatio = spriteSheetImage.naturalWidth / spriteSheetImage.naturalHeight;
    const containerRatio = clientWidth / clientHeight;
    let finalWidth = clientWidth, finalHeight = clientHeight;
  
    if (imgRatio > containerRatio) finalHeight = finalWidth / imgRatio;
    else finalWidth = finalHeight * imgRatio;
  
    return {
      x: (clientWidth - finalWidth) / 2,
      y: (clientHeight - finalHeight) / 2,
      scale: finalWidth / spriteSheetImage.naturalWidth,
    };
  }, [spriteSheetImage]);

  useEffect(() => {
    const canvas = overlayCanvasRef.current;
    if (viewMode !== 'spritesheet' || !canvas || !spriteSheetImage || displayFrames.length === 0) {
      canvas?.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }
    const drawGrid = () => {
      const ctx = canvas.getContext('2d');
      if (!ctx || !containerRef.current) return;
      const { clientWidth, clientHeight } = containerRef.current;
      canvas.width = clientWidth;
      canvas.height = clientHeight;
      const { scale, x: offsetX, y: offsetY } = getImageDisplayDimensions();
      ctx.strokeStyle = '#FBBF24'; // amber-400
      ctx.lineWidth = 2;
      displayFrames.forEach(f => ctx.strokeRect(f.x * scale + offsetX, f.y * scale + offsetY, f.width * scale, f.height * scale));
    };
    const resizeObserver = new ResizeObserver(drawGrid);
    if (containerRef.current) resizeObserver.observe(containerRef.current);
    drawGrid();
    return () => resizeObserver.disconnect();
  }, [viewMode, spriteSheetImage, displayFrames, getImageDisplayDimensions]);

 return (
    <div className="flex flex-col items-center justify-center w-full max-w-4xl p-4">
      <div ref={containerRef} className="relative w-full max-w-lg aspect-square bg-stone-900 border-2 border-stone-800 rounded-lg overflow-hidden shadow-2xl mb-4 flex items-center justify-center">
        {isLoading ? <BananaLoader className="w-60 h-60" /> : (
          <>
            <div className="absolute top-4 right-4 z-20 flex items-center gap-2">
              {viewMode === 'animation' && (
                <button onClick={() => setShowControls(p => !p)} className="bg-stone-900/60 p-2 rounded-full text-white hover:bg-stone-900/80 transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-stone-900 focus-visible:ring-amber-500" aria-label={showControls ? 'Hide controls' : 'Show controls'}>
                  <SettingsIcon className={`w-6 h-6 transition-colors ${showControls ? 'text-amber-400' : ''}`} />
                </button>
              )}
              <button onClick={() => setViewMode(p => p === 'animation' ? 'spritesheet' : 'animation')} className="bg-stone-900/60 p-2 rounded-full text-white hover:bg-stone-900/80 transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-stone-900 focus-visible:ring-amber-500" aria-label={viewMode === 'animation' ? 'Show sprite sheet' : 'Show animation'}>
                {viewMode === 'animation' ? <InfoIcon className="w-6 h-6" /> : <XCircleIcon className="w-6 h-6 text-amber-400" />}
              </button>
            </div>
            {viewMode === 'animation' && <canvas ref={canvasRef} className={'w-full aspect-square object-contain'} />}
            {viewMode === 'spritesheet' && spriteSheetImage && (
              <>
                <img src={spriteSheetImage.src} alt="Generated Sprite Sheet" className="max-w-full max-h-full object-contain bg-stone-800" />
                <div className="absolute bottom-0 left-0 right-0 bg-black/70 p-4 text-center z-10 backdrop-blur-sm">
                  <p className="text-sm text-stone-200 max-w-prose mx-auto">This animation was created with one call to Gemini, asking it to generate this sprite sheet.</p>
                </div>
              </>
            )}
            {frames.length === 0 && !isLoading && viewMode === 'animation' && (
              <div className="text-center text-red-400 p-4">
                <h3 className="text-lg font-bold">No frames found</h3>
                <p className="text-sm">Could not extract frames from the source image.</p>
              </div>
            )}
          </>
        )}
        <canvas ref={overlayCanvasRef} className="absolute top-0 left-0 pointer-events-none" />
        {showControls && viewMode === 'animation' && (
          <div className="absolute bottom-0 left-0 right-0 bg-black/80 p-4 z-30 backdrop-blur-sm space-y-2 border-t border-stone-700">
            <ControlSlider label="Animation Speed (ms/frame)" value={config.speed} min={16} max={2000} step={1} onChange={v => setConfig(c => ({...c, speed: v}))} helpText="Lower is faster. Up to 2 seconds."/>
            <button onClick={() => setConfig({ ...DEFAULT_CONFIG, speed: assets.frameDuration || DEFAULT_CONFIG.speed })} className="text-sm text-amber-400 hover:text-amber-300">Reset</button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-3 gap-3 w-full max-w-lg">
          <button onClick={onBack} className="bg-stone-700 text-stone-200 font-bold py-3 px-4 rounded-lg hover:bg-stone-600 transition-colors duration-200 flex items-center justify-center gap-2 uppercase text-sm tracking-wider focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-stone-900 focus-visible:ring-stone-500"><ArrowLeftIcon className="w-5 h-5"/> Edit</button>
          <button onClick={onRegenerate} className="bg-stone-700 text-stone-200 font-bold py-3 px-4 rounded-lg hover:bg-stone-600 transition-colors duration-200 flex items-center justify-center gap-2 uppercase text-sm tracking-wider focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-stone-900 focus-visible:ring-stone-500"><RefreshCwIcon className="w-5 h-5"/> Again</button>
          <div className="relative" ref={downloadMenuRef}>
            <button onClick={() => setShowDownloadMenu(p => !p)} className="w-full bg-amber-600 text-stone-900 font-bold py-3 px-4 rounded-lg hover:bg-amber-500 transition-colors duration-200 flex items-center justify-center gap-2 uppercase text-sm tracking-wider focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-stone-900 focus-visible:ring-amber-500"><DownloadCloudIcon className="w-5 h-5"/> Export</button>
            {showDownloadMenu && (
              <div className="absolute bottom-full right-0 mb-2 w-64 bg-stone-800 border border-stone-700 rounded-lg shadow-2xl z-40 overflow-hidden">
                <button onClick={performExport} disabled={isExporting} className="w-full text-left px-4 py-3 text-stone-200 hover:bg-stone-700 transition-colors flex items-center gap-3 disabled:opacity-50">
                  <DownloadIcon className="w-5 h-5" /> {isExporting ? 'Exporting...' : 'Download GIF'}
                </button>
                <button onClick={handleDownloadSpriteSheet} className="w-full text-left px-4 py-3 text-stone-200 hover:bg-stone-700 transition-colors flex items-center gap-3">
                  <ImageIcon className="w-5 h-5" /> Download Spritesheet (PNG)
                </button>
                {isShareAvailable && (
                  <button onClick={performShare} disabled={isSharing} className="w-full text-left px-4 py-3 text-stone-200 hover:bg-stone-700 transition-colors flex items-center gap-3 disabled:opacity-50 border-t border-stone-700">
                    <ShareIcon className="w-5 h-5" /> {isSharing ? 'Sharing...' : 'Share GIF'}
                  </button>
                )}
                <div className="w-full px-4 py-3 text-stone-200 bg-stone-900 border-t border-stone-700 flex items-center justify-between">
                  <div className="flex items-center gap-3"><CodeIcon className="w-5 h-5" /> Embed Code Snippet</div>
                  <button onClick={handleCopyCode} className="bg-stone-700 hover:bg-stone-600 text-stone-200 px-2 py-1 rounded-md text-sm flex items-center gap-1.5">
                     {copied ? <><CheckIcon className="w-4 h-4 text-green-400"/> Copied</> : <><CopyIcon className="w-4 h-4"/> Copy</>}
                  </button>
                </div>
              </div>
            )}
          </div>
      </div>
    </div>
  );
};

export default AnimationPlayer;
