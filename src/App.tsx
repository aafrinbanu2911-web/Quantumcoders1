/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { Search, Play, Pause, Brain, Lightbulb, Globe, Zap, ChevronRight, ChevronLeft, RefreshCcw, Video, Loader2, Maximize, Volume2 } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { GoogleGenAI, Type } from "@google/genai";

declare global {
  interface Window {
    aistudio: {
      hasSelectedApiKey: () => Promise<boolean>;
      openSelectKey: () => Promise<void>;
    };
  }
}

// --- Types ---

interface Scene {
  title: string;
  description: string;
  visualDescription: string;
  ahaMoment: string;
}

interface Lesson {
  concept: string;
  shortExplanation: string;
  scenes: Scene[];
  realWorldAnalogy: string;
  funFact: string;
}

// --- Constants ---

const SUGGESTIONS = [
  { name: "Newton's Second Law", category: "Physics" },
  { name: "Programming For Loop", category: "Code" },
  { name: "Pythagorean Theorem", category: "Math" },
  { name: "How Photosynthesis works", category: "Biology" },
  { name: "Ohm's Law V=IR", category: "Physics" },
  { name: "Newton's Law of Gravitation", category: "Physics" },
];

const LOADING_STEPS = [
  "Deconstructing concept...",
  "Building storyboard...",
  "Preparing animation...",
  "Writing loop idea...",
  "Finalizing visual story..."
];

// --- App Component ---

