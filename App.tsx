/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/


import React, { useState, useCallback, useRef, useEffect } from 'react';
import { AppState } from './types';
import { generateAnimationAssets, AnimationAssets } from './services/geminiService';
import { buildCreativeInstruction, promptCategories } from './prompts';
import CameraView, { CameraViewHandles } from './components/CameraView';
import AnimationPlayer from './components/AnimationPlayer';
import LoadingOverlay from './components/LoadingOverlay';
import ReferenceFiles, { ReferenceFile } from './components/ReferenceFiles';
import { UploadIcon, SwitchCameraIcon, XCircleIcon, CameraIcon, SaveIcon, FolderOpenIcon } from './components/icons';

// --- FEATURE FLAGS ---
// Set to `true` to make uploading or capturing an image mandatory to create an animation.
// Set to `false` to allow creating animations from only a text prompt.
const REQUIRE_IMAGE_FOR_ANIMATION = true;

// Set to `true` to allow selecting multiple prompt suggestions to combine them.
// Set to `false` to only allow one prompt suggestion to be active at a time.
const ALLOW_MULTIPLE_PROMPT_SELECTION = true;

const MAX_IMAGES = 9;
const MAX_FILE_SIZE_MB = 10;
const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;
const MAX_REFERENCE_FILES = 20;
const MAX_REFERENCE_FILE_SIZE_MB = 20;
const MAX_REFERENCE_FILE_SIZE_BYTES = MAX_REFERENCE_FILE_SIZE_MB * 1024 * 1024;

interface DraftState {
  originalImages: string[];
  storyPrompt: string;
  referenceFiles: ReferenceFile[];
}

const resizeImage = (dataUrl: string, maxWidth: number, maxHeight: number): Promise<string> => {
  // We assume maxWidth and maxHeight are the same and represent the target square size.
  const targetSize = maxWidth; 
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      console.log(`[DEBUG] Original image dimensions: ${img.naturalWidth}x${img.naturalHeight}`);
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');

      if (!ctx) {
        return reject(new Error('Could not get canvas context for resizing.'));
      }

      canvas.width = targetSize;
      canvas.height = targetSize;

      const { width, height } = img;
      let sx, sy, sWidth, sHeight;

      // This logic finds the largest possible square in the center of the image
      if (width > height) { // Landscape
        sWidth = height;
        sHeight = height;
        sx = (width - height) / 2;
        sy = 0;
      } else { // Portrait or square
        sWidth = width;
        sHeight = width;
        sx = 0;
        sy = (height - width) / 2;
      }
      
      // Draw the cropped square from the source image onto the target canvas, resizing it in the process.
      ctx.drawImage(img, sx, sy, sWidth, sHeight, 0, 0, targetSize, targetSize);
      
      // Force JPEG format for smaller file size, which is better for uploads.
      const resizedDataUrl = canvas.toDataURL('image/jpeg', 0.9);
      resolve(resizedDataUrl);
    };
    img.onerror = () => {
      reject(new Error('Failed to load image for resizing.'));
    };
    img.src = dataUrl;
  });
};

