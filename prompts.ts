/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

export interface PromptSuggestion {
  label: string;
  prompt: string;
}

export interface PromptCategory {
  title: string;
  suggestions: PromptSuggestion[];
}

export const promptCategories: PromptCategory[] = [
  {
    title: 'Stop Motion Styles',
    suggestions: [
      { label: 'Stop Motion', prompt: 'Use the provided images as a sequence to create a stop-motion animation that tells a visual story.' },
      { label: 'Claymation', prompt: 'Animate the subject in a charming, thumb-printed claymation style.' },
      { label: 'Paper Cut-out', prompt: 'Create a paper cut-out stop motion animation with visible layers and textures.' },
      { label: 'Object Animation', prompt: 'Animate the inanimate object in the photo, making it move on its own.' },
    ],
  },
  {
    title: 'For Your Brand',
    suggestions: [
      { label: 'Logo Reveal', prompt: 'Animate my logo with a clean, professional reveal.' },
      { label: 'Product Showcase', prompt: 'Create a stop-motion animation of the product in the image.' },
      { label: '3D Spin', prompt: 'Spin the subject 360 degrees in a smooth 3D rotation.' },
      { label: 'Text Explainer', prompt: 'Animate kinetic typography to explain a key feature.' },
    ],
  },
  {
    title: 'For Your Content',
    suggestions: [
      { label: 'Cute Stickers', prompt: 'Add cute, hand-drawn, wiggling stickers like stars and hearts around the subject.' },
      { label: 'Glitch Effect', prompt: 'Add a digital glitch and VHS distortion effect to the animation.' },
      { label: '8-Bit Game', prompt: 'Transform the scene into an 8-bit retro video game style.' },
      { label: "On My Way!", prompt: "Tell them I'm 'On my way!'." },
    ],
  },
  {
    title: 'Aesthetics & Effects',
    suggestions: [
      { label: 'Vintage Film', prompt: 'Apply a grainy, vintage 8mm film look with light leaks.' },
      { label: 'Pencil Sketch', prompt: 'Animate this in the style of a hand-drawn charcoal pencil sketch.' },
      { label: 'Watercolor', prompt: 'Animate with a beautiful, blooming watercolor effect.' },
      { label: 'Neon Glow', prompt: 'Give the subject a vibrant, pulsating neon glow outline.' },
    ],
  },
  {
    title: 'UI & Web Elements',
    suggestions: [
      { label: 'Loading Spinner', prompt: 'Animate the object into a looping, creative loading spinner.' },
      { label: 'Animated Icon', prompt: 'Turn the subject into a simple, clean, animated icon for a website.' },
      { label: 'Button Press', prompt: 'Animate the subject as if it is a button being pressed and released.' },
      { label: 'Toggle Switch', prompt: 'Animate the subject moving back and forth like a UI toggle switch.' },
    ],
  },
];