export default function App() {
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [loadingStep, setLoadingStep] = useState(0);
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [activeScene, setActiveScene] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [isVideoGenerating, setIsVideoGenerating] = useState(false);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoStatus, setVideoStatus] = useState<string>('');
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);

  const aiRef = useRef<GoogleGenAI | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    aiRef.current = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || '' });
  }, []);

  const generateLesson = async (concept: string) => {
    if (!aiRef.current || !concept.trim()) return;

    setIsLoading(true);
    setLoadingStep(0);
    setError(null);
    setLesson(null);

    const loadingInterval = setInterval(() => {
      setLoadingStep(prev => (prev + 1) % LOADING_STEPS.length);
    }, 2000);

    try {
      const response = await aiRef.current.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: `Create a visual learning lesson for the concept: "${concept}". 
        The lesson should be broken down into 3 distinct scenes that build on each other.
        Each scene should have a title, a brief description of what's happening, a visual description (for a diagram or animation), and an "Aha Moment" (a key insight).
        Also provide a short overall explanation, a real-world analogy, and a fun fact.`,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              concept: { type: Type.STRING },
              shortExplanation: { type: Type.STRING },
              scenes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    description: { type: Type.STRING },
                    visualDescription: { type: Type.STRING },
                    ahaMoment: { type: Type.STRING },
                  },
                  required: ["title", "description", "visualDescription", "ahaMoment"]
                },
                minItems: 3,
                maxItems: 3
              },
              realWorldAnalogy: { type: Type.STRING },
              funFact: { type: Type.STRING },
            },
            required: ["concept", "shortExplanation", "scenes", "realWorldAnalogy", "funFact"]
          }
        }
      });

      const data = JSON.parse(response.text || '{}');
      setLesson(data);
      setActiveScene(0);
    } catch (err) {
      console.error(err);
      setError("Visualization failed. Check your connection and try again.");
    } finally {
      clearInterval(loadingInterval);
      setIsLoading(false);
    }
  };

  const generateVideo = async () => {
    if (!lesson) return;

    if (!(await window.aistudio.hasSelectedApiKey())) {
      await window.aistudio.openSelectKey();
    }

    setIsVideoGenerating(true);
    setVideoStatus('Initializing video generation...');
    setVideoUrl(null);

    try {
      // Create a fresh instance to ensure we use the latest API key from the dialog
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY || process.env.GEMINI_API_KEY || '' });
      
      let operation = await ai.models.generateVideos({
        model: 'veo-3.1-fast-generate-preview',
        prompt: `A high-quality educational animation explaining ${lesson.concept}. Scene: ${lesson.scenes[activeScene].visualDescription}. Style: Clean, minimalist, 2D vector animation with vibrant colors, educational style.`,
        config: {
          numberOfVideos: 1,
          resolution: '720p',
          aspectRatio: '16:9'
        }
      });

      setVideoStatus('Generating video (this may take a few minutes)...');

      while (!operation.done) {
        await new Promise(resolve => setTimeout(resolve, 10000));
        operation = await ai.operations.getVideosOperation({ operation: operation });
      }

      const downloadLink = operation.response?.generatedVideos?.[0]?.video?.uri;
      if (downloadLink) {
        const apiKey = process.env.API_KEY || process.env.GEMINI_API_KEY || '';
        const response = await fetch(downloadLink, {
          method: 'GET',
          headers: {
            'x-goog-api-key': apiKey,
          },
        });
        const blob = await response.blob();
        setVideoUrl(URL.createObjectURL(blob));
      }
    } catch (err: any) {
      console.error(err);
      if (err.message?.includes("Requested entity was not found")) {
        setError("API Key issue. Please select a valid paid API key.");
        await window.aistudio.openSelectKey();
      } else {
        setError("Video generation failed. Please try again.");
      }
    } finally {
      setIsVideoGenerating(false);
      setVideoStatus('');
    }
  };

  const togglePlay = () => {
    if (videoRef.current) {
      if (isPlaying) {
        videoRef.current.pause();
      } else {
        videoRef.current.play();
      }
      setIsPlaying(!isPlaying);
    }
  };

  const handleTimeUpdate = () => {
    if (videoRef.current) {
      const current = videoRef.current.currentTime;
      const total = videoRef.current.duration;
      setProgress((current / total) * 100);
    }
  };

  const handleLoadedMetadata = () => {
    if (videoRef.current) {
      setDuration(videoRef.current.duration);
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (videoRef.current) {
      const seekTime = (parseFloat(e.target.value) / 100) * videoRef.current.duration;
      videoRef.current.currentTime = seekTime;
      setProgress(parseFloat(e.target.value));
    }
  };

  const formatTime = (time: number) => {
    const minutes = Math.floor(time / 60);
    const seconds = Math.floor(time % 60);
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  };

  return (
    <div className="min-h-screen bg-[#F3F3F3] text-black font-sans selection:bg-neo-yellow/50">
      {/* Header */}
      <header className="bg-neo-yellow border-b-4 border-black py-6 px-6 shadow-[0px_4px_0px_0px_rgba(0,0,0,1)]">
        <div className="max-w-4xl mx-auto flex items-center justify-between">
          <motion.div 
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            className="flex items-center gap-3"
          >
            <div className="w-12 h-12 bg-black rounded-full flex items-center justify-center">
              <Brain className="w-7 h-7 text-neo-yellow" />
            </div>
            <h1 className="text-4xl font-black tracking-tighter uppercase">
              VisuLearn
            </h1>
          </motion.div>
          <div className="hidden md:flex items-center gap-4 text-[10px] uppercase tracking-[0.3em] font-black">
            <span>AI Visual Learning</span>
            <span className="w-2 h-2 bg-black rounded-full"></span>
            <span>1 Minute • 1 Concept</span>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-6 py-12">

        {/* Search Section */}
        <section className="mb-12">
          <div className="bg-white border-4 border-black p-6 shadow-[8px_8px_0px_0px_rgba(0,0,0,1)]">
            <h2 className="text-xl font-black uppercase mb-4">Enter Concept</h2>
            <div className="flex flex-col md:flex-row gap-4">
              <input 
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && generateLesson(input)}
                placeholder="QUANTUM PHYSICS, REACT..."
                className="flex-1 bg-white border-4 border-black px-4 py-3 text-lg placeholder:text-gray-400 font-bold uppercase focus:outline-none"
              />
              <button 
                onClick={() => generateLesson(input)}
                disabled={isLoading || !input.trim()}
                className="bg-neo-green brutalist-button px-8 py-3 font-black uppercase flex items-center justify-center gap-2 disabled:bg-gray-300"
              >
                {isLoading ? <RefreshCcw className="w-6 h-6 animate-spin" /> : <Play className="w-6 h-6 fill-current" />}
                Generate
              </button>
            </div>
          </div>

          {/* Suggestions */}
          <div className="mt-8 flex flex-wrap gap-3 justify-center">
            {SUGGESTIONS.map((s, idx) => (
              <button
                key={idx}
                onClick={() => {
                  setInput(s.name);
                  generateLesson(s.name);
                }}
                className={`flex items-center gap-2 px-4 py-2 border-4 border-black font-black uppercase text-xs brutalist-button ${
                  idx % 4 === 0 ? 'bg-neo-pink' : 
                  idx % 4 === 1 ? 'bg-neo-yellow' : 
                  idx % 4 === 2 ? 'bg-neo-green' : 'bg-neo-blue text-white'
                }`}
              >
                <Zap className="w-3 h-3" />
                {s.name}
              </button>
            ))}
          </div>
        </section>

        {/* Error Message */}
        <AnimatePresence>
          {error && (
            <motion.div 
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="mb-8 p-4 bg-red-500 border-4 border-black shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] text-white font-black uppercase text-center flex items-center justify-center gap-2"
            >
              <Zap className="w-4 h-4" />
              {error}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Loading State */}
        <AnimatePresence>
          {isLoading && (
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex flex-col items-center justify-center py-20 gap-8"
            >
              <div className="relative">
                <div className="w-24 h-24 border-8 border-black border-t-neo-yellow rounded-full animate-spin"></div>
                <Brain className="absolute inset-0 m-auto w-10 h-10 text-black" />
              </div>
              <div className="text-center bg-white border-4 border-black p-8 shadow-[8px_8px_0px_0px_rgba(0,0,0,1)]">
                <h3 className="text-2xl font-black uppercase mb-4">Generating visual story...</h3>
                <div className="flex flex-col gap-2">
                  {LOADING_STEPS.map((step, idx) => (
                    <p key={idx} className={`text-sm font-bold uppercase transition-all duration-500 ${idx === loadingStep ? 'text-neo-pink' : 'text-gray-400'}`}>
                      {step}
                    </p>
                  ))}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Lesson Content */}
        <AnimatePresence>
          {lesson && !isLoading && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-12"
            >
              {/* Main Visual Card */}
              <div className="bg-white border-4 border-black shadow-[12px_12px_0px_0px_rgba(0,0,0,1)] overflow-hidden">
                <div className="p-8 border-b-4 border-black bg-neo-yellow/10">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="text-4xl font-black uppercase tracking-tight">{lesson.concept}</h2>
                    <div className="px-4 py-1 bg-black text-neo-yellow font-black uppercase text-xs tracking-widest">
                      VIZUFIED STORY
                    </div>
                  </div>
                  <p className="text-lg font-bold leading-relaxed">
                    {lesson.shortExplanation}
                  </p>
                </div>

                {/* Visual Area */}
                <div className="aspect-video bg-gray-200 relative flex items-center justify-center p-12 overflow-hidden border-b-4 border-black">
                  {/* Top Bar inside Visual Area */}
                  <div className="absolute top-6 left-8 right-8 flex items-center justify-between z-20">
                    <div className="flex items-center gap-4">
                      <h3 className="text-lg font-black uppercase text-black bg-white px-3 py-1 border-2 border-black">
                        {lesson.scenes[activeScene].title}
                      </h3>
                      <button 
                        onClick={generateVideo}
                        disabled={isVideoGenerating}
                        className="flex items-center gap-2 px-3 py-1 bg-neo-green border-2 border-black font-black text-[10px] uppercase tracking-widest hover:translate-x-[1px] hover:translate-y-[1px] transition-all disabled:opacity-50"
                      >
                        {isVideoGenerating ? <Loader2 className="w-3 h-3 animate-spin" /> : <Video className="w-3 h-3" />}
                        {isVideoGenerating ? 'Generating...' : 'Generate Video'}
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <button 
                        onClick={() => { setVideoUrl(null); setActiveScene(activeScene); }}
                        className="p-2 bg-white border-2 border-black hover:bg-gray-100 transition-all"
                      >
                        <RefreshCcw className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <AnimatePresence mode="wait">
                    {videoUrl ? (
                      <motion.div
                        key="video"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        className="absolute inset-0 z-10 bg-black flex flex-col"
                      >
                        <video 
                          ref={videoRef}
                          src={videoUrl} 
                          autoPlay 
                          loop 
                          onTimeUpdate={handleTimeUpdate}
                          onLoadedMetadata={handleLoadedMetadata}
                          onPlay={() => setIsPlaying(true)}
                          onPause={() => setIsPlaying(false)}
                          className="w-full h-full object-contain"
                        />
                        
                        {/* Custom Video Controls */}
                        <div className="absolute bottom-0 left-0 right-0 p-4 bg-gradient-to-t from-black/80 to-transparent opacity-0 hover:opacity-100 transition-opacity duration-300">
                          <div className="flex flex-col gap-2">
                            {/* Seek Bar */}
                            <input 
                              type="range" 
                              min="0" 
                              max="100" 
                              value={progress}
                              onChange={handleSeek}
                              className="w-full h-2 bg-white/30 rounded-lg appearance-none cursor-pointer accent-neo-green"
                            />
                            
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-4">
                                <button 
                                  onClick={togglePlay}
                                  className="text-white hover:text-neo-green transition-colors"
                                >
                                  {isPlaying ? <Pause className="w-6 h-6 fill-current" /> : <Play className="w-6 h-6 fill-current" />}
                                </button>
                                <div className="text-white text-xs font-black uppercase tracking-widest">
                                  {formatTime(videoRef.current?.currentTime || 0)} / {formatTime(duration)}
                                </div>
                              </div>
                              <div className="flex items-center gap-4">
                                <Volume2 className="w-5 h-5 text-white" />
                                <Maximize className="w-5 h-5 text-white" />
                              </div>
                            </div>
                          </div>
                        </div>
                      </motion.div>
                    ) : isVideoGenerating ? (
                      <motion.div
                        key="loading-video"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        className="relative z-10 text-center"
                      >
                        <div className="mb-6 inline-block p-6 bg-white border-4 border-black shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] animate-bounce">
                          <Video className="w-12 h-12 text-black" />
                        </div>
                        <p className="text-xl font-black uppercase tracking-tight">{videoStatus}</p>
                      </motion.div>
                    ) : (
                      <motion.div
                        key={activeScene}
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 1.05 }}
                        className="relative z-10 text-center max-w-lg"
                      >
                        <div className="mb-8 inline-block p-6 bg-white border-4 border-black shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]">
                          <Brain className="w-16 h-16 text-black" />
                        </div>
                        <p className="text-2xl text-black font-black leading-tight tracking-tight uppercase">
                          {lesson.scenes[activeScene].visualDescription}
                        </p>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* Navigation Overlay */}
                  <div className="absolute bottom-6 left-0 right-0 flex justify-center gap-4 z-20">
                    <button 
                      onClick={() => setActiveScene(prev => Math.max(0, prev - 1))}
                      disabled={activeScene === 0}
                      className="p-3 bg-white border-4 border-black disabled:opacity-20 transition-all active:translate-y-[2px]"
                    >
                      <ChevronLeft className="w-6 h-6" />
                    </button>
                    <div className="flex items-center gap-2">
                      {lesson.scenes.map((_, idx) => (
                        <button 
                          key={idx}
                          onClick={() => setActiveScene(idx)}
                          className={`h-4 border-2 border-black transition-all ${idx === activeScene ? 'w-12 bg-neo-green' : 'w-4 bg-white'}`}
                        />
                      ))}
                    </div>
                    <button 
                      onClick={() => setActiveScene(prev => Math.min(lesson.scenes.length - 1, prev + 1))}
                      disabled={activeScene === lesson.scenes.length - 1}
                      className="p-3 bg-white border-4 border-black disabled:opacity-20 transition-all active:translate-y-[2px]"
                    >
                      <ChevronRight className="w-6 h-6" />
                    </button>
                  </div>
                </div>

                {/* Scene Details Navigation */}
                <div className="flex">
                  {lesson.scenes.map((scene, idx) => (
                    <button
                      key={idx}
                      onClick={() => setActiveScene(idx)}
                      className={`flex-1 p-4 text-center transition-all border-r-4 border-black last:border-r-0 relative font-black uppercase text-xs ${activeScene === idx ? 'bg-neo-yellow' : 'bg-white hover:bg-gray-100'}`}
                    >
                      <span className="text-[9px] mb-1 block opacity-50">Scene {idx + 1}</span>
                      <div className="truncate">{scene.title}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Info Grid - Matching Video Structure */}
              <div className="grid md:grid-cols-3 gap-6">
                {/* What's Happening (2/3 width) */}
                <div className="md:col-span-2 bg-neo-pink border-4 border-black p-8 shadow-[8px_8px_0px_0px_rgba(0,0,0,1)]">
                  <div className="flex items-center gap-3 mb-4">
                    <div className="p-2 bg-black rounded-lg">
                      <Zap className="w-5 h-5 text-neo-pink" />
                    </div>
                    <h3 className="font-black text-sm uppercase tracking-widest">What's Happening</h3>
                  </div>
                  <p className="text-black leading-relaxed font-bold text-lg">
                    {lesson.scenes[activeScene].description}
                  </p>
                </div>

                {/* Aha Moment (1/3 width) */}
                <div className="bg-neo-green border-4 border-black p-8 shadow-[8px_8px_0px_0px_rgba(0,0,0,1)]">
                  <div className="flex items-center gap-3 mb-4">
                    <div className="p-2 bg-black rounded-lg">
                      <Lightbulb className="w-5 h-5 text-neo-green" />
                    </div>
                    <h3 className="font-black text-sm uppercase tracking-widest">Aha Moment</h3>
                  </div>
                  <p className="text-black leading-relaxed italic font-black text-xl">
                    {lesson.scenes[activeScene].ahaMoment}
                  </p>
                </div>

                {/* Real World Analogy */}
                <div className="bg-neo-blue border-4 border-black p-8 shadow-[8px_8px_0px_0px_rgba(0,0,0,1)] text-white">
                  <div className="flex items-center gap-3 mb-4">
                    <div className="p-2 bg-white rounded-lg">
                      <Globe className="w-5 h-5 text-neo-blue" />
                    </div>
                    <h3 className="font-black text-sm uppercase tracking-widest">Real-World Analogy</h3>
                  </div>
                  <p className="leading-relaxed font-bold">
                    {lesson.realWorldAnalogy}
                  </p>
                </div>

                {/* Fun Fact */}
                <div className="md:col-span-2 bg-neo-yellow border-4 border-black p-8 shadow-[8px_8px_0px_0px_rgba(0,0,0,1)]">
                  <div className="flex items-center gap-3 mb-4">
                    <div className="p-2 bg-black rounded-lg">
                      <Zap className="w-5 h-5 text-neo-yellow" />
                    </div>
                    <h3 className="font-black text-sm uppercase tracking-widest">Fun Fact</h3>
                  </div>
                  <p className="text-black leading-relaxed font-bold">
                    {lesson.funFact}
                  </p>
                </div>
              </div>

              {/* Footer Credits */}
              <footer className="pt-12 pb-12 text-center">
                <div className="inline-block bg-black text-white px-6 py-2 font-black uppercase tracking-[0.2em] text-xs">
                  Powered by Gemini AI • VisuLearn AI
                </div>
              </footer>
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}