const App: React.FC = () => {
  const [appState, setAppState] = useState<AppState>(AppState.Capturing);
  const [originalImages, setOriginalImages] = useState<string[]>([]);
  const [animationAssets, setAnimationAssets] = useState<AnimationAssets | null>(null);
  const [loadingMessage, setLoadingMessage] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [storyPrompt, setStoryPrompt] = useState<string>('');
  const [referenceFiles, setReferenceFiles] = useState<ReferenceFile[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const referenceFileInputRef = useRef<HTMLInputElement>(null);
  const cameraViewRef = useRef<CameraViewHandles>(null);
  const storyPromptTextareaRef = useRef<HTMLTextAreaElement>(null);
  const [hasMultipleCameras, setHasMultipleCameras] = useState(false);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const shouldAnimateAfterCapture = useRef<boolean>(false);
  const promptWasInitiallyEmpty = useRef<boolean>(false);
  const prevImagesLength = useRef(originalImages.length);
  const [draftExists, setDraftExists] = useState(false);
  const [showSavedMessage, setShowSavedMessage] = useState(false);


  useEffect(() => {
    // Check for multiple cameras
    const checkForMultipleCameras = async () => {
      if (navigator.mediaDevices?.enumerateDevices) {
        try {
          const devices = await navigator.mediaDevices.enumerateDevices();
          const videoInputCount = devices.filter(d => d.kind === 'videoinput').length;
          setHasMultipleCameras(videoInputCount > 1);
        } catch (err) {
          console.error("Failed to enumerate media devices:", err);
        }
      }
    };
    checkForMultipleCameras();

    // Check for existing draft
    if (localStorage.getItem('bananimateDraft')) {
      setDraftExists(true);
    }
  }, []);
  
  const FRAME_COUNT = 9;
  const SPRITE_SHEET_WIDTH = 1024;
  const SPRITE_SHEET_HEIGHT = 1024;

  const handleCreateAnimation = useCallback(async (isRegeneration: boolean = false) => {
    const currentPrompt = storyPrompt.trim();
    let finalPrompt = currentPrompt;

    if (!isRegeneration) {
        promptWasInitiallyEmpty.current = !currentPrompt;
    }

    const shouldPickRandomPrompt = !currentPrompt || (isRegeneration && promptWasInitiallyEmpty.current);

    if (shouldPickRandomPrompt) {
        if (originalImages.length === 0) {
          setError("Please provide a prompt or an image to start animating.");
          return;
        }
        finalPrompt = '';
    }

    if (originalImages.length === 0 && !finalPrompt) {
        setError("Please add an image or type a description to get started.");
        return;
    }

    const finalCreativeInstruction = buildCreativeInstruction(finalPrompt, originalImages, FRAME_COUNT);

    setAppState(AppState.Processing);
    setError(null);
    
    let base64Images: string[] = [];
    let mimeTypes: string[] = [];

    try {
      if (originalImages.length > 0) {
        setLoadingMessage('Optimizing images...');
        const resizedImagesData = await Promise.all(
          originalImages.map(imgDataUrl => resizeImage(imgDataUrl, 1024, 1024))
        );
        
        resizedImagesData.forEach(resizedImage => {
          const imageParts = resizedImage.match(/^data:(image\/(?:jpeg|png|webp));base64,(.*)$/);
          if (!imageParts || imageParts.length !== 3) {
            throw new Error("Could not process one of the resized image data.");
          }
          mimeTypes.push(imageParts[1]);
          base64Images.push(imageParts[2]);
        });
      }
      
      setLoadingMessage('Generating sprite sheet...');

      const imageGenerationPrompt = `
PRIMARY GOAL: Generate a single animated sprite sheet image.

You are an expert animator. Your task is to create a ${FRAME_COUNT}-frame animated sprite sheet.
${finalCreativeInstruction}

IMAGE OUTPUT REQUIREMENTS:
- The output MUST be a single, square image file.
- The image MUST be precisely ${SPRITE_SHEET_WIDTH}x${SPRITE_SHEET_HEIGHT} pixels.
- The image must contain ${FRAME_COUNT} animation frames arranged in a 3x3 grid (3 rows, 3 columns).
- Do not add numbers to the frames.
- DO NOT return any text or JSON. Only the image is required.`;
      
      const generatedAsset = await generateAnimationAssets(
          base64Images,
          mimeTypes,
          imageGenerationPrompt,
          (message: string) => setLoadingMessage(message)
      );

      if (!generatedAsset || !generatedAsset.imageData.data) {
        throw new Error(`Sprite sheet generation failed. Did not receive a valid image.`);
      }

      setAnimationAssets(generatedAsset);
      setAppState(AppState.Animating);

    } catch (err) {
      console.error("Animation generation failed:", err);
      setError("Ohoh! We couldn't Bananimate that. Please try a different prompt or image.");
      setAppState(AppState.Capturing);
    }
  }, [storyPrompt, originalImages]);
  
  useEffect(() => {
    // Check if an image was *added* and the intent was to animate immediately
    if (originalImages.length > prevImagesLength.current && shouldAnimateAfterCapture.current) {
        shouldAnimateAfterCapture.current = false;
        handleCreateAnimation();
    }
    prevImagesLength.current = originalImages.length;
  }, [originalImages, handleCreateAnimation]);
  
  useEffect(() => {
    if (storyPromptTextareaRef.current) {
      const textarea = storyPromptTextareaRef.current;
      // Auto-resize logic
      textarea.style.height = 'auto';
      textarea.style.height = `${textarea.scrollHeight}px`;
    }
  }, [storyPrompt]);

  const handleCapture = useCallback((imageDataUrl: string) => {
    setOriginalImages(prev => [...prev, imageDataUrl]);
    setIsCameraOpen(false);
  }, []);

  const handleFlipCamera = () => {
    cameraViewRef.current?.flipCamera();
  };

  const handleCameraError = useCallback((message: string) => {
    setError(message);
    setIsCameraOpen(false);
  }, []);

  const handleUploadClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setError(null); // Clear previous errors
    const files = event.target.files;
    if (files && files.length > 0) {
      if (originalImages.length + files.length > MAX_IMAGES) {
        setError(`You can upload a maximum of ${MAX_IMAGES} images.`);
        event.target.value = '';
        return;
      }

      const newImages: string[] = [];
      let filesProcessed = 0;
      const filesToProcess = Array.from(files);

      for (const file of filesToProcess) {
        if (!file.type.startsWith('image/')) {
          setError(`Unsupported file type: "${file.name}". Please upload a common image format.`);
          event.target.value = '';
          return;
        }

        if (file.size > MAX_FILE_SIZE_BYTES) {
          setError(`Image "${file.name}" is too large. Maximum size is ${MAX_FILE_SIZE_MB}MB.`);
          event.target.value = '';
          return;
        }
        
        const reader = new FileReader();
        reader.onloadend = () => {
          if (reader.result) {
            newImages.push(reader.result as string);
          }
          filesProcessed++;
          if (filesProcessed === filesToProcess.length) {
            setOriginalImages(prev => [...prev, ...newImages]);
          }
        };
        reader.onerror = () => {
          console.error(`Failed to read file: ${file.name}`);
          setError(`Could not read file "${file.name}". It may be corrupted.`);
          event.target.value = '';
        };
        reader.readAsDataURL(file);
      }
      
      event.target.value = '';
    }
  };

  const handleClearImage = (indexToRemove: number) => {
    setOriginalImages(prevImages => prevImages.filter((_, index) => index !== indexToRemove));
    if (originalImages.length === 1 && fileInputRef.current) {
        fileInputRef.current.value = '';
    }
  };
  
  const handleBack = () => {
    setAppState(AppState.Capturing);
    setAnimationAssets(null);
  };
  
  const handleSuggestionClick = (prompt: string) => {
    setStoryPrompt(currentPrompt => {
      const parts = currentPrompt.split('.').map(p => p.trim()).filter(Boolean);
      const newPromptPart = prompt.endsWith('.') ? prompt.slice(0, -1) : prompt;
      const promptIndex = parts.indexOf(newPromptPart);
      
      if (ALLOW_MULTIPLE_PROMPT_SELECTION) {
        if (promptIndex > -1) {
          parts.splice(promptIndex, 1);
        } else {
          parts.push(newPromptPart);
        }
        return parts.length > 0 ? parts.join('. ') + '.' : '';
      } else {
        if (promptIndex > -1) {
          return '';
        } else {
          return newPromptPart + '.';
        }
      }
    });
  };

  const handleReferenceUploadClick = () => {
    referenceFileInputRef.current?.click();
  };

  const handleReferenceFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const files = event.target.files;
    if (files && files.length > 0) {
      if (referenceFiles.length + files.length > MAX_REFERENCE_FILES) {
        setError(`You can upload a maximum of ${MAX_REFERENCE_FILES} reference files.`);
        event.target.value = '';
        return;
      }

      const newFiles: ReferenceFile[] = [];
      let filesProcessed = 0;
      const filesToProcess = Array.from(files);

      for (const file of filesToProcess) {
        if (file.size > MAX_REFERENCE_FILE_SIZE_BYTES) {
          setError(`File "${file.name}" is too large. Maximum size is ${MAX_REFERENCE_FILE_SIZE_MB}MB.`);
          event.target.value = '';
          return;
        }

        const reader = new FileReader();
        reader.onloadend = () => {
          if (reader.result) {
            const newFile: ReferenceFile = {
              id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
              name: file.name,
              type: file.type,
              dataUrl: reader.result as string,
              size: file.size,
            };
            newFiles.push(newFile);
          }
          filesProcessed++;
          if (filesProcessed === filesToProcess.length) {
            setReferenceFiles(prev => [...prev, ...newFiles]);
          }
        };
        reader.onerror = () => {
          console.error(`Failed to read file: ${file.name}`);
          setError(`Could not read file "${file.name}". It may be corrupted.`);
          event.target.value = '';
        };
        reader.readAsDataURL(file);
      }

      event.target.value = '';
    }
  };

  const handleRemoveReferenceFile = (id: string) => {
    setReferenceFiles(prev => prev.filter(file => file.id !== id));
  };

  const handleSaveDraft = () => {
    const draft: DraftState = { originalImages, storyPrompt, referenceFiles };
    localStorage.setItem('bananimateDraft', JSON.stringify(draft));
    setDraftExists(true);
    setShowSavedMessage(true);
    setTimeout(() => setShowSavedMessage(false), 2000);
  };

  const handleLoadDraft = () => {
    const draftString = localStorage.getItem('bananimateDraft');
    if (draftString) {
      const draft: DraftState = JSON.parse(draftString);
      setOriginalImages(draft.originalImages || []);
      setStoryPrompt(draft.storyPrompt || '');
      setReferenceFiles(draft.referenceFiles || []);
    }
  };
  
  const handlePrimaryAction = useCallback(() => {
    if (isCameraOpen) {
        if (cameraViewRef.current) {
            shouldAnimateAfterCapture.current = true;
            cameraViewRef.current.capture();
        }
    } else {
        handleCreateAnimation();
    }
  }, [isCameraOpen, handleCreateAnimation]);
  
  const isBananimateDisabled = !isCameraOpen && originalImages.length === 0 && (REQUIRE_IMAGE_FOR_ANIMATION || !storyPrompt.trim());

  const renderContent = () => {
    switch (appState) {
      case AppState.Capturing:
        return (
          <div className="flex flex-col items-center justify-start w-full max-w-2xl mx-auto p-4 h-full">
            <header className="w-full flex justify-between items-center mb-4">
              <h1 className="text-2xl font-bold text-amber-400">BANANIMATE 🍌</h1>
              <div className="flex items-center gap-2 relative">
                <button onClick={handleSaveDraft} className="flex items-center gap-2 text-stone-300 hover:text-white bg-stone-800 hover:bg-stone-700 transition-colors px-3 py-2 rounded-md text-sm focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-stone-900 focus-visible:ring-amber-500">
                  <SaveIcon className="w-4 h-4" /> Save Draft
                </button>
                 {showSavedMessage && <span className="absolute right-0 -bottom-6 text-xs text-green-400">Saved!</span>}
                <button onClick={handleLoadDraft} disabled={!draftExists} className="flex items-center gap-2 text-stone-300 hover:text-white bg-stone-800 hover:bg-stone-700 transition-colors px-3 py-2 rounded-md text-sm disabled:opacity-50 disabled:cursor-not-allowed focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-stone-900 focus-visible:ring-amber-500">
                  <FolderOpenIcon className="w-4 h-4" /> Load Draft
                </button>
              </div>
            </header>

            <ReferenceFiles
              files={referenceFiles}
              onRemove={handleRemoveReferenceFile}
              onUpload={handleReferenceUploadClick}
            />
            
            <div className="relative w-full aspect-square bg-stone-800 border-2 border-dashed border-stone-700 rounded-lg overflow-hidden shadow-lg flex items-center justify-center mb-4">
              {isCameraOpen ? (
                  <>
                    <CameraView ref={cameraViewRef} onCapture={handleCapture} onError={handleCameraError} />
                    <div className="absolute top-4 right-4 flex flex-col gap-3">
                       <button onClick={() => setIsCameraOpen(false)} className="bg-stone-900/60 p-2 rounded-full text-white hover:bg-stone-900/80 transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-black focus-visible:ring-amber-500" aria-label="Close camera">
                        <XCircleIcon className="w-6 h-6" />
                      </button>
                      {hasMultipleCameras && (
                          <button onClick={handleFlipCamera} className="bg-stone-900/60 p-2 rounded-full text-white hover:bg-stone-900/80 transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-black focus-visible:ring-amber-500" aria-label="Flip camera">
                              <SwitchCameraIcon className="w-6 h-6" />
                          </button>
                      )}
                    </div>
                  </>
              ) : originalImages.length > 0 ? (
                <div className="w-full h-full overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-2 p-2 bg-stone-800/50">
                  {originalImages.map((imgSrc, index) => (
                    <div key={index} className="relative aspect-square rounded-md overflow-hidden group">
                      <img src={imgSrc} alt={`Input ${index + 1}`} className="w-full h-full object-cover" />
                      <button onClick={() => handleClearImage(index)} className="absolute top-1.5 right-1.5 bg-black/60 p-1 rounded-full text-white opacity-0 group-hover:opacity-100 transition-opacity focus:opacity-100 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-black focus-visible:ring-amber-500" aria-label={`Remove image ${index + 1}`}>
                        <XCircleIcon className="w-5 h-5" />
                      </button>
                    </div>
                  ))}
                  <div className="flex flex-col gap-2 aspect-square">
                    <button onClick={() => setIsCameraOpen(true)} className="flex-1 bg-stone-700/80 text-white font-bold rounded-md hover:bg-stone-700 transition-colors duration-200 flex flex-col items-center justify-center p-2 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-stone-900 focus-visible:ring-amber-500">
                      <CameraIcon className="w-8 h-8 mb-1" /><span>Camera</span>
                    </button>
                    <button onClick={handleUploadClick} className="flex-1 bg-stone-700/80 text-white font-bold rounded-md hover:bg-stone-700 transition-colors duration-200 flex flex-col items-center justify-center p-2 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-stone-900 focus-visible:ring-amber-500">
                      <UploadIcon className="w-8 h-8 mb-1" /><span>Upload</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center h-full w-full">
                  <p className="mb-4 text-stone-400">
                    {REQUIRE_IMAGE_FOR_ANIMATION ? 'Add an image to start' : 'Optionally, add an image'}
                  </p>
                  <div className="flex items-center gap-4">
                    <button onClick={() => setIsCameraOpen(true)} className="w-44 bg-stone-700 text-stone-200 font-medium py-3 px-4 rounded-lg hover:bg-stone-600 transition-colors duration-300 flex items-center justify-center focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-stone-900 focus-visible:ring-amber-500" aria-label="Use camera to take a photo">
                      <CameraIcon className="w-5 h-5 mr-2" /> Open Camera
                    </button>
                    <button onClick={handleUploadClick} className="w-44 bg-stone-700 text-stone-200 font-medium py-3 px-4 rounded-lg hover:bg-stone-600 transition-colors duration-300 flex items-center justify-center focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-stone-900 focus-visible:ring-amber-500" aria-label="Upload an image from your device">
                      <UploadIcon className="w-5 h-5 mr-2" /> Upload Image
                    </button>
                  </div>
                </div>
              )}
            </div>

            {error && (
              <div className="w-full bg-red-900/50 border border-red-700 text-red-200 px-4 py-3 rounded-lg relative mb-4 flex items-center justify-between animate-shake" role="alert">
                <div className="pr-4">
                  <strong className="font-bold block">Banan-uh-oh!</strong>
                  <span className="block mt-1 text-sm">{error}</span>
                </div>
                <button onClick={() => setError(null)} className="p-1 -mr-2 flex-shrink-0" aria-label="Close error message">
                  <XCircleIcon className="w-6 h-6" />
                </button>
              </div>
            )}
            
            <div className="w-full space-y-3 mb-4 no-scrollbar overflow-y-auto" aria-label="Animation style suggestions">
                {promptCategories.map((category) => (
                  <div key={category.title}>
                    <h3 className="text-sm font-medium text-stone-400 uppercase tracking-widest mb-2 px-1">{category.title}</h3>
                    <div className="flex flex-wrap gap-2">
                      {category.suggestions.map(({ label, prompt }) => {
                        const promptToCheck = prompt.endsWith('.') ? prompt.slice(0, -1) : prompt;
                        const isActive = storyPrompt.split('.').map(p => p.trim()).includes(promptToCheck);
                        const ariaLabelAction = isActive ? 'Remove' : 'Add';
                        return (
                          <button key={label} onClick={() => handleSuggestionClick(prompt)} className={`px-3 py-1.5 text-sm rounded-full transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-stone-900 focus-visible:ring-amber-500 ${isActive ? 'bg-amber-600 text-white font-medium' : 'bg-stone-800 hover:bg-stone-700 text-stone-300'}`} title={prompt} aria-label={`${ariaLabelAction} animation prompt: ${prompt}`}>
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
            </div>
            <div className="w-full mt-auto space-y-4">
              <textarea
                ref={storyPromptTextareaRef}
                id="storyPrompt"
                rows={2}
                className="w-full bg-stone-800 text-stone-100 border border-stone-700 rounded-lg px-4 py-3 focus:ring-amber-500 focus:border-amber-500 transition-all duration-300 text-base resize-none overflow-y-hidden"
                placeholder="Or describe your own animation idea..."
                value={storyPrompt}
                onChange={e => setStoryPrompt(e.target.value)}
                aria-label="Animation prompt"
              />
              <button onClick={handlePrimaryAction} disabled={isBananimateDisabled} className="w-full bg-amber-600 text-stone-900 font-bold py-4 px-6 rounded-lg hover:bg-amber-500 transition-colors duration-300 disabled:bg-stone-700 disabled:text-stone-500 disabled:cursor-not-allowed text-lg uppercase tracking-wider focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-stone-900 focus-visible:ring-amber-400">
                {isCameraOpen ? 'Capture & Animate' : 'Bananimate!'}
              </button>
            </div>

            <input type="file" ref={fileInputRef} onChange={handleFileChange} className="hidden" accept="image/*" multiple />
            <input
              type="file"
              ref={referenceFileInputRef}
              onChange={handleReferenceFileChange}
              className="hidden"
              accept="image/*,application/pdf,.pdf,.doc,.docx,.txt,.md"
              multiple
            />
          </div>
        );
      case AppState.Processing:
        return <LoadingOverlay />;
      case AppState.Animating:
        return animationAssets ? <AnimationPlayer assets={animationAssets} onRegenerate={() => handleCreateAnimation(true)} onBack={handleBack} /> : null;
      case AppState.Error:
        return (
          <div className="text-center bg-red-900/50 p-8 rounded-lg max-w-md w-full border border-red-800">
            <p className="text-stone-200 mb-6 font-medium text-lg">{error}</p>
            <button onClick={handleBack} className="bg-amber-600 text-stone-900 font-bold py-3 px-6 rounded-lg hover:bg-amber-500 transition-colors duration-300 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-stone-900 focus-visible:ring-amber-500">Try Again</button>
          </div>
        );
    }
  };

  // FIX: Add a return statement to the App component. A React functional component must return a ReactNode.
  return (
    <div className="bg-stone-900 text-stone-100 min-h-screen flex flex-col items-center justify-center font-sans">
      <main className="w-full h-full flex-grow flex items-center justify-center">
        {renderContent()}
      </main>
    </div>
  );
};

// FIX: Add a default export to the App component so it can be imported in index.tsx.
export default App;