export const buildCreativeInstruction = (
  storyPrompt: string, 
  originalImages: string[] | null, 
  frameCount: number
): string => {
  const isStopMotion = storyPrompt.toLowerCase().includes('stop-motion');

  const baseInstruction = `Create a short, ${frameCount}-frame animation. The movement should be smooth and believable, and the final frame should loop back smoothly to the first.`;
  const styleConsistencyInstruction = `It is crucial that all ${frameCount} frames are in the same, consistent artistic style.`;
  const identityLockInstruction = `Maintain the subject's core facial features and identity consistently across all frames. The person or subject should be clearly recognizable from one frame to the next. Avoid distorting the face or adding new features.`;
  
  let frameDurationInstruction = `
Based on the creative direction, determine the optimal frame duration for the animation.
- For slow, story-like animations, choose a longer duration (e.g., 400-2000ms per frame).
- For fast, dynamic animations, choose a shorter duration (e.g., 80-120ms per frame).
`;

  if (isStopMotion) {
      frameDurationInstruction = `
Based on the creative direction, determine the optimal frame duration for the animation.
- Since this is a stop-motion animation, a slightly longer frame duration (e.g., 200-500ms) is preferred to create the classic choppy effect.
      `;
  }

  let creativeDirection = '';
  if (originalImages && originalImages.length > 0) {
    const imageCount = originalImages.length;
    const promptText = storyPrompt ? `based on the following description: "${storyPrompt}"` : 'using your creative interpretation of the image(s).';
    
    if (imageCount > 1 && isStopMotion) {
       const coreDirectives = `--- NON-NEGOTIABLE CORE DIRECTIVES ---
1.  **POSE & FRAMING FIDELITY:** This is the most important rule. You MUST use the provided images as a direct visual reference.
    -   The pose of the subject in each output frame MUST EXACTLY MATCH the pose in the corresponding input image.
    -   The camera framing (e.g., close-up, full-body shot), composition, and zoom level of each output frame MUST EXACTLY MATCH the corresponding input image.
    -   DO NOT invent new poses.
    -   DO NOT change the subject's actions or alter their poses.
    -   DO NOT re-crop or re-frame the shot. Your job is to apply a new style, not to change the cinematography.
2.  **IMAGE UTILIZATION:** Every single provided image MUST be used as a keyframe in the final animation. Do not skip any.
--- END OF CORE DIRECTIVES ---`;

       let keyframeInstruction = '';
        if (imageCount < frameCount) {
            keyframeInstruction = `You have been provided with ${imageCount} images. Your task is to generate a full ${frameCount}-frame animation by following these steps:
1. First, analyze the provided images to determine the most logical and compelling story sequence.
2. Re-style these keyframes into a consistent artistic look, strictly following the Core Directives above.
3. Generate the necessary intermediate frames to create a continuous story that connects the keyframes. These in-between frames must also adhere to the established artistic style and create a logical transition.`;
        } else { // imageCount >= frameCount
            keyframeInstruction = `You have been provided with ${imageCount} images. Follow these steps:
1. First, analyze the provided images to determine the most logical and compelling story sequence.
2. If more than ${frameCount} images are provided, select the best ${frameCount} to tell the story.
3. Your task is to re-style all ${frameCount} chosen images in a consistent artistic style, strictly following the Core Directives above. The final sprite sheet must contain exactly ${frameCount} frames based on your determined sequence.`;
        }
       
       creativeDirection = `
CREATIVE DIRECTION (based on user images and prompt):
${coreDirectives}

Your creative task is to execute the following:
${keyframeInstruction}
The final animation must have a classic, choppy stop-motion feel. ${storyPrompt ? `The story's artistic theme should be: "${storyPrompt}"` : ''}
${baseInstruction.replace('smooth and believable', 'sequential and clear')}
${styleConsistencyInstruction}
${identityLockInstruction}`;

    } else if (imageCount > 1) {
       creativeDirection = `
CREATIVE DIRECTION (based on user images and prompt):
Animate a sequence that transitions between or combines elements from the provided ${imageCount} images, ${promptText}
${baseInstruction}
${styleConsistencyInstruction}
${identityLockInstruction}`;
    } else {
        creativeDirection = `
CREATIVE DIRECTION (based on user image and prompt):
Animate the subject from the provided image ${promptText}
${baseInstruction}
${styleConsistencyInstruction}
${identityLockInstruction}`;
    }

  } else if (storyPrompt) {
    creativeDirection = `
CRE.ATIVE DIRECTION (based on user prompt):
Create an animation from scratch based on the following description: "${storyPrompt}".
${baseInstruction}`;
  } else {
      return '';
  }

  return `
${creativeDirection}
${frameDurationInstruction}

REQUIRED RESPONSE FORMAT:
Your response MUST contain two parts:
1. A valid JSON object containing a single key: "frameDuration". The value must be a number representing the milliseconds per frame (between 80 and 2000, per instructions above). Do not wrap the JSON in markdown backticks.
2. The ${frameCount}-frame sprite sheet image.

Example of the JSON part:
{"frameDuration": 250}
`;
};